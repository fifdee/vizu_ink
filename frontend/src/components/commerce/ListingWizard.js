import { generationHistory } from '../../services/GenerationHistoryService.js'
import { getUser } from '../../services/auth.js'
import { createListingVideo, videoMime, selectVideoImages } from './listingVideo.js'
import { prepareProductFile, rasterPreview } from './productPreviews.js'
import { commerceApi, commerceError } from '../../services/commerceApi.js'
import { getPublicMockups, getPublicMockupDetail } from '../../services/mockupApi.js'
import { renderMockup } from '../../services/mockupRenderer.js'
import { getSubscriptionStatus } from '../../services/subscription.js'
import { ensureResolution } from '../../services/ResolutionHelper.js'
import { loadGeneratorOptions, saveGeneratorOptions, generatorOverrides, defaultGeneratorOptions } from '../../services/generatorOptions.js'
import { loadImage } from '../../utils/images.js'
import { escapeHtml as e, page, message, statusLabel } from './shared.js'
import { steps, languages, madeBy, madeWhen, splitTags, fileSize, submissionIssues } from './listingForm.js'
import { keywordGroups, designAssets, intendedUses, templateQueries, rankTemplates } from './designSuggestions.js'
import './commerce.css'

const options = (values, selected, blank = 'Select…') => `<option value="">${blank}</option>${Object.entries(values).map(([value, label]) => `<option value="${e(value)}" ${String(selected) === value ? 'selected' : ''}>${e(label)}</option>`).join('')}`
const field = (name, label, content, hint = '') => `<label class="commerce-field"><span>${label}</span>${content}<small>${hint}</small></label>`
const textInput = (name, value, extra = '') => `<input name="${name}" value="${e(value)}" ${extra}>`
const uploadControl = (kind, label, accept, help) => `<label class="commerce-upload"><strong>${label}</strong><span>${help}</span><input type="file" data-upload="${kind}" accept="${accept}" multiple></label>`

export function ListingWizard(id) {
  const historyOwner = getUser()?.pk ?? getUser()?.id
  const el = page()
  el.innerHTML = '<p role="status">Loading your listing…</p>'
  let draft, snapshot, connection, nodes = [], definitions = [], selectedReference = 'auto', templates = [], templatePage = 1, hasMore = false
  let busy = false, disposed = false, dirty = false, pollTimer, renderNumber = 0
  const selectedTemplates = new Set(), assetUrls = new Map()
  let generatorOptions = loadGeneratorOptions(), subscription = { can_generate_4k: false, has_watermark: true }, previewDialog = null
  let templateFilter = 'all', templateRequest = 0
  const templatesKey = () => JSON.stringify([templateFilter, templateQueries(draft)])
  let templateLoading = false, templateKey = null, generation = null, operation = null, progressDialog = null, pollError = ''
  let progressMockupUrl = null
  const clearProgressMockup = () => {
    if (progressMockupUrl) URL.revokeObjectURL(progressMockupUrl)
    progressMockupUrl = null
  }
  const alive = () => !disposed
  const locked = () => ['submitting', 'analyzing', 'uncertain', 'complete'].includes(draft.status) || (draft.status === 'attention' && Boolean(draft.etsy_listing_id))
  const beforeUnload = event => { if (dirty || busy || ['analyzing', 'submitting'].includes(draft?.status)) { event.preventDefault(); event.returnValue = '' } }
  window.addEventListener('beforeunload', beforeUnload)
  el.dispose = () => {
    disposed = true
    clearProgressMockup()
    previewDialog?.close()
    previewDialog?.remove()
    progressDialog?.close?.()
    progressDialog?.remove()
    clearTimeout(pollTimer)
    window.removeEventListener('beforeunload', beforeUnload)
    for (const promise of assetUrls.values()) promise.then(url => URL.revokeObjectURL(url)).catch(() => {})
  }
  const showMessage = (text, error = false) => { const target = el.querySelector('[data-message]'); if (target) message(target, text, error) }
  const getUrl = asset => {
    if (!assetUrls.has(asset.id)) assetUrls.set(asset.id, commerceApi.asset(id, asset.id).then(blob => URL.createObjectURL(blob)).catch(error => { assetUrls.delete(asset.id); throw error }))
    return assetUrls.get(asset.id)
  }
  const refresh = async () => { draft = await commerceApi.get(id); snapshot = JSON.parse(JSON.stringify(draft)) }
  const changed = () => {
    dirty = true
    const state = el.querySelector('[data-save-state]')
    if (state) state.textContent = 'Unsaved changes'
  }
  const run = async (work, progress = { title: 'Saving changes…' }) => {
    if (busy) return
    busy = true
    operation = progress
    syncProgressDialog()
    el.setAttribute('aria-busy', 'true')
    disableControls()
    try { await work() }
    catch (error) { if (alive()) showMessage(commerceError(error), true) }
    finally {
      busy = false
      operation = null
      clearProgressMockup()
      syncProgressDialog()
      if (alive()) {
        el.removeAttribute('aria-busy')
        el.querySelectorAll('[data-was-disabled]').forEach(node => { node.disabled = node.dataset.wasDisabled === 'true'; delete node.dataset.wasDisabled })
      }
    }
  }

  function syncProgressDialog() {
    if (!alive()) return
    const state = draft?.status
    let progress = operation
    if (state === 'analyzing') progress = { title: 'AI is preparing your listing', text: pollError || 'Please wait. The title, description and other suggestions will appear in the form automatically.' }
    else if (state === 'submitting') progress = { title: 'Sending your listing to Etsy', text: pollError || 'Saving listing details, photos and download files. Please wait.' }
    else if (operation?.kind === 'mockups' && generation) progress = { title: 'Creating your mockups', text: generation.label, done: generation.done, total: generation.total }
    if (!progress) {
      progressDialog?.close?.()
      progressDialog?.remove()
      progressDialog = null
      return
    }
    if (!progressDialog) {
      progressDialog = document.createElement('dialog')
      progressDialog.className = 'commerce-progress-dialog'
      progressDialog.setAttribute('aria-labelledby', 'commerce-progress-title')
      progressDialog.setAttribute('aria-describedby', 'commerce-progress-description')
      progressDialog.setAttribute('aria-modal', 'true')
      progressDialog.innerHTML = '<h2 id="commerce-progress-title"></h2><p id="commerce-progress-description" role="status" aria-live="polite"></p><figure data-progress-preview hidden><img alt="Latest generated mockup"><figcaption>Latest generated mockup</figcaption></figure><progress aria-label="Operation progress"></progress><div class="commerce-progress-track" aria-hidden="true"><span></span></div><p data-progress-count></p>'
      progressDialog.addEventListener('cancel', event => event.preventDefault())
      document.body.appendChild(progressDialog)
      progressDialog.showModal()
    }
    if (state === 'submitting' && draft.delivery_method === 'google_drive') {
      const parts = (draft.checkpoint || '').split(':')
      if (parts[0] === 'drive') progress = { title: parts[1] === 'pdf' ? 'Preparing your buyer PDF' : 'Preparing Google Drive delivery', text: /^\d+$/.test(parts[1]) ? `Uploading product file ${parts[1]} of ${parts[2]} to your Drive. Please wait.` : 'Preparing the product folder, download links and thank-you PDF. Please wait.' }
    }
    progressDialog.querySelector('h2').textContent = progress.title
    progressDialog.querySelector('[role="status"]').textContent = progress.text || 'Please wait until this operation finishes.'
    const preview = progressDialog.querySelector('[data-progress-preview]')
    preview.hidden = operation?.kind !== 'mockups' || !progressMockupUrl
    const previewImage = preview.querySelector('img')
    if (!preview.hidden && previewImage.getAttribute('src') !== progressMockupUrl) previewImage.src = progressMockupUrl
    if (preview.hidden) previewImage.removeAttribute('src')
    const bar = progressDialog.querySelector('progress')
    if (progress.total && !progress.indeterminate) { bar.max = progress.total; bar.value = progress.done || 0 }
    else bar.removeAttribute('value')
    progressDialog.querySelector('.commerce-progress-track').style.setProperty('--progress', `${bar.position < 0 ? 0 : bar.position * 100}%`)
    progressDialog.querySelector('[data-progress-count]').textContent = progress.total ? `${progress.done || 0} / ${progress.total} completed` : ''
  }

  function disableControls() {
    el.querySelectorAll('button, input, textarea, select').forEach(node => {
      if (!('wasDisabled' in node.dataset)) node.dataset.wasDisabled = String(node.disabled)
      node.disabled = true
    })
  }

  function keywordButtons() {
    const selected = intendedUses(draft.product_keywords)
    return `<div class="commerce-keywords">${Object.entries(keywordGroups).map(([group, values]) => `<fieldset><legend>${e(group)}</legend><div>${values.map(value => `<button type="button" class="commerce-keyword" data-keyword="${e(value)}" aria-pressed="${selected.includes(value)}">${e(value)}</button>`).join('')}</div></fieldset>`).join('')}<p class="commerce-small commerce-muted">Choose what buyers can create with your digital product. Physical products shown in mockups are not included.</p></div>`
  }

  function readForm() {
    const form = el.querySelector('form')
    if (!form || locked()) return {}
    const value = name => form.elements.namedItem(name)?.value
    if (draft.step === 1) return { product_keywords: intendedUses(draft.product_keywords), product_notes: value('product_notes') || '', language: value('language') || draft.language }
    if (draft.step === 2) return { details: { ...draft.details, image_alt_texts: Object.fromEntries(draft.assets.filter(a => a.kind === 'image').map(a => [a.id, value(`alt_${a.id}`) || ''])) } }
    if (draft.step !== 4) return {}
    const details = { ...draft.details,
      title: value('title') || '', description: value('description') || '', price: value('price') || null,
      quantity: value('quantity') === '' ? null : Number(value('quantity')),
      tags: splitTags(value('tags') || ''), materials: splitTags(value('materials') || ''),
      taxonomy_id: nodes.find(node => node.name === value('category'))?.id || null,
      who_made: value('who_made') || 'i_did', when_made: value('when_made') || Object.keys(madeWhen)[0],
      is_supply: Boolean(form.elements.namedItem('is_supply')?.checked),
      should_auto_renew: Boolean(form.elements.namedItem('should_auto_renew')?.checked),
      properties: [],
    }
    for (const definition of definitions) {
      const control = form.elements.namedItem(`property_${definition.property_id}`)
      if (!control) continue
      const entry = { property_id: definition.property_id, value_ids: [], values: [] }
      if (definition.possible_values?.length && definition.is_multivalued) entry.value_ids = [...form.querySelectorAll(`[name="property_${definition.property_id}"]:checked`)].map(input => Number(input.value))
      else if (definition.possible_values?.length) entry.value_ids = [...control.selectedOptions].map(option => Number(option.value)).filter(Boolean)
      else entry.values = control.value.trim() ? [control.value.trim()] : []
      const scale = value(`scale_${definition.property_id}`)
      if (scale) entry.scale_id = Number(scale)
      if (entry.value_ids.length || entry.values.length) details.properties.push(entry)
    }
    return { details }
  }

  async function save(extra = {}) {
    if (locked()) return
    const values = readForm()
    // Only send changed form sections, so saving navigation does not invalidate review.
    const changes = Object.fromEntries(Object.entries(values).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(snapshot[key])))
    if (!Object.keys(changes).length && !Object.keys(extra).length) return
    draft = await commerceApi.save(id, { ...changes, ...extra, revision: draft.revision })
    snapshot = JSON.parse(JSON.stringify(draft))
    dirty = false
  }

  function assetCards(kind, editable = true) {
    const assets = kind === 'design' ? designAssets(draft.assets) : draft.assets.filter(a => a.kind === kind)
    if (!assets.length) return `<p class="commerce-muted">${kind === 'digital' ? 'No download files yet.' : 'No images added yet.'}</p>`
    if (kind === 'digital') return `<ul class="commerce-file-list">${assets.map(a => `<li><div><strong>${e(a.name)}</strong><span>${fileSize(a.size)} · Buyer download</span></div>${editable ? `<div class="commerce-image-actions">${/\.(zip|gif|bmp)$/i.test(a.name) ? `<button type="button" data-refresh-previews="${a.id}">Prepare previews</button>` : ''}${['image/png', 'image/jpeg'].includes(a.content_type) ? `<span class="commerce-badge">Available for mockups</span>` : ''}<button type="button" data-remove="${a.id}" aria-label="Remove ${e(a.name)}">Remove</button></div>` : ''}</li>`).join('')}</ul>`
    return `<div class="commerce-image-grid ${kind === 'design' ? 'commerce-design-grid' : ''}">${assets.map(a => `<article class="commerce-image-card"><div class="commerce-image-frame">${kind === 'design' ? `<button type="button" class="commerce-design-preview" data-preview="${a.id}" aria-label="Preview ${e(a.source_path || a.name)}">` : ''}<span class="commerce-image-placeholder" role="status">Loading preview…</span><img hidden data-asset-image="${a.id}" alt="${e(a.source_path || a.name)}">${kind === 'design' ? '</button>' : ''}${kind === 'image' && a.rank === 1 ? '<span class="commerce-cover">Cover</span>' : ''}</div><p title="${e(a.source_path || a.name)}">${e(a.source_path || a.name)}</p>${kind === 'image' && editable ? field(`alt_${a.id}`, 'Image description', textInput(`alt_${a.id}`, draft.details.image_alt_texts?.[a.id], 'maxlength="500"'), 'Alt text for buyers using screen readers.') : ''}${editable ? `<div class="commerce-image-actions">${kind === 'reference' || kind === 'design' ? `<span class="commerce-small">Available design</span><button type="button" data-reuse="${a.id}" data-kind="image">Add as photo</button>` : `<button type="button" data-cover="${a.id}" ${a.rank === 1 ? 'disabled' : ''}>Make cover</button>`}${a.kind !== 'digital' ? `<button type="button" data-remove="${a.id}" aria-label="Remove ${e(a.name)}">Remove</button>` : ''}</div>` : ''}</article>`).join('')}</div>`
  }

  function productPreviews() {
    const missing = draft.assets.filter(a => a.kind === 'digital').flatMap(source => (source.preview_entries || []).filter(entry => !draft.assets.some(a => a.source === source.id && a.source_path === entry.name)).map(entry => ({ ...entry, source: source.name })))
    if (!designAssets(draft.assets).length && !missing.length) return ''
    return `<div class="commerce-product-previews"><h3>Product previews</h3><p class="commerce-small commerce-muted">Click an image to enlarge it. These copies are used for mockups; buyer downloads remain unchanged.</p>${designAssets(draft.assets).length ? assetCards('design') : ''}${missing.length ? `<div class="commerce-image-grid commerce-design-grid">${missing.map(entry => `<article class="commerce-image-card"><div class="commerce-image-frame"><span class="commerce-image-placeholder">${entry.preview ? 'Preview unavailable' : e(entry.name.split('.').at(-1).toUpperCase())}</span></div><p title="${e(entry.source)}">${e(entry.name)}</p><span class="commerce-small">${entry.preview ? 'Use Prepare previews to retry' : 'Included in the original archive'}</span></article>`).join('')}</div>` : ''}</div>`
  }

  async function savePreviews(source, prepared) {
    const existing = new Set(draft.assets.filter(a => a.source === source.id).map(a => a.source_path))
    let count = 0
    const warnings = []
    try {
      for await (const preview of prepared.previews()) {
        if (existing.has(preview.name)) continue
        operation.text = `Preparing preview ${count + 1}: ${preview.name}`
        syncProgressDialog()
        try {
          const blob = await rasterPreview(preview.file)
          const pathIndex = prepared.entries.findIndex(entry => entry.name === preview.name)
          await commerceApi.upload(id, new File([blob], `preview-${source.id}-${pathIndex}.png`, { type: 'image/png' }), 'reference', { source: source.id, source_path: preview.name })
          count++
        } catch (error) { warnings.push(`${preview.name}: ${error.message || commerceError(error)}`) }
      }
    } catch (error) { warnings.push(error.message || commerceError(error)) }
    return warnings
  }

  function productStep() {
    const usesDrive = draft.delivery_method === 'google_drive'
    const delivery = `<section class="commerce-panel"><h2>How will buyers receive their files?</h2>
      <label class="commerce-checkbox"><input type="radio" name="delivery_method" value="etsy" ${!usesDrive ? 'checked' : ''}> Etsy downloads - up to 5 files, 20 MB each</label>
      <label class="commerce-checkbox"><input type="radio" name="delivery_method" value="google_drive" ${usesDrive ? 'checked' : ''}> Google Drive + a thank-you PDF on Etsy</label>
      ${usesDrive ? `<p>Vizu uploads your original files to a separate product folder in your Drive. Buyers receive a PDF with your shop name, a thank-you message and download links.</p><p class="commerce-small">Up to ${connection.drive?.max_files || 25} files, ${Math.round((connection.drive?.max_file_size || 524288000) / 1048576)} MB each, 2 GB per listing. Anyone with a product link can download its files. Links have no scheduled expiry: keep your files and sharing permissions in Drive.</p>${!connection.drive?.account ? '<p class="commerce-message">Connect Google Drive before sending this listing. <a href="#shops">Manage connections →</a></p>' : `<p class="commerce-small">Google Drive: ${e(connection.drive.account.email)}</p>`}` : ''}</section>`
    return delivery + `<section class="commerce-panel"><h2>What will your customers download?</h2><p class="commerce-muted">Upload the final files exactly as buyers should receive them. ZIP contents appear below as previews. ${usesDrive ? 'SVG files remain unchanged on Google Drive.' : 'Standalone SVG files are delivered inside a ZIP containing the unchanged SVG.'} PNG copies are used only for previews and mockups.</p>${uploadControl('digital', 'Choose product files', usesDrive ? '' : '.bmp,.doc,.gif,.jpeg,.jpg,.mobi,.mov,.mp3,.mpeg,.pdf,.png,.psp,.rtf,.stl,.svg,.txt,.zip,.epub,.ibook', usesDrive ? 'Original files for Google Drive · Stored privately in Vizu until delivery' : 'Up to 5 files · 20 MB each · Stored privately')}${assetCards('digital')}
      ${productPreviews()}
      ${keywordButtons()}
      ${field('product_notes', 'Anything else buyers should know?', `<textarea name="product_notes" rows="4" maxlength="5000" placeholder="What is included? Add sizes, file formats inside ZIP files, intended use and any license terms you can confirm.">${e(draft.product_notes)}</textarea>`, 'AI uses these facts together with your design images. It uses generated image previews, but cannot verify every file or license inside an archive.')}
      ${field('language', 'Listing language', `<select name="language">${options(languages, draft.language)}</select>`, 'Choose the language used for listings in your Etsy shop.')}</section>`
  }

  function generatorSettings() {
    const settings = generatorOptions
    const select = (key, label, values) => field(`generator_${key}`, label, `<select data-generator="${key}">${Object.entries(values).map(([value, text]) => `<option value="${value}" ${settings[key] === value ? 'selected' : ''}>${text}</option>`).join('')}</select>`)
    return `<section class="commerce-generator-settings"><div class="commerce-section-heading"><h3>Generation options</h3><button type="button" data-generator-reset>Defaults</button></div>
      <label class="commerce-checkbox"><input type="checkbox" data-generator="colorChecked" ${settings.colorChecked ? 'checked' : ''}> Change product color</label>
      <label class="commerce-field"><span>Product color</span><input type="color" data-generator="color" value="${e(/^#[0-9a-f]{6}$/i.test(settings.color) ? settings.color : '#c36dbe')}"></label>
      ${select('placement', 'Image placement', { default: 'Default (template)', fit: 'Fit', cover: 'Cover' })}
      <div class="commerce-two-columns">${select('vertical', 'Vertical alignment', { default: 'Default', top: 'Top', center: 'Center', bottom: 'Bottom' })}${select('horizontal', 'Horizontal alignment', { default: 'Default', left: 'Left', center: 'Center', right: 'Right' })}</div>
      <label class="commerce-field"><span>Resolution</span><select data-generator="resolution"><option value="1k" ${settings.resolution === '1k' ? 'selected' : ''}>1K</option><option value="2k" ${settings.resolution !== '1k' && settings.resolution !== '4k' ? 'selected' : ''}>2K (recommended)</option><option value="4k" ${settings.resolution === '4k' ? 'selected' : ''} ${subscription.can_generate_4k ? '' : 'disabled'}>4K${subscription.can_generate_4k ? '' : ' — PRO'}</option></select></label>
      ${select('multiLayerMode', 'Multiple print areas', { same: 'Same design in every area', mix: 'Next design in each area' })}
      <p class="commerce-small">Settings are shared with the standalone generator. New mockups use these settings; saved photos stay unchanged. Listing photos are saved as JPEG for Etsy.</p></section>`
  }

  async function openDesignPreview(asset) {
    previewDialog?.close()
    previewDialog?.remove()
    const dialog = document.createElement('dialog')
    previewDialog = dialog
    dialog.className = 'commerce-design-dialog'
    dialog.innerHTML = `<div class="commerce-section-heading"><h2>${e(asset.source_path || asset.name)}</h2><button type="button" data-close-preview aria-label="Close preview">Close</button></div><p role="status">Loading preview…</p><img hidden alt="${e(asset.source_path || asset.name)}">`
    dialog.setAttribute('aria-label', `Preview ${asset.source_path || asset.name}`)
    dialog.querySelector('[data-close-preview]').onclick = () => dialog.close()
    dialog.addEventListener('close', () => { dialog.remove(); if (previewDialog === dialog) previewDialog = null })
    document.body.appendChild(dialog)
    dialog.showModal()
    try {
      const url = await getUrl(asset)
      if (!alive() || previewDialog !== dialog) return
      const img = dialog.querySelector('img')
      img.onload = () => { img.hidden = false; dialog.querySelector('[role="status"]').hidden = true }
      img.onerror = () => { dialog.querySelector('[role="status"]').textContent = 'Preview could not be loaded.' }
      img.src = url
    } catch { if (dialog.isConnected) dialog.querySelector('[role="status"]').textContent = 'Preview could not be loaded.' }
  }

  function currentVideo() {
    return draft.assets.find(a => a.kind === 'video' && a.source_path === draft.gallery_signature)
  }

  function videoPanel() {
    const video = currentVideo()
    return `<section class="commerce-panel"><h2>Listing video</h2><label class="commerce-checkbox"><input type="checkbox" name="video_enabled" ${draft.video_enabled !== false ? 'checked' : ''} ${draft.etsy_listing_id ? 'disabled' : ''}> Automatically create a 7-second listing video</label><p class="commerce-small commerce-muted">Gentle zoom and smooth transitions, without sound. Uses up to 5 photos spread across your gallery. Created in your browser and sent with the Etsy draft.</p>${draft.video_enabled !== false ? `${video ? `<video data-listing-video="${video.id}" controls playsinline preload="metadata" aria-label="Listing video preview" style="width:100%;max-width:360px;aspect-ratio:1;background:#f5f3ef"></video>` : '<p>Your video is created here after you finish your gallery. If you change your photos, return to this step to update it.</p>'}${!videoMime() && !video ? '<p class="commerce-message commerce-message-error">This browser cannot record MP4. Use a current Safari or Chrome, or turn off the video option.</p>' : ''}${!draft.etsy_listing_id ? `<button type="button" class="btn-secondary" data-video ${!draft.assets.some(a => a.kind === 'image') ? 'disabled' : ''}>${video ? 'Recreate video' : 'Create video preview'}</button>` : ''}` : '<p class="commerce-small">This listing will be sent without a video.</p>'}</section>`
  }

  async function ensureVideo(force = false) {
    if (draft.video_enabled === false || draft.etsy_listing_id || (!force && currentVideo())) return
    const images = draft.assets.filter(a => a.kind === 'image')
    if (!images.length) return
    const signature = draft.gallery_signature
    operation = { title: 'Creating your listing video', text: 'Keep this tab visible. Preparing gallery photos…', done: 0, total: 100 }
    syncProgressDialog()
    const blobs = await Promise.all(selectVideoImages(images).map(a => commerceApi.asset(id, a.id)))
    const file = await createListingVideo(blobs, { isCancelled: () => !alive(), onProgress: done => {
      operation = { title: 'Creating your listing video', text: 'Gentle zoom and transitions. Please keep this tab visible.', done, total: 100 }; syncProgressDialog()
    } })
    if (!alive()) return
    operation = { title: 'Saving your listing video', text: 'Your preview is ready. Saving it with the listing…' }; syncProgressDialog()
    await commerceApi.upload(id, file, 'video', { source_path: signature })
    await refresh()
  }

  function photosStep() {
    return `<section class="commerce-panel"><div class="commerce-section-heading"><div><h2>Build your listing gallery</h2><p class="commerce-muted">Show how the design looks in context. Buyers receive only your digital files.</p></div><span class="commerce-badge">${draft.assets.filter(a => a.kind === 'image').length} / ${connection.max_images} photos</span></div>${assetCards('image')}${uploadControl('image', 'Add your own listing photos', 'image/png,image/jpeg,image/webp', 'Upload finished photos, or generate mockups below.')}</section>
      <section class="commerce-panel"><h2>Create mockups from your design</h2>${designAssets(draft.assets).length ? assetCards('design') : '<p class="commerce-muted">Upload PNG, JPG, SVG or a ZIP containing images in step 1 to generate mockups.</p>'}
        <div class="commerce-template-toolbar"><h3>Mockup templates</h3><div class="commerce-template-filters" role="group" aria-label="Filter mockup templates"><button type="button" class="commerce-keyword" data-template-filter="all" aria-pressed="${templateFilter === 'all'}">All</button><button type="button" class="commerce-keyword" data-template-filter="favorites" aria-pressed="${templateFilter === 'favorites'}">Favorites</button></div><button type="button" class="btn-secondary" data-load-templates>Browse templates</button></div>
        <label class="commerce-field">Designs for mockups<select name="reference"><option value="auto" ${selectedReference === 'auto' ? 'selected' : ''}>Automatic — use each product image in turn</option>${designAssets(draft.assets).map(a => `<option value="${a.id}" ${selectedReference === a.id ? 'selected' : ''}>Only ${e(a.name)}</option>`).join('')}</select></label><p class="commerce-small">Each selected template uses the next product image, cycling through all images. ZIP and SVG products use the previews prepared from your files.</p><div class="commerce-generator-layout">${generatorSettings()}<div data-templates></div></div><button type="button" class="btn-primary" data-generate ${!designAssets(draft.assets).length ? 'disabled' : ''}>Generate selected mockups</button><p class="commerce-muted commerce-small">Mockups use your existing Vizu templates and plan settings. You can also add photos directly.</p></section>`
  }

  function detailsStep() {
    const d = draft.details
    const suggested = !draft.error && draft.ai_suggestions?.details
    const quota = connection.ai_quota
    return `<section class="commerce-ai-panel"><div><p class="commerce-eyebrow">AI LISTING ASSISTANT</p><h2>Start with your design. Refine every detail.</h2><p>AI reads your design references, listing photos and product notes.</p></div><button type="button" class="btn-primary" data-suggest ${!connection.can_use_listing_ai || draft.etsy_listing_id || !connection.ai_configured || !connection.configured ? 'disabled' : ''}>${suggested ? 'Generate again' : 'Suggest listing details'}</button>
      ${quota?.limit != null ? `<p class="commerce-small" data-ai-quota>Free AI: ${e(quota.remaining)} of ${e(quota.limit)} generations available this month${quota.reserved ? ` · ${e(quota.reserved)} in progress` : ''}. Resets on the first day of each month (UTC). Only successful generations use credits.</p>` : ''}
      ${!connection.can_use_listing_ai ? '<p class="commerce-small">Your monthly AI credits are unavailable or used up. <a href="#pricing">Compare paid plans →</a> You can still fill in the details manually.</p>' : ''}
      ${!connection.ai_configured || !connection.configured ? '<p class="commerce-small">AI suggestions are awaiting setup. You can fill in all fields below.</p>' : ''}
      ${suggested ? `<div class="commerce-ai-result"><strong>Suggestions are ready to review</strong><p>${e(suggested.title)}</p><p class="commerce-small">${e(draft.ai_suggestions.category)}</p><ul>${(draft.ai_suggestions.warnings || []).map(w => `<li>${e(w)}</li>`).join('')}</ul><p class="commerce-small">New AI suggestions fill the form automatically. Review and edit the fields before sending.</p></div>` : ''}</section>
      <section class="commerce-panel"><h2>Required listing details</h2>${field('title', 'Title', textInput('title', d.title, 'maxlength="140" placeholder="A clear title describing the digital product"'), 'Up to 140 characters.')}
        ${field('description', 'Description', `<textarea name="description" rows="11" maxlength="20000">${e(d.description)}</textarea>`, 'Explain what is included, how to use it and that no physical item will be shipped.')}
        <div class="commerce-two-columns">${field('price', `Price (${e(connection.shop?.currency || draft.currency || 'shop currency')})`, textInput('price', d.price, 'type="number" min="0.20" max="50000" step="0.01"'))}${field('quantity', 'Available quantity', textInput('quantity', d.quantity, 'type="number" min="1" max="999" step="1"'), 'Etsy requires a quantity for digital listings too.')}</div>
        ${field('tags', 'Tags', textInput('tags', (d.tags || []).join(', ')), 'Separate with commas. Up to 13 tags, 20 characters each.')}
      </section><section class="commerce-panel"><h2>Required category</h2>
        ${field('category', 'Etsy category', `<input name="category" list="etsy-categories" value="${e(nodes.find(n => n.id === d.taxonomy_id)?.name || '')}" autocomplete="off" placeholder="Type to search Etsy categories"><datalist id="etsy-categories">${nodes.map(n => `<option value="${e(n.name)}"></option>`).join('')}</datalist>`, 'Select a category from the suggestions. Attributes depend on the category.')}
        <div data-required-properties></div></section>
      <section class="commerce-panel"><h2>Confirm the product facts</h2><p class="commerce-muted">These details come from you. AI cannot verify authorship or when a product was made.</p><div class="commerce-two-columns">${field('who_made', 'Who made it?', `<select name="who_made">${options(madeBy, d.who_made || 'i_did')}</select>`)}${field('when_made', 'When was it made?', `<select name="when_made">${options(madeWhen, d.when_made || Object.keys(madeWhen)[0])}</select>`)}</div>
      </section><details class="commerce-panel commerce-optional" data-optional><summary>Optional details <span>Formats, attributes and renewal · suggested by AI</span></summary><p class="commerce-small commerce-muted">AI suggestions also fill these fields. Expand to review or change them.</p>
        ${field('materials', 'Digital materials / formats', textInput('materials', (d.materials || []).join(', ')), 'Optional. Use only formats or materials included in the download.')}
        <h3>Optional category attributes</h3><div data-properties></div>
        <label class="commerce-checkbox"><input type="checkbox" name="is_supply" ${d.is_supply ? 'checked' : ''}> This is a craft supply or tool.</label><label class="commerce-checkbox"><input type="checkbox" name="should_auto_renew" ${d.should_auto_renew ? 'checked' : ''}> Automatically renew this listing after it is published in Etsy.</label><p class="commerce-small commerce-muted">Renewal can incur Etsy fees. Creating a draft here does not publish it.</p></details>`
  }

  function reviewStep() {
    const d = draft.details, issues = submissionIssues(draft, connection.shop, connection.drive)
    return `<section class="commerce-panel"><div class="commerce-section-heading"><div><span class="commerce-badge">Instant digital download</span><h2>${e(d.title || 'Untitled digital product')}</h2></div><strong class="commerce-price">${e(d.price || '—')} ${e(connection.shop?.currency || draft.currency)}</strong></div>${assetCards('image', false)}${draft.assets.filter(a => a.kind === 'image' && d.image_alt_texts?.[a.id]).length ? `<details class="commerce-divider"><summary>Image descriptions</summary><ul>${draft.assets.filter(a => a.kind === 'image').map(a => `<li>${e(a.name)}: ${e(d.image_alt_texts?.[a.id] || 'No alt text')}</li>`).join('')}</ul></details>` : ''}<p class="commerce-description">${e(d.description || 'Add a description in step 4.')}</p><div class="commerce-tags">${(d.tags || []).map(tag => `<span>${e(tag)}</span>`).join('')}</div>
      <dl class="commerce-review-facts"><dt>Category</dt><dd>${e(nodes.find(n => n.id === d.taxonomy_id)?.name || draft.ai_suggestions?.category || 'Choose a category in step 4')}</dd><dt>Quantity</dt><dd>${e(d.quantity)}</dd><dt>Made by</dt><dd>${e(madeBy[d.who_made] || 'Not confirmed')}</dd><dt>Made</dt><dd>${e(madeWhen[d.when_made] || 'Not confirmed')}</dd><dt>Craft supply</dt><dd>${d.is_supply ? 'Yes' : 'No'}</dd><dt>Renewal after publication</dt><dd>${d.should_auto_renew ? 'Automatic' : 'Manual'}</dd><dt>Formats / materials</dt><dd>${e((d.materials || []).join(', ') || 'None specified')}</dd></dl>
      ${(d.properties || []).length ? `<h3>Category attributes</h3><ul>${d.properties.map(p => `<li>${e(definitions.find(x => x.property_id === p.property_id)?.display_name || 'Attribute')}: ${e(p.values?.length ? p.values.join(', ') : p.value_ids.map(value => definitions.find(x => x.property_id === p.property_id)?.possible_values?.find(x => x.value_id === value)?.name || 'Review value in step 4').join(', '))}</li>`).join('')}</ul>` : ''}
      <h3 class="commerce-divider">Files customers receive</h3>${assetCards('digital', false)}</section>
      <section class="commerce-panel"><h2>Create a draft in ${e(connection.shop?.name || 'your Etsy shop')}</h2><p class="commerce-muted">${draft.delivery_method === 'google_drive' ? 'Vizu will upload the original files to Google Drive and send Etsy a PDF with download links, plus your listing details and gallery.' : 'Vizu will send the listing details, gallery and download files.'} The listing stays unpublished until you publish it in Etsy.</p>
        ${issues.length ? `<ul class="commerce-validation">${issues.map(issue => `<li>${e(issue)}</li>`).join('')}</ul>` : ''}
        <label class="commerce-checkbox commerce-review-confirm"><input type="checkbox" name="rights_confirmed" aria-describedby="commerce-confirmation-error" ${draft.rights_confirmed ? 'checked' : ''}> I have the rights to sell these files. I reviewed the description, price, images and product facts, and confirm that this is a digital download.</label>
        <p id="commerce-confirmation-error" class="commerce-message commerce-message-error" role="alert" hidden></p>
        <button type="button" class="btn-primary commerce-submit" data-submit ${issues.length ? 'disabled' : ''}>Create Etsy draft <span aria-hidden="true">↗</span></button></section>`
  }

  function statePanel() {
    const remote = draft.etsy_listing_id
    const isComplete = draft.status === 'complete'
    return `<section class="commerce-panel commerce-job"><span class="commerce-badge">${e(statusLabel(draft.status))}</span><h2>${isComplete ? 'Your digital listing is ready in Etsy' : draft.status === 'analyzing' ? 'AI is preparing your listing suggestions' : draft.status === 'submitting' ? 'Sending your digital product to Etsy' : 'Review the saved progress'}</h2><p>${isComplete ? 'The title, description, photos and download files have been saved as a draft. Open Etsy to review and publish it.' : ['analyzing', 'submitting'].includes(draft.status) ? 'Please wait while this operation finishes.' : e(draft.error || 'Resume to finish the saved Etsy draft.')}</p>
      ${remote ? `<p>Etsy listing ID: ${remote}</p><a class="btn-secondary" href="https://www.etsy.com/your/shops/me/listing-editor/edit/${remote}" target="_blank" rel="noopener noreferrer">Open draft in Etsy ↗</a>` : ''}
      ${remote && draft.status === 'attention' ? '<button type="button" class="btn-secondary" data-edit-remote>Correct listing details</button>' : ''}
      ${remote && ['attention', 'uncertain'].includes(draft.status) ? '<button type="button" class="btn-primary" data-resume>Resume sending</button>' : ''}
      ${draft.status === 'uncertain' && !remote ? `<div class="commerce-divider"><p>For an interrupted listing creation, find the matching draft in Etsy Shop Manager and enter its ID. Vizu will verify the shop and listing before resuming.</p><label class="commerce-field"><span>Etsy listing ID</span><input name="reconcile_id" inputmode="numeric"></label><button type="button" class="btn-secondary" data-reconcile>Check saved operation</button><p class="commerce-small">If only AI analysis was interrupted, leave the listing ID empty to return to editing.</p></div>` : ''}
      <p class="commerce-divider"><a href="#listings">Back to your listings →</a></p></section>`
  }

  function render() {
    if (!alive()) return
    renderNumber += 1
    if (selectedReference !== 'auto' && !draft.assets.some(a => a.id === selectedReference)) selectedReference = 'auto'
    el.innerHTML = `<header class="commerce-heading"><div><a href="#listings" class="commerce-small">← Your listings</a><h1>${e(draft.title || 'New digital product')}</h1><p data-save-state>${locked() ? e(statusLabel(draft.status)) : dirty ? 'Unsaved changes' : 'Progress saved in Vizu'}</p></div>${!locked() ? '<button type="button" class="btn-secondary" data-save-exit>Save & exit</button>' : ''}</header>
      <nav aria-label="Listing creation steps" class="commerce-steps">${steps.map((label, index) => `<button type="button" data-step="${index + 1}" ${locked() || (draft.etsy_listing_id && index < 3) ? 'disabled' : ''} ${draft.step === index + 1 ? 'aria-current="step"' : ''}><span>${index + 1}</span>${label}</button>`).join('')}</nav>
      <div data-message role="status" aria-live="polite" hidden></div>
      <div class="commerce-wizard-layout"><div>${locked() ? statePanel() : `<form novalidate>${draft.step === 1 ? productStep() : draft.step === 2 ? photosStep() : draft.step === 3 ? videoPanel() : draft.step === 4 ? detailsStep() : reviewStep()}</form><footer class="commerce-wizard-footer"><button type="button" class="btn-secondary" data-back ${draft.step === 1 || (draft.etsy_listing_id && draft.step === 4) ? 'disabled' : ''}>Back</button><span class="commerce-muted commerce-small">Step ${draft.step} of ${steps.length}</span>${draft.step < steps.length ? `<button type="button" class="btn-primary" data-next ${draft.step === 2 && !draft.assets.some(a => a.kind === 'image') ? 'disabled title="Generate a mockup or add a listing photo to continue."' : ''}>Save & continue →</button>` : '<button type="button" class="btn-secondary" data-save>Save review</button>'}</footer>`}</div>
      <aside class="commerce-summary"><p class="commerce-eyebrow">YOUR DIGITAL PRODUCT</p><h2>${e(draft.title || 'Untitled product')}</h2><dl><dt>Downloads</dt><dd>${draft.assets.filter(a => a.kind === 'digital').length} / ${draft.delivery_method === 'google_drive' ? connection.drive?.max_files || 25 : 5}</dd><dt>Listing photos</dt><dd>${draft.assets.filter(a => a.kind === 'image').length} / ${connection.max_images}</dd><dt>Sales channel</dt><dd>Etsy</dd><dt>Shop</dt><dd>${e(connection.shop?.name || 'Not connected')}</dd><dt>Delivery</dt><dd>${draft.delivery_method === 'google_drive' ? 'Google Drive + PDF' : 'Etsy downloads'}</dd></dl><a href="#shops">${connection.shop ? 'Manage connection' : 'Connect Etsy shop'} →</a><p class="commerce-small commerce-divider">Your source files stay private in Vizu. Listing photos and your optional video become visible when you publish in Etsy.</p>${!connection.storage_ready ? '<p class="commerce-message commerce-message-error">Private file storage is awaiting setup. Uploads are currently unavailable.</p>' : ''}</aside></div>`
    if (!connection.storage_ready) el.querySelectorAll('[data-upload]').forEach(input => { input.disabled = true })
    const pdf = draft.assets.find(asset => asset.kind === 'delivery')
    if (pdf) {
      const link = document.createElement('a'); link.textContent = 'Download buyer PDF'; link.download = pdf.name; link.className = 'btn-secondary'
      el.querySelector('.commerce-summary').appendChild(link)
      getUrl(pdf).then(url => { if (link.isConnected) link.href = url }).catch(() => { link.remove() })
    }
    bindEvents()
    hydrateImages()
    const videoElement = el.querySelector('[data-listing-video]')
    if (videoElement) getUrl(currentVideo()).then(url => { if (videoElement.isConnected) videoElement.src = url }).catch(error => showMessage(commerceError(error), true))
    if (draft.step === 2 && !locked()) {
      renderTemplates()
      const key = templatesKey()
      if (!templateLoading && templateKey !== key) void (templateFilter === 'favorites' ? loadTemplates() : suggestTemplates(key))
    }
    if (draft.step === 4 && !locked()) renderProperties()
    if (draft.error && !locked()) showMessage(draft.error, true)
    if (['analyzing', 'submitting'].includes(draft.status)) schedulePoll()
    if (busy) disableControls()
    syncProgressDialog()
  }

  function hydrateImages() {
    const version = renderNumber
    el.querySelectorAll('[data-asset-image]').forEach(img => {
      const asset = draft.assets.find(a => a.id === img.dataset.assetImage)
      const placeholder = img.previousElementSibling
      const failed = () => { if (alive() && version === renderNumber) placeholder.textContent = 'Preview unavailable. Reopen the listing to retry.' }
      img.onload = () => { img.hidden = false; placeholder.hidden = true }
      img.onerror = failed
      getUrl(asset).then(url => { if (alive() && version === renderNumber) img.src = url }).catch(failed)
    })
  }

  function renderTemplates() {
    const area = el.querySelector('[data-templates]')
    if (!area) return
    el.querySelectorAll('[data-template-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.templateFilter === templateFilter)))
    area.innerHTML = templateLoading ? '<p class="commerce-muted" role="status">Finding templates for your design…</p>' : templates.length ? `<div class="commerce-template-grid">${templates.map(t => `<label><input type="checkbox" data-template="${t.id}" ${selectedTemplates.has(t.id) ? 'checked' : ''}><img crossorigin="anonymous" src="${e(t.thumbnail_url || t.base_image_url)}" alt="${e((t.tags || []).slice(0, 3).join(', ') || 'Mockup template')}" loading="lazy"><span>${e((t.tags || []).slice(0, 3).join(', ') || 'Mockup template')}</span></label>`).join('')}</div>${hasMore ? '<button type="button" class="btn-secondary" data-more-templates>Load more templates</button>' : ''}` : `<p class="commerce-muted">${templateFilter === 'favorites' ? 'No favorite templates yet. Add favorites in the mockup generator, or switch to All.' : 'No matching templates yet. Browse the library to choose another product.'}</p>`
    area.querySelectorAll('[data-template]').forEach(input => { input.onchange = () => input.checked ? selectedTemplates.add(Number(input.dataset.template)) : selectedTemplates.delete(Number(input.dataset.template)) })
    const more = area.querySelector('[data-more-templates]')
    if (more) more.onclick = () => run(() => loadTemplates(templatePage + 1))
  }

  async function suggestTemplates(key) {
    const request = ++templateRequest
    templateLoading = true
    templateKey = key
    renderTemplates()
    try {
      const results = await Promise.all(templateQueries(draft).map(search => getPublicMockups({ search, page: 1, include_mine: 'true' })))
      if (!alive() || request !== templateRequest) return
      templates = rankTemplates(results.flatMap(result => result.results || result), draft).slice(0, 12)
      templatePage = 0
      hasMore = true // Browse the unfiltered library after the suggestions.
    } catch (error) { if (alive() && request === templateRequest) showMessage(`Could not suggest templates. ${commerceError(error)}`, true) }
    finally { if (request === templateRequest) { templateLoading = false; if (alive()) { renderTemplates(); if (busy) disableControls() } } }
  }

  async function loadTemplates(pageNumber = 1) {
    const request = ++templateRequest
    templateKey = templatesKey()
    templateLoading = true
    renderTemplates()
    try {
      const result = await getPublicMockups({ page: pageNumber, ...(templateFilter === 'favorites' ? { favorites_only: 'true' } : { include_mine: 'true' }) })
      if (!alive() || request !== templateRequest) return
      templates = rankTemplates(pageNumber === 1 ? (result.results || result) : [...templates, ...(result.results || result)], draft)
      templatePage = pageNumber
      hasMore = Boolean(result.next)
    } catch (error) {
      if (alive() && request === templateRequest) showMessage(`Could not load templates. ${commerceError(error)}`, true)
    } finally {
      if (request === templateRequest) {
        templateLoading = false
        if (alive()) { renderTemplates(); if (busy) disableControls() }
      }
    }
  }

  function renderProperties() {
    const area = el.querySelector('[data-properties]')
    const requiredArea = el.querySelector('[data-required-properties]')
    if (!area) return
    if (requiredArea) requiredArea.innerHTML = ''
    if (!draft.details.taxonomy_id) { area.innerHTML = '<p class="commerce-muted">Choose a category to see its attributes.</p>'; return }
    const propertyField = def => {
      const saved = (draft.details.properties || []).find(p => p.property_id === def.property_id)
      const entries = def.possible_values || []
      const control = entries.length ? `<select name="property_${def.property_id}"><option value="">Select…</option>${entries.map(value => `<option value="${value.value_id}" ${saved?.value_ids?.includes(value.value_id) ? 'selected' : ''}>${e(value.name)}</option>`).join('')}</select>` : textInput(`property_${def.property_id}`, saved?.values?.[0])
      if (entries.length && def.is_multivalued) return `<fieldset class="commerce-field commerce-property-options"><legend>${e(def.display_name)}${def.is_required ? ' *' : ''}</legend>${entries.map(value => `<label class="commerce-checkbox"><input type="checkbox" name="property_${def.property_id}" value="${value.value_id}" ${saved?.value_ids?.includes(value.value_id) ? 'checked' : ''}>${e(value.name)}</label>`).join('')}${def.scales?.length ? field(`scale_${def.property_id}`, `${e(def.display_name)} unit`, `<select name="scale_${def.property_id}">${options(Object.fromEntries(def.scales.map(s => [s.scale_id, s.display_name || s.name])), saved?.scale_id)}</select>`) : ''}</fieldset>`
      return field(`property_${def.property_id}`, `${e(def.display_name)}${def.is_required ? ' *' : ''}`, control, '') + (def.scales?.length ? field(`scale_${def.property_id}`, `${e(def.display_name)} unit`, `<select name="scale_${def.property_id}">${options(Object.fromEntries(def.scales.map(s => [s.scale_id, s.display_name || s.name])), saved?.scale_id)}</select>`) : '')
    }
    const required = definitions.filter(def => def.is_required)
    const optional = definitions.filter(def => !def.is_required)
    if (requiredArea) requiredArea.innerHTML = required.map(propertyField).join('')
    area.innerHTML = optional.length ? optional.map(propertyField).join('') : '<p class="commerce-muted">No optional attributes for this category.</p>'
  }

  async function fetchProperties() {
    definitions = draft.details.taxonomy_id ? await commerceApi.properties(draft.details.taxonomy_id) : []
  }

  function schedulePoll() {
    clearTimeout(pollTimer)
    pollTimer = setTimeout(async () => {
      if (!alive()) return
      try {
        const previous = draft.status
        await refresh()
        pollError = ''
        if (previous !== draft.status) {
          if (previous === 'analyzing') {
            try { connection = await commerceApi.status() } catch { connection.can_use_listing_ai = false; connection.ai_quota = null }
          }
          if (draft.status === 'editing' && previous === 'analyzing') {
            try { await fetchProperties() } catch { definitions = [] }
          }
          render()
        } else { syncProgressDialog(); schedulePoll() }
      } catch (error) { pollError = `${commerceError(error)} Retrying the connection…`; syncProgressDialog(); schedulePoll() }
    }, draft.status === 'analyzing' ? 700 : 4000)
  }

  function bindEvents() {
    const on = (selector, handler, progress) => { const target = el.querySelector(selector); if (target) target.onclick = () => run(handler, progress) }
    el.querySelector('form')?.addEventListener('submit', event => event.preventDefault())
    el.querySelector('form')?.addEventListener('input', event => { if (!event.target.matches('[data-upload], [data-template], [data-generator], [name="reference"]')) changed() })
    el.querySelectorAll('[name="delivery_method"]').forEach(input => { input.onchange = () => {
      if (input.checked) run(async () => {
        try { await save({ delivery_method: input.value }) } finally { render() }
        showMessage('Delivery method updated. Your existing files and mockups are kept. Review the delivery instructions in your description before sending.')
      })
    } })
    const videoToggle = el.querySelector('[name="video_enabled"]')
    if (videoToggle) videoToggle.onchange = () => run(async () => {
      await save({ video_enabled: videoToggle.checked }); render()
      await ensureVideo(); render()
    })
    on('[data-video]', async () => { await save(); await ensureVideo(true); render() })
    on('[data-save-exit]', async () => { await save(); window.location.hash = '#listings' })
    on('[data-save]', async () => { await save({ rights_confirmed: Boolean(el.querySelector('[name="rights_confirmed"]')?.checked) }); render() })
    const go = async step => {
      if (step > 1 && !draft.assets.some(a => a.kind === 'digital')) { showMessage('Add at least one file for buyers to download.', true); return }
      if (step > 2 && !draft.assets.some(a => a.kind === 'image')) { showMessage('Add at least one listing photo. You can upload one or generate a mockup.', true); return }
      await save()
      // Route unfinished videos through their own page, even when a later tab is clicked.
      if (step >= 3 && !draft.etsy_listing_id && draft.video_enabled !== false && !currentVideo()) step = 3
      await save({ step, ...(step === 4 ? { details: { ...draft.details, who_made: 'i_did', when_made: Object.keys(madeWhen)[0] } } : {}) })
      if (step === 2 && !draft.etsy_listing_id && connection.can_use_listing_ai && connection.ai_configured && connection.configured
          && (!draft.ai_suggestions?.details || (draft.ai_input_signature && draft.ai_suggestions.input_signature !== draft.ai_input_signature))
          && (designAssets(draft.assets).length || draft.assets.some(a => a.kind === 'image'))) {
        try { draft = await commerceApi.suggest(id, { automatic: true }) }
        catch (error) { render(); showMessage(commerceError(error), true); return }
      }
      if (step >= 4) await fetchProperties()
      render()
      el.querySelector('h1')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      if (step === 3) { await ensureVideo(); render() }
    }
    el.querySelectorAll('[data-keyword]').forEach(button => { button.onclick = () => {
      const selected = new Set(intendedUses(draft.product_keywords))
      selected.has(button.dataset.keyword) ? selected.delete(button.dataset.keyword) : selected.add(button.dataset.keyword)
      draft.product_keywords = [...selected]
      button.setAttribute('aria-pressed', String(selected.has(button.dataset.keyword)))
      changed()
    } })
    on('[data-next]', () => go(Math.min(steps.length, draft.step + 1)))
    on('[data-back]', () => go(Math.max(1, draft.step - 1)))
    el.querySelectorAll('[data-step]').forEach(button => { button.onclick = () => run(() => go(Number(button.dataset.step))) })
    el.querySelectorAll('[data-upload]').forEach(input => {
      input.onchange = () => {
        const files = [...input.files], kind = input.dataset.upload
        run(async () => {
          await save()
          let completed = 0, uploadError
          const previewWarnings = []
          for (const file of files) {
            operation.text = `Uploading ${file.name}…`
            operation.done = completed
            syncProgressDialog()
            try {
              if (kind === 'digital') {
                operation.text = `Reading ${file.name}…`; syncProgressDialog()
                const prepared = await prepareProductFile(file, { maxFileSize: draft.delivery_method === 'google_drive' ? connection.drive?.max_file_size || 524288000 : 20971520, preserveOriginal: draft.delivery_method === 'google_drive' })
                if (prepared.previewNotice) previewWarnings.push(prepared.previewNotice)
                operation.text = `Uploading ${prepared.download.name}…`; syncProgressDialog()
                const source = await commerceApi.upload(id, prepared.download, kind, { preview_entries: prepared.entries })
                completed += 1
                previewWarnings.push(...await savePreviews(source, prepared))
              } else { await commerceApi.upload(id, file, kind); completed += 1 }
              operation.done = completed
              syncProgressDialog()
            }
            catch (error) { uploadError = error; break }
          }
          await refresh()
          render()
          showMessage(uploadError ? `${completed} file(s) saved. ${commerceError(uploadError)}` : `${completed} file(s) saved.${previewWarnings.length ? ` Some previews could not be prepared: ${previewWarnings.join(' · ')}` : ''}`, Boolean(uploadError || previewWarnings.length))
        }, { title: 'Uploading your files', total: files.length, done: 0, indeterminate: true })
      }
    })
    el.querySelectorAll('[data-refresh-previews]').forEach(button => { button.onclick = () => run(async () => {
      await save()
      const source = draft.assets.find(a => a.id === button.dataset.refreshPreviews)
      const blob = await commerceApi.asset(id, source.id)
      const prepared = await prepareProductFile(new File([blob], source.name, { type: source.content_type }), { maxFileSize: draft.delivery_method === 'google_drive' ? connection.drive?.max_file_size || 524288000 : 20971520, preserveOriginal: draft.delivery_method === 'google_drive' })
      await commerceApi.previewInventory(id, source.id, prepared.entries)
      const warnings = await savePreviews(source, prepared)
      await refresh(); render()
      showMessage(warnings.length ? warnings.join(' · ') : 'Product previews are ready.', Boolean(warnings.length))
    }, { title: 'Preparing product previews', text: 'Reading the original file and creating mockup copies…' }) })
    el.querySelectorAll('[data-preview]').forEach(button => { button.onclick = () => openDesignPreview(draft.assets.find(a => a.id === button.dataset.preview)) })
    el.querySelectorAll('[data-generator]').forEach(control => { control.onchange = () => {
      generatorOptions[control.dataset.generator] = control.type === 'checkbox' ? control.checked : control.value
      if (control.dataset.generator === 'color') {
        generatorOptions.colorChecked = true
        el.querySelector('[data-generator="colorChecked"]').checked = true
      }
      if (!subscription.can_generate_4k && generatorOptions.resolution === '4k') { generatorOptions.resolution = '2k'; control.value = '2k' }
      saveGeneratorOptions(generatorOptions)
    } })
    on('[data-generator-reset]', async () => { await save(); generatorOptions = { ...defaultGeneratorOptions }; saveGeneratorOptions(generatorOptions); render() })
    el.querySelectorAll('[data-remove]').forEach(button => { button.onclick = () => run(async () => { await save(); await commerceApi.removeAsset(id, button.dataset.remove); await refresh(); render() }) })
    el.querySelectorAll('[name="reference"]').forEach(input => { input.onchange = () => { selectedReference = input.value; const button = el.querySelector('[data-generate]'); if (button) button.disabled = false } })
    el.querySelectorAll('[data-cover]').forEach(button => { button.onclick = () => run(async () => {
      const images = draft.assets.filter(a => a.kind === 'image').map(a => a.id)
      await save({ image_order: [button.dataset.cover, ...images.filter(value => value !== button.dataset.cover)] }); render()
    }) })
    el.querySelectorAll('[data-reuse]').forEach(button => { button.onclick = () => run(async () => {
      await save()
      const asset = draft.assets.find(a => a.id === button.dataset.reuse)
      const blob = await commerceApi.asset(id, asset.id)
      await commerceApi.upload(id, new File([blob], asset.name, { type: blob.type }), button.dataset.kind)
      await refresh(); render(); showMessage(button.dataset.kind === 'image' ? 'Design added to your listing gallery.' : 'Image added as your design reference.')
    }) })
    el.querySelectorAll('[data-template-filter]').forEach(button => { button.onclick = () => run(async () => {
      if (templateFilter === button.dataset.templateFilter) return
      templateFilter = button.dataset.templateFilter
      templates = []; templatePage = 1; hasMore = false
      await loadTemplates()
    }) })
    on('[data-load-templates]', () => loadTemplates())
    on('[data-generate]', async () => {
      if (!designAssets(draft.assets).length || !selectedTemplates.size) { showMessage('Add a product image and choose at least one template.', true); return }
      if (selectedTemplates.size + draft.assets.filter(a => a.kind === 'image').length > connection.max_images) { showMessage(`Your gallery can contain up to ${connection.max_images} photos. Select fewer templates.`, true); return }
      await save()
      operation = { kind: 'mockups', title: 'Preparing your mockups' }
      const available = designAssets(draft.assets)
      const products = draft.assets.filter(a => a.kind === 'digital' && ['image/png', 'image/jpeg'].includes(a.content_type))
      const designs = selectedReference === 'auto' ? (products.length ? products : available) : available.filter(a => a.id === selectedReference)
      const offset = draft.assets.filter(a => a.kind === 'image' && a.name.startsWith('mockup-')).length
      const pending = [...selectedTemplates]
      generation = { done: 0, total: pending.length, label: 'Preparing your design…' }
      render()
      let count = 0, failure
      try {
        for (const templateId of pending) {
          if (!alive()) break
          generation.label = `Rendering mockup ${count + 1} of ${pending.length}…`
          render()
          const reference = designs[(offset + count) % designs.length]
          const productImage = await loadImage(await getUrl(reference))
          const template = await getPublicMockupDetail(templateId)
          const overrides = generatorOverrides({ ...generatorOptions, format: 'jpeg', resolution: generatorOptions.resolution === '4k' && !subscription.can_generate_4k ? '2k' : generatorOptions.resolution })
          if (overrides.multiLayerMode === 'mix' && designs.length > 1) {
            overrides.layerImages = await Promise.all((template.layers || []).map((_, layer) => getUrl(designs[(offset + count + layer) % designs.length]).then(loadImage)))
          }
          const baseUrl = await ensureResolution(template, overrides.resolution)
          const baseImg = await loadImage(baseUrl)
          const result = await renderMockup(template, productImage, { overrides, baseImg, applyWatermark: subscription.has_watermark }, baseImg)
          if (alive()) {
            clearProgressMockup()
            progressMockupUrl = URL.createObjectURL(result.blob)
          }
          try {
            await generationHistory.save(template, result.blob, reference.id, {
              source: 'etsy', ownerId: historyOwner, listingId: id,
              fileName: `mockup-${templateId}-${Date.now()}.jpg`,
            })
          } catch { /* Local history must not prevent saving the listing gallery. */ }
          generation.label = `Saving mockup ${count + 1} of ${pending.length}…`
          render()
          try { await commerceApi.upload(id, new File([result.blob], `mockup-${templateId}-${Date.now()}.jpg`, { type: 'image/jpeg' }), 'image') }
          finally { URL.revokeObjectURL(result.url) }
          selectedTemplates.delete(templateId)
          count += 1
          generation.done = count
          await refresh()
          render()
        }
      } catch (error) { failure = error }
      generation.label = failure ? 'Batch stopped. Completed mockups are saved.' : 'Your mockups are ready.'
      await refresh(); render()
      showMessage(failure ? `${count} mockup(s) saved. ${commerceError(failure)}` : `${count} mockup(s) added to your gallery.`, Boolean(failure))
    })
    on('[data-suggest]', async () => { await save(); draft = await commerceApi.suggest(id); render() }, { title: 'Preparing AI suggestions', text: 'Your form will be filled automatically. Please wait.' })
    const category = el.querySelector('[name="category"]')
    if (category) category.onchange = () => run(async () => {
      const values = readForm()
      const previous = draft.details.taxonomy_id
      draft.details = values.details
      if (previous !== draft.details.taxonomy_id) draft.details.properties = []
      await fetchProperties(); renderProperties(); changed()
    })
    const confirmation = el.querySelector('[name="rights_confirmed"]')
    const confirmationError = el.querySelector('#commerce-confirmation-error')
    if (confirmation) confirmation.onchange = () => {
      if (confirmation.checked) {
        confirmation.removeAttribute('aria-invalid')
        confirmation.closest('label').classList.remove('commerce-confirmation-invalid')
        confirmationError.hidden = true
        confirmationError.textContent = ''
      }
    }
    const submit = el.querySelector('[data-submit]')
    if (submit) submit.onclick = () => {
      if (busy) return
      if (!confirmation.checked) {
        confirmationError.textContent = 'Please check the box above to confirm your rights to sell these files and that you have reviewed the listing before sending it to Etsy.'
        confirmationError.hidden = false
        confirmation.setAttribute('aria-invalid', 'true')
        confirmation.closest('label').classList.add('commerce-confirmation-invalid')
        confirmation.closest('label').scrollIntoView({ block: 'center' })
        confirmation.focus({ preventScroll: true })
        return
      }
      return run(async () => {
        if (!draft.etsy_listing_id && draft.video_enabled !== false && !currentVideo()) {
          await go(3)
          showMessage('Review your listing video, then return to Review & send.')
          return
        }
        await save()
        await save({ rights_confirmed: true })
        draft = await commerceApi.submit(id, draft.revision); render()
      })
    }
    on('[data-edit-remote]', async () => { draft = await commerceApi.edit(id, draft.revision); snapshot = JSON.parse(JSON.stringify(draft)); await fetchProperties(); render() })
    on('[data-resume]', async () => { draft = await commerceApi.submit(id, draft.revision); render() })
    on('[data-reconcile]', async () => { draft = await commerceApi.reconcile(id, el.querySelector('[name="reconcile_id"]')?.value || null); render() })
  }

  Promise.all([commerceApi.get(id), commerceApi.status(), getSubscriptionStatus()]).then(async ([saved, state, plan]) => {
    subscription = plan
    if (!subscription.can_generate_4k && generatorOptions.resolution === '4k') generatorOptions.resolution = '2k'
    if (!alive()) return
    draft = saved; snapshot = JSON.parse(JSON.stringify(saved)); connection = state
    render()
    if (state.configured) {
      try { nodes = await commerceApi.taxonomy(); await fetchProperties(); if (!dirty && !busy) render(); else { const list = el.querySelector('#etsy-categories'); if (list) list.innerHTML = nodes.map(n => `<option value="${e(n.name)}"></option>`).join('') } }
      catch (error) { showMessage(`Categories could not be loaded. ${commerceError(error)}`, true) }
    }
  }).catch(error => { if (alive()) el.innerHTML = `<div class="commerce-message commerce-message-error" role="alert">${e(commerceError(error))}</div><a href="#listings">Back to your listings</a>` })
  return el
}
