import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { loadModule, memoryStorage } from './modules.js'
import { rankTemplates, templateQueries } from '../src/components/commerce/designSuggestions.js'

const copy = value => JSON.parse(JSON.stringify(value))
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)) }

async function mountListings(t, asset) {
  const dom = new JSDOM('<body></body>', { url: 'https://vizu.ink/#listings' })
  const revoked = [], created = [], requested = [], images = []
  const createElement = dom.window.document.createElement.bind(dom.window.document)
  dom.window.document.createElement = (...args) => {
    const element = createElement(...args)
    if (args[0] === 'img') images.push(element)
    return element
  }
  const { Listings } = await loadModule(new URL('../src/components/commerce/Listings.js', import.meta.url), {
    window: dom.window, document: dom.window.document,
    URL: { createObjectURL: blob => { created.push(blob); return 'blob:thumbnail' }, revokeObjectURL: url => revoked.push(url) },
  }, {
    '../../services/commerceApi.js': { commerceError: error => error.message, commerceApi: {
      status: async () => ({}),
      list: async () => [
        { id: 'one', title: 'First listing', status: 'complete', asset_count: 3, updated_at: '2026-12-08', thumbnail_asset_id: 'photo-one' },
        { id: 'two', title: 'Empty listing', status: 'editing', asset_count: 0, updated_at: '2026-12-08', thumbnail_asset_id: null },
      ],
      asset: async (...args) => { requested.push(args); return asset() },
    } },
    './commerce.css': {},
  })
  const el = Listings()
  dom.window.document.body.append(el)
  t.after(() => { el.dispose(); dom.window.close() })
  await settle()
  return { el, dom, requested, created, revoked, images }
}

test('listing cards load the selected thumbnail and preserve empty placeholders', async t => {
  const ui = await mountListings(t, async () => new Blob(['photo']))
  assert.deepEqual(ui.requested, [['one', 'photo-one']])
  // jsdom does not decode images; simulate a successful browser image load.
  ui.images[0].onload()
  assert.equal(ui.el.querySelector('.commerce-list-thumbnail img').src, 'blob:thumbnail')
  assert.equal(ui.el.querySelectorAll('.commerce-list-thumbnail svg').length, 1)
  assert.equal(ui.el.querySelectorAll('.commerce-list-thumbnail').length, 2)
  assert.equal(ui.el.querySelector('[data-thumbnail]').dataset.thumbnail, 'photo-one')
  assert.equal(ui.el.querySelector('.commerce-list-link').getAttribute('href'), '#listings/one')
  assert.equal(ui.created.length, 1)
  ui.el.dispose()
  assert.deepEqual(ui.revoked, ['blob:thumbnail'])
})

test('a failed listing thumbnail does not prevent listing links or placeholders', async t => {
  const ui = await mountListings(t, async () => { throw new Error('Photo unavailable') })
  assert.equal(ui.el.querySelectorAll('.commerce-list-link').length, 2)
  assert.equal(ui.el.querySelectorAll('.commerce-list-thumbnail svg').length, 2)
  assert.equal(ui.created.length, 0)
})

test('leaving the listing page before a photo arrives does not leak an object URL', async t => {
  let resolve
  const pending = new Promise(done => { resolve = done })
  const ui = await mountListings(t, () => pending)
  ui.el.dispose()
  resolve(new Blob(['late photo']))
  await settle()
  assert.equal(ui.created.length, 0)
})
const draftFixture = () => ({
  id: '12345678-1234-1234-1234-123456789012', step: 4, revision: 1, status: 'editing', title: 'Seller title',
  video_enabled: false, gallery_signature: 'gallery-v1', product_notes: '', language: 'en', currency: 'USD', rights_confirmed: false,
  details: { title: 'Seller title', description: 'Digital product. No physical item.', price: '4.50', quantity: 999,
    taxonomy_id: 7, tags: ['printable'], materials: [], who_made: 'i_did', when_made: '2020_2026',
    is_supply: false, should_auto_renew: false, properties: [], image_alt_texts: {} },
  assets: [{ id: 'file', kind: 'digital', name: 'download.png', size: 1000, rank: 1 }, { id: 'photo', kind: 'image', name: 'photo.jpg', size: 1000, rank: 1 }],
  ai_suggestions: { details: { title: 'Suggested botanical art', description: 'AI description of the digital design.', tags: ['botanical art'], taxonomy_id: 7, properties: [] }, warnings: [], category: 'Art > Prints' },
})

test('template recommendations prioritize product tags over incidental scene tags', () => {
  const draft = { product_keywords: ['T-shirt', 'Watercolor'], product_notes: '', assets: [] }
  const templates = [
    { id: 1, tags: ['tote bag', 'canvas bag', 'white bag', 't-shirt', 'watercolor'] },
    { id: 2, tags: ['sweatshirt', 'crewneck', 'white sweatshirt'] },
    { id: 3, tags: ['t-shirt', 'tee', 'white t-shirt'] },
  ]
  assert.equal(rankTemplates(templates, draft)[0].id, 3)
})

async function mount(t, data = draftFixture(), overrides = {}, services = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: `http://localhost/#listings/${data.id}` })
  dom.window.HTMLElement.prototype.scrollIntoView = () => {}
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true }
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false }
  let saved = copy(data)
  const saves = [], submissions = []
  const api = {
    get: async () => copy(saved),
    status: async () => ({ configured: true, ai_configured: true, can_use_listing_ai: true, storage_ready: true, max_images: 20, shop: { name: 'MyShop', shop_id: 100, currency: 'USD' } }),
    taxonomy: async () => [{ id: 7, name: 'Art > Prints' }, { id: 8, name: 'Craft Supplies > Digital' }],
    properties: async () => [],
    asset: async () => new Blob(['image']),
    save: async (id, payload) => {
      saves.push(copy(payload))
      saved = { ...saved, ...payload, details: { ...saved.details, ...(payload.details || {}) }, revision: saved.revision + 1 }
      saved.title = saved.details.title
      return copy(saved)
    },
    upload: async (id, file, kind, metadata = {}) => { const asset = { ...metadata, id: `asset-${saved.assets.length}`, name: file.name, kind, content_type: file.type, rank: saved.assets.length + 1, size: 1000 }; saved.assets.push(asset); return copy(asset) },
    submit: async (id, revision) => { submissions.push({ id, revision }); saved.status = 'submitting'; return copy(saved) },
    suggest: async () => { saved.status = 'analyzing'; return copy(saved) },
    ...overrides,
  }
  const { ListingWizard } = await loadModule(new URL('../src/components/commerce/ListingWizard.js', import.meta.url), {
    window: dom.window, document: dom.window.document, File: dom.window.File, URL: { createObjectURL: blob => `blob:${blob.testId || 'test-image'}`, revokeObjectURL: () => {} },
    setTimeout, clearTimeout, localStorage: services.storage || memoryStorage(),
  }, {
    '../../services/commerceApi.js': { commerceApi: api, commerceError: error => error.response?.data?.detail || error.message },
    '../../services/mockupApi.js': { getPublicMockups: services.getPublicMockups || (async () => ({ results: [] })), getPublicMockupDetail: async id => ({ id }) },
    '../../services/mockupRenderer.js': { renderMockup: services.renderMockup || (async () => ({ blob: new Blob(['image']), url: 'blob:test' })) },
    '../../services/subscription.js': { getSubscriptionStatus: async () => services.plan || ({ can_generate_4k: true, has_watermark: false }) },
    '../../services/ResolutionHelper.js': { ensureResolution: async () => 'base.jpg' },
    '../../utils/images.js': { loadImage: services.loadImage || (async () => ({})) },
    './productPreviews.js': { prepareProductFile: services.prepareProductFile || (async file => ({ download: file, entries: [], async *previews() {} })), rasterPreview: services.rasterPreview || (async () => new Blob(['png'], { type: 'image/png' })) },
    './listingVideo.js': { selectVideoImages: images => images, videoMime: () => 'video/mp4', createListingVideo: services.createListingVideo || (async () => new dom.window.File(['video'], 'listing-preview.mp4', { type: 'video/mp4' })) },
    '../../services/GenerationHistoryService.js': { generationHistory: { save: services.saveHistory || (async () => {}) } },
    '../../services/auth.js': { getUser: () => ({ pk: 42 }) },
    './commerce.css': {},
  })
  const el = ListingWizard(data.id)
  dom.window.document.body.appendChild(el)
  t.after(() => { el.dispose(); dom.window.close() })
  await settle()
  const set = (name, value) => {
    const input = el.querySelector(`[name="${name}"]`)
    input.value = value
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    return input
  }
  const click = async selector => { el.querySelector(selector).click(); await settle() }
  return { el, dom, saves, submissions, set, click, saved: () => saved }
}

test('automatically filled AI suggestions remain editable and edits persist', async t => {
  const data = draftFixture()
  data.details = { ...data.details, ...data.ai_suggestions.details }
  const ui = await mount(t, data)
  assert.equal(ui.el.querySelector('[data-apply]'), null)
  assert.equal(ui.el.querySelector('[name="title"]').value, 'Suggested botanical art')
  ui.set('title', 'My edited botanical title')
  await ui.click('[data-save-exit]')
  assert.equal(ui.saves.at(-1).details.title, 'My edited botanical title')
  assert.equal(ui.saves.at(-1).details.description, 'AI description of the digital design.')
  assert.equal(ui.dom.window.location.hash, '#listings')
})

test('category changes are persisted and previous attributes are cleared', async t => {
  const data = draftFixture()
  data.details.properties = [{ property_id: 1, value_ids: [2], values: ['Green'] }]
  const ui = await mount(t, data)
  const input = ui.set('category', 'Craft Supplies > Digital')
  input.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }))
  await settle()
  await ui.click('[data-save-exit]')
  assert.equal(ui.saves.at(-1).details.taxonomy_id, 8)
  assert.deepEqual(ui.saves.at(-1).details.properties, [])
})

test('review requires explicit confirmation and queues exactly one draft submission', async t => {
  const data = draftFixture(); data.step = 5
  const ui = await mount(t, data)
  await ui.click('[data-submit]')
  assert.equal(ui.submissions.length, 0)
  const confirmation = ui.el.querySelector('[name="rights_confirmed"]')
  const error = ui.el.querySelector('#commerce-confirmation-error')
  assert.equal(error.hidden, false)
  assert.match(error.textContent, /check the box above/)
  assert.equal(confirmation.getAttribute('aria-invalid'), 'true')
  assert.equal(ui.dom.window.document.activeElement, confirmation)
  assert.equal(ui.dom.window.document.querySelector('.commerce-progress-dialog'), null)
  assert.equal(ui.saves.length, 0)
  confirmation.click()
  assert.equal(error.hidden, true)
  assert.equal(confirmation.hasAttribute('aria-invalid'), false)
  await ui.click('[data-submit]')
  assert.equal(ui.submissions.length, 1)
  assert.equal(ui.saves.at(-1).rights_confirmed, true)
  assert.equal(ui.submissions[0].revision, 2)
  assert.match(ui.el.textContent, /Sending your digital product/)
  assert.equal(ui.el.querySelector('[data-submit]'), null)
})

test('a revision conflict keeps unsaved input visible and does not navigate away', async t => {
  const ui = await mount(t, draftFixture(), { save: async () => { throw { response: { data: { detail: 'This draft changed in another tab.' } } } } })
  ui.set('title', 'My unsaved changes')
  await ui.click('[data-save-exit]')
  assert.equal(ui.el.querySelector('[name="title"]').value, 'My unsaved changes')
  assert.match(ui.el.querySelector('[data-message]').textContent, /another tab/)
  assert.match(ui.dom.window.location.hash, /^#listings\//)
  assert.equal(ui.el.querySelector('[data-save-exit]').disabled, false)
})

test('listing photo alt text is editable and saved with the gallery', async t => {
  const data = draftFixture(); data.step = 2
  const ui = await mount(t, data)
  ui.set('alt_photo', 'A botanical print shown in a white frame.')
  await ui.click('[data-next]')
  assert.equal(ui.saved().details.image_alt_texts.photo, 'A botanical print shown in a white frame.')
  assert.equal(ui.saved().step, 3)
})

test('raw titles, descriptions and filenames are displayed as text', async t => {
  const data = draftFixture(); data.step = 5
  data.title = '<img src=x onerror=alert(1)>'
  data.details.description = '<script>document.evil = true</script>'
  data.assets[0].name = '<img src=x>.png'
  const ui = await mount(t, data)
  assert.equal(ui.el.querySelector('script'), null)
  assert.equal(ui.el.querySelector('[onerror]'), null)
  assert.match(ui.el.textContent, /<script>/)
})

test('missing download files or photos block forward navigation', async t => {
  const data = draftFixture(); data.step = 1; data.assets = []
  const ui = await mount(t, data)
  await ui.click('[data-next]')
  assert.equal(ui.saves.length, 0)
  assert.match(ui.el.querySelector('[data-message]').textContent, /at least one file/)
})

test('keywords toggle accessibly and persist without changing seller notes', async t => {
  const data = draftFixture(); data.step = 1; data.product_notes = 'My licence terms'; data.product_keywords = []
  const ui = await mount(t, data)
  await ui.click('[data-keyword="T-shirt"]')
  await ui.click('[data-keyword="Clipart"]')
  assert.equal(ui.el.querySelector('[data-keyword="T-shirt"]').getAttribute('aria-pressed'), 'true')
  await ui.click('[data-keyword="Clipart"]')
  await ui.click('[data-save-exit]')
  assert.deepEqual(ui.saves.at(-1).product_keywords, ['T-shirt'])
  assert.equal(ui.saved().product_notes, 'My licence terms')
})

test('PNG downloads become the default design and matching templates load automatically', async t => {
  const data = draftFixture(); data.step = 2; data.product_keywords = ['T-shirt', 'PNG']
  data.assets[0].content_type = 'image/png'
  const queries = []
  const ui = await mount(t, data, {}, { getPublicMockups: async params => { queries.push(params); return { results: [{ id: 11, tags: ['white shirt'], thumbnail_url: 'shirt.jpg' }] } } })
  assert.equal(ui.el.querySelector('[name="reference"]').value, 'auto')
  assert.equal(ui.el.querySelector('[data-generate]').disabled, false)
  assert.ok(queries.some(q => q.search === 'shirt'))
  assert.ok(ui.el.querySelector('[data-template="11"]'))
})

test('optional AI fields stay collapsed, while required category attributes stay visible', async t => {
  const ui = await mount(t, draftFixture(), { properties: async () => [
    { property_id: 1, display_name: 'Required color', is_required: true, possible_values: [] },
    { property_id: 2, display_name: 'Optional room', possible_values: [] },
  ] })
  assert.equal(ui.el.querySelector('[data-optional]').open, false)
  assert.equal(ui.el.querySelector('[name="tags"]').closest('[data-optional]'), null)
  assert.equal(ui.el.querySelector('[name="property_1"]').closest('[data-optional]'), null)
  assert.ok(ui.el.querySelector('[name="property_2"]').closest('[data-optional]'))
})

test('uploads keep the loading sweep active while reporting completed files', async t => {
  const data = draftFixture(); data.step = 2
  const releases = []
  const ui = await mount(t, data, {
    upload: () => new Promise(resolve => releases.push(resolve)),
  })
  const input = ui.el.querySelector('[data-upload="image"]')
  Object.defineProperty(input, 'files', { value: [
    new ui.dom.window.File(['first'], 'first.png', { type: 'image/png' }),
    new ui.dom.window.File(['second'], 'second.png', { type: 'image/png' }),
  ] })
  input.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }))
  await settle()
  const modal = ui.dom.window.document.querySelector('.commerce-progress-dialog')
  assert.equal(modal.open, true)
  assert.match(modal.textContent, /Uploading your files/)
  assert.equal(modal.querySelector('progress').hasAttribute('value'), false)
  assert.equal(modal.querySelector('[data-progress-count]').textContent, '0 / 2 completed')
  releases[0](); await settle()
  assert.equal(releases.length, 2)
  assert.equal(modal.querySelector('progress').hasAttribute('value'), false)
  assert.equal(modal.querySelector('[data-progress-count]').textContent, '1 / 2 completed')
  releases[1](); await settle()
  assert.equal(ui.dom.window.document.querySelector('.commerce-progress-dialog'), null)
  assert.equal(ui.el.querySelector('[data-upload="image"]').disabled, false)
})

test('mockup progress shows each saved image while the next render is pending', async t => {
  const data = draftFixture(); data.step = 2; data.assets[0].content_type = 'image/png'
  let release, renders = 0
  const second = new Promise(resolve => { release = resolve })
  const ui = await mount(t, data, {}, {
    getPublicMockups: async () => ({ results: [{ id: 11, tags: ['frame'] }, { id: 12, tags: ['card'] }] }),
    renderMockup: async () => { if (++renders === 2) await second; return { blob: new Blob(['image']), url: 'blob:rendered' } },
  })
  await ui.click('[data-template="11"]'); await ui.click('[data-template="12"]')
  await ui.click('[data-generate]')
  assert.equal(ui.el.querySelector('progress'), null)
  const modal = ui.dom.window.document.querySelector('dialog')
  assert.equal(modal.open, true)
  assert.match(modal.textContent, /Creating your mockups/)
  assert.equal(modal.querySelector('progress').value, 1)
  assert.equal(modal.querySelector('progress').max, 2)
  assert.equal(modal.querySelector('[data-progress-preview]').hidden, false)
  assert.match(modal.querySelector('[data-progress-preview] img').getAttribute('src'), /^blob:/)
  const cancel = new ui.dom.window.Event('cancel', { cancelable: true })
  modal.dispatchEvent(cancel)
  assert.equal(cancel.defaultPrevented, true)
  assert.ok(ui.el.textContent.includes('mockup-11-'))
  assert.equal(ui.el.querySelector('[data-next]').disabled, true)
  release(); await settle()
  assert.equal(ui.el.querySelector('progress'), null)
  assert.equal(ui.el.querySelector('[data-next]').disabled, false)
  assert.equal(renders, 2)
  assert.equal(ui.dom.window.document.querySelector('dialog'), null)
})

test('a failed Etsy authorization request can be retried from the connection page', async t => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/#shops' })
  t.after(() => dom.window.close())
  let calls = 0
  const { Shops } = await loadModule(new URL('../src/components/commerce/Shops.js', import.meta.url), { window: dom.window, document: dom.window.document, URLSearchParams }, {
    '../../services/commerceApi.js': { commerceApi: {
      status: async () => ({ configured: true, shop: null }),
      connect: async () => { calls++; throw new Error('Etsy is unavailable. Please try again.') },
    }, commerceError: error => error.message },
    './commerce.css': {},
  })
  const el = Shops()
  dom.window.document.body.appendChild(el)
  await settle()
  el.querySelector('[data-connect]').click()
  await settle()
  assert.equal(el.querySelector('[data-connect]').disabled, false)
  assert.match(el.querySelector('[data-message]').textContent, /unavailable/)
  el.querySelector('[data-connect]').click()
  await settle()
  assert.equal(calls, 2)
})


test('automatic mockups rotate product images and allow a manual override', async t => {
  for (const manual of [false, true]) {
    const data = draftFixture(); data.step = 2
    data.assets[0].content_type = 'image/png'
    data.assets.push({ id: 'second', kind: 'digital', name: 'second.png', content_type: 'image/png' })
    const used = []
    const ui = await mount(t, data, { asset: async (_, assetId) => ({ testId: assetId }) }, {
      getPublicMockups: async () => ({ results: [11, 12, 13].map(id => ({ id, tags: ['frame'] })) }),
      loadImage: async url => url,
      renderMockup: async (_, image) => { used.push(image); return { blob: new Blob(['image']), url: 'blob:result' } },
    })
    if (manual) {
      const select = ui.set('reference', 'second')
      select.dispatchEvent(new ui.dom.window.Event('change'))
    }
    for (const id of [11, 12, 13]) await ui.click(`[data-template="${id}"]`)
    await ui.click('[data-generate]')
    assert.deepEqual(used, manual ? ['blob:second', 'blob:second', 'blob:second'] : ['blob:file', 'blob:second', 'blob:file'])
  }
})

test('pending previews hide broken image icons until the image loads', async t => {
  let resolve
  const ui = await mount(t, draftFixture(), { asset: () => new Promise(r => { resolve = r }) })
  await ui.click('[data-step="5"]')
  const image = ui.el.querySelector('[data-asset-image]')
  assert.equal(image.hidden, true)
  assert.match(image.previousElementSibling.textContent, /Loading preview/)
  resolve(new Blob(['image'])); await settle()
  image.dispatchEvent(new ui.dom.window.Event('load'))
  assert.equal(image.hidden, false)
  assert.equal(image.previousElementSibling.hidden, true)
})


test('upload modal reports the active file and closes on upload failure', async t => {
  const data = draftFixture(); data.step = 1
  let reject
  const pending = new Promise((_, r) => { reject = r })
  const ui = await mount(t, data, { upload: () => pending })
  const input = ui.el.querySelector('[data-upload="digital"]')
  Object.defineProperty(input, 'files', { value: [new ui.dom.window.File(['image'], 'new.png', { type: 'image/png' })] })
  input.dispatchEvent(new ui.dom.window.Event('change'))
  await settle()
  const modal = ui.dom.window.document.querySelector('dialog')
  assert.equal(modal.open, true)
  assert.match(modal.textContent, /Uploading new.png/)
  assert.equal(ui.el.querySelector('[data-next]').disabled, true)
  reject(new Error('Upload failed')); await settle()
  assert.equal(ui.dom.window.document.querySelector('dialog'), null)
  assert.match(ui.el.querySelector('[data-message]').textContent, /Upload failed/)
  assert.equal(ui.el.querySelector('[data-next]').disabled, false)
})

test('AI modal stays open until saved suggestions arrive and fill the editable form', async t => {
  const data = draftFixture()
  let analyzing = false, finished = false
  const ui = await mount(t, data, {
    suggest: async () => { analyzing = true; return { ...data, status: 'analyzing' } },
    get: async () => !analyzing ? data : !finished ? { ...data, status: 'analyzing' } : {
      ...data, step: 4, revision: 2, status: 'editing', title: 'Automatic AI title',
      details: { ...data.details, ...data.ai_suggestions.details, title: 'Automatic AI title' },
    },
  })
  await ui.click('[data-suggest]')
  const modal = ui.dom.window.document.querySelector('dialog')
  assert.equal(modal.open, true)
  assert.match(modal.textContent, /automatically/)
  assert.doesNotMatch(ui.el.textContent, /You can leave this page/)
  finished = true
  await new Promise(resolve => setTimeout(resolve, 800)); await settle()
  assert.equal(ui.dom.window.document.querySelector('dialog'), null)
  assert.equal(ui.el.querySelector('[name="title"]').value, 'Automatic AI title')
  assert.equal(ui.el.querySelector('[name="description"]').value, 'AI description of the digital design.')
  assert.equal(ui.el.querySelector('[name="title"]').disabled, false)
})


test('generator controls persist shared preferences and reach the renderer', async t => {
  const data = draftFixture(); data.step = 2; data.assets[0].content_type = 'image/png'
  const storage = memoryStorage(), calls = []
  const ui = await mount(t, data, {}, {
    storage, getPublicMockups: async () => ({ results: [{ id: 11, tags: ['shirt'] }] }),
    renderMockup: async (_, image, options) => { calls.push(options); return { blob: new Blob(['image']), url: 'blob:result' } },
  })
  for (const [key, value] of Object.entries({ placement: 'fit', vertical: 'top', horizontal: 'left', color: '#ff0000', resolution: '4k' })) {
    const control = ui.el.querySelector(`[data-generator="${key}"]`)
    control.value = value
    control.dispatchEvent(new ui.dom.window.Event('change'))
  }
  await ui.click('[data-template="11"]'); await ui.click('[data-generate]')
  assert.equal(calls[0].overrides.productColor, '#ff0000')
  assert.equal(calls[0].overrides.placement, 'fit')
  assert.equal(calls[0].overrides.verticalAlign, 'top')
  assert.equal(calls[0].overrides.horizontalAlign, 'left')
  assert.equal(calls[0].overrides.resolution, '4k')
  assert.equal(calls[0].overrides.format, 'jpeg')
  assert.equal(calls[0].applyWatermark, false)
  assert.equal(JSON.parse(storage.getItem('mockup_gen_options')).placement, 'fit')
})

test('source designs are thumbnails with an accessible larger preview', async t => {
  const data = draftFixture(); data.step = 2; data.assets[0].content_type = 'image/png'
  const ui = await mount(t, data)
  assert.ok(ui.el.querySelector('.commerce-design-grid [data-preview="file"]'))
  await ui.click('[data-preview="file"]')
  const dialog = ui.dom.window.document.querySelector('.commerce-design-dialog')
  assert.equal(dialog.open, true)
  assert.equal(dialog.querySelector('img').getAttribute('src'), 'blob:test-image')
  assert.equal(dialog.querySelector('img').alt, 'download.png')
  dialog.querySelector('[data-close-preview]').click()
  assert.equal(dialog.open, false)
})

test('saved 4K preference cannot bypass the current plan', async t => {
  const data = draftFixture(); data.step = 2; data.assets[0].content_type = 'image/png'
  const ui = await mount(t, data, {}, { plan: { can_generate_4k: false, has_watermark: true }, storage: memoryStorage({ mockup_gen_options: JSON.stringify({ resolution: '4k' }) }) })
  const control = ui.el.querySelector('[data-generator="resolution"]')
  assert.equal(control.value, '2k')
  assert.equal(control.querySelector('[value="4k"]').disabled, true)
})


test('exhausted free allowance disables AI, offers paid plans and keeps manual fields editable', async t => {
  let calls = 0
  const { el, click, set } = await mount(t, draftFixture(), {
    status: async () => ({ configured: true, ai_configured: true, can_use_listing_ai: false, ai_quota: { limit: 10, remaining: 0, used: 10, reserved: 0 } }),
    suggest: async () => { calls++ },
  })
  assert.equal(el.querySelector('[data-suggest]').disabled, true)
  assert.match(el.querySelector('[data-ai-quota]').textContent, /0 of 10/)
  assert.ok(el.querySelector('.commerce-ai-panel a[href="#pricing"]'))
  await click('[data-suggest]')
  assert.equal(calls, 0)
  assert.equal(set('title', 'Manually edited title').disabled, false)
})


test('free allowance shows available AI credits and enables generation', async t => {
  const { el } = await mount(t, draftFixture(), {
    status: async () => ({ configured: true, ai_configured: true, can_use_listing_ai: true, ai_quota: { limit: 10, remaining: 7, used: 3, reserved: 0 } }),
  })
  assert.equal(el.querySelector('[data-suggest]').disabled, false)
  assert.match(el.querySelector('[data-ai-quota]').textContent, /7 of 10/)
})


test('ZIP upload keeps the original download and links generated previews to it', async t => {
  const data = draftFixture(); data.step = 1; data.assets = []
  const ui = await mount(t, data, {}, {
    prepareProductFile: async file => ({ download: file, entries: [{ name: 'art.svg', preview: true }, { name: 'readme.txt', preview: false }], async *previews() { yield { name: 'art.svg', file } } }),
  })
  const input = ui.el.querySelector('[data-upload="digital"]')
  const file = new ui.dom.window.File(['original ZIP bytes'], 'bundle.zip', { type: 'application/zip' })
  Object.defineProperty(input, 'files', { value: [file] })
  input.dispatchEvent(new ui.dom.window.Event('change')); await settle()
  const assets = ui.saved().assets
  assert.equal(assets.filter(a => a.kind === 'digital').length, 1)
  assert.equal(assets[0].name, 'bundle.zip')
  assert.equal(assets[1].kind, 'reference')
  assert.equal(assets[1].source, assets[0].id)
  assert.equal(assets[1].source_path, 'art.svg')
  assert.equal(ui.el.querySelector('[data-upload="reference"]'), null)
  assert.ok(ui.el.textContent.includes('readme.txt'))
  assert.ok(!ui.el.textContent.includes('Your design for mockups'))
})

test('video has its own step after photos and is reused through details and review', async t => {
 const data = draftFixture(); delete data.video_enabled; data.step = 2
 let calls=0
 const ui=await mount(t,data,{}, { createListingVideo: async()=>{calls++;return new File(['mp4'],'listing-preview.mp4',{type:'video/mp4'})} })
 assert.equal(ui.el.querySelector('[name="video_enabled"]'),null)
 assert.equal(calls,0)
 await ui.click('[data-next]')
 assert.equal(ui.saved().step,3)
 assert.equal(ui.el.querySelector('[name="video_enabled"]').checked,true)
 assert.equal(calls,1)
 assert.equal(ui.saved().assets.find(a=>a.kind==='video').source_path,'gallery-v1')
 assert.ok(ui.el.querySelector('video[controls]'))
 await ui.click('[data-next]')
 assert.equal(ui.saved().step,4)
 assert.ok(ui.el.querySelector('[name="title"]'))
 await ui.click('[data-next]')
 assert.equal(ui.saved().step,5)
 assert.ok(ui.el.querySelector('[data-submit]'))
 await ui.click('[data-step="2"]'); await ui.click('[data-next]')
 assert.equal(calls,1)
})

test('video generation failure stays on the video step with retry and opt-out', async t => {
 const data=draftFixture();data.video_enabled=true;data.step=2
 const ui=await mount(t,data,{}, {createListingVideo: async()=>{throw new Error('MP4 unavailable')}})
 await ui.click('[data-step="5"]')
 assert.equal(ui.saved().step,3)
 assert.equal(ui.saved().assets.length,2)
 assert.match(ui.el.querySelector('[data-message]').textContent,/MP4 unavailable/)
 const toggle=ui.el.querySelector('[name="video_enabled"]');toggle.checked=false;toggle.dispatchEvent(new ui.dom.window.Event('change'))
 await settle();await ui.click('[data-step="5"]')
 assert.equal(ui.saved().video_enabled,false)
 assert.equal(ui.saved().step,5)
 assert.equal(ui.el.querySelector('video'),null)
})

test('mockup batches do not create videos; completing photos rebuilds only a stale video', async t => {
 const data = draftFixture(); data.step = 2; data.video_enabled = true
 data.assets[0].content_type = 'image/png'
 let calls = 0
 const ui = await mount(t, data, {}, {
   getPublicMockups: async () => ({results: [{id: 11, tags: ['shirt']}]}),
   createListingVideo: async () => { calls++; return new File(['mp4'], 'preview.mp4', {type: 'video/mp4'}) },
 })
 await ui.click('[data-template="11"]'); await ui.click('[data-generate]')
 await ui.click('[data-template="11"]'); await ui.click('[data-generate]')
 assert.equal(calls, 0)
 assert.equal(ui.saved().assets.filter(a => a.kind === 'image').length, 3)
 await ui.click('[data-next]')
 assert.equal(calls, 1)
 await ui.click('[data-back]')
 ui.saved().gallery_signature = 'gallery-v2'
 await ui.click('[data-template="11"]'); await ui.click('[data-generate]')
 assert.equal(calls, 1)
 await ui.click('[data-next]')
 assert.equal(calls, 2)
 assert.equal(ui.saved().assets.filter(a => a.kind === 'video').at(-1).source_path, 'gallery-v2')
})

test('review cannot silently generate a missing video during submission', async t => {
 const data = draftFixture(); data.step = 5; data.video_enabled = true
 const ui = await mount(t, data)
 await ui.click('[name="rights_confirmed"]')
 await ui.click('[data-submit]')
 assert.equal(ui.saved().step, 3)
 assert.equal(ui.submissions.length, 0)
 assert.ok(ui.el.querySelector('[data-listing-video]'))
 assert.match(ui.el.querySelector('[data-message]').textContent, /Review your listing video/)
})

test('favorites filter persists across pagination and uses clean product thumbnails', async t => {
  const data = draftFixture(); data.step = 2
  const queries = []
  const ui = await mount(t, data, {}, { getPublicMockups: async params => {
    queries.push(params)
    const id = params.favorites_only ? params.page + 100 : 1
    return { results: [{ id, tags: ['shirt'], thumbnail_url: `clean-${id}.jpg`, preview_thumbnail_url: 'vizu-logo.jpg', base_image_url: 'base.jpg' }], next: params.favorites_only && params.page < 3 ? '/next' : null }
  } })
  assert.equal(ui.el.querySelector('[data-templates] img').getAttribute('src'), 'clean-1.jpg')
  await ui.click('[data-template-filter="favorites"]')
  assert.equal(ui.el.querySelector('[data-template-filter="favorites"]').getAttribute('aria-pressed'), 'true')
  assert.ok(ui.el.querySelector('[data-template="101"]'))
  assert.equal(ui.el.querySelector('[data-template="1"]'), null)
  await ui.click('[data-more-templates]')
  assert.ok(ui.el.querySelector('[data-more-templates]'))
  await ui.click('[data-more-templates]')
  assert.equal(ui.el.querySelectorAll('[data-template]').length, 3)
  assert.deepEqual(queries.filter(q => q.favorites_only).map(q => q.page), [1, 2, 3])
  assert.equal(ui.el.querySelector('[data-more-templates]'), null)
  await ui.click('[data-template-filter="all"]')
  assert.ok(ui.el.querySelector('[data-template="1"]'))
  assert.equal(queries.at(-1).include_mine, 'true')
  assert.equal(queries.at(-1).favorites_only, undefined)
})

test('late suggestions cannot replace favorites and missing thumbnails use the blank base photo', async t => {
  const data = draftFixture(); data.step = 2
  let release
  const suggestions = new Promise(resolve => { release = resolve })
  const ui = await mount(t, data, {}, { getPublicMockups: params => params.favorites_only ? Promise.resolve({ results: [{ id: 44, base_image_url: 'blank-shirt.jpg', preview_thumbnail_url: 'logo.jpg' }], next: null }) : suggestions })
  await ui.click('[data-template-filter="favorites"]')
  release({ results: [{ id: 99, thumbnail_url: 'old.jpg' }] }); await settle()
  assert.ok(ui.el.querySelector('[data-template="44"]'))
  assert.equal(ui.el.querySelector('[data-template="99"]'), null)
  assert.equal(ui.el.querySelector('[data-templates] img').getAttribute('src'), 'blank-shirt.jpg')
})


test('product step only asks for intended uses and removes obsolete manual formats and styles on save', async t => {
  const data = draftFixture(); data.step = 1; data.product_keywords = ['PNG', 'SVG', 'Watercolor', 'T-shirt']
  const ui = await mount(t, data)
  assert.deepEqual([...ui.el.querySelectorAll('.commerce-keywords legend')].map(n => n.textContent), ['Intended use'])
  assert.equal(ui.el.querySelector('[data-keyword="PNG"]'), null)
  assert.equal(ui.el.querySelector('[data-keyword="Watercolor"]'), null)
  await ui.click('[data-keyword="Digital paper"]')
  await ui.click('[data-keyword="Clipart"]')
  await ui.click('[data-save-exit]')
  assert.deepEqual(copy(ui.saved().product_keywords), ['T-shirt', 'Digital paper', 'Clipart'])
})


test('AI product tags guide mockups without using arbitrary filenames', () => {
  const draft = { product_keywords: [], assets: [{name: 't-shirt-mug-random.png'}], ai_suggestions: {mockup_tags: ['frame', 'poster']} }
  assert.deepEqual(templateQueries(draft), ['frame', 'poster'])
  assert.equal(rankTemplates([{id: 1, tags: ['mug']}, {id: 2, tags: ['frame']}], draft)[0].id, 2)
})

test('entering mockups automatically analyzes changed inputs but skips used quota and unchanged inputs', async t => {
  for (const [allowed, signature, expected] of [[true, 'old', 1], [false, 'old', 0], [true, 'current', 0]]) {
    const data = draftFixture(); data.step = 1; data.ai_input_signature = 'current'; data.ai_suggestions.input_signature = signature
    const calls = []
    const ui = await mount(t, data, {
      status: async () => ({configured: true, ai_configured: true, can_use_listing_ai: allowed}),
      suggest: async (id, options) => { calls.push(options); return {...data, step: 2} },
    })
    await ui.click('[data-next]')
    assert.equal(calls.length, expected)
    if (expected) assert.equal(calls[0].automatic, true)
    assert.match(ui.el.textContent, /Step 2 of 5/)
  }
})

test('multi-valued attributes toggle by click and persist all checked values', async t => {
  const data = draftFixture(); data.details.properties = [{property_id: 12, value_ids: [1], values: ['Red']}]
  const ui = await mount(t, data, {properties: async () => [{property_id: 12, display_name: 'Colors', is_multivalued: true, possible_values: [{value_id: 1, name: 'Red'}, {value_id: 2, name: 'Blue'}]}]})
  assert.equal(ui.el.querySelector('select[multiple]'), null)
  await ui.click('[name="property_12"][value="2"]')
  await ui.click('[data-save-exit]')
  assert.deepEqual(ui.saves.at(-1).details.properties[0].value_ids, [1, 2])
  await ui.click('[name="property_12"][value="1"]')
  await ui.click('[data-save-exit]')
  assert.deepEqual(ui.saves.at(-1).details.properties[0].value_ids, [2])
})

test('entering details defaults maker and creation period', async t => {
  const data = draftFixture(); data.step = 3; data.details.who_made = 'someone_else'; data.details.when_made = '2010_2019'
  const ui = await mount(t, data)
  await ui.click('[data-next]')
  assert.equal(ui.el.querySelector('[name="who_made"]').value, 'i_did')
  assert.equal(ui.el.querySelector('[name="when_made"]').value, '2020_2026')
})

test('Google Drive delivery is saved and explained before submitting', async t => {
  const data = draftFixture(); data.step = 1
  const ui = await mount(t, data, {status: async () => ({configured: true, storage_ready: true, max_images: 20, shop: {name: 'Shop', currency: 'USD'}, drive: {configured: true, account: {email: 'seller@example.com'}, max_files: 25, max_file_size: 524288000}})})
  await ui.click('[name="delivery_method"][value="google_drive"]')
  assert.equal(ui.saved().delivery_method, 'google_drive')
  assert.match(ui.el.textContent, /thank-you PDF/)
  assert.match(ui.el.textContent, /Anyone with a product link/)
  assert.match(ui.el.textContent, /seller@example.com/)
  await ui.click('[data-step="5"]')
  assert.match(ui.el.textContent, /send Etsy a PDF with download links/)
  assert.equal(ui.el.querySelector('[data-submit]').disabled, false)
})

test('Google Drive delivery cannot submit until an account is connected', async t => {
  const data = draftFixture(); data.step = 5; data.delivery_method = 'google_drive'
  const ui = await mount(t, data)
  assert.equal(ui.el.querySelector('[data-submit]').disabled, true)
  assert.match(ui.el.textContent, /Connect Google Drive for file delivery/)
})

test('switching an existing Etsy-file draft to Drive preserves files and persists after reopening', async t => {
  const data = draftFixture(); data.step = 4; data.delivery_method = 'etsy'
  data.assets.push({id: 'zip', kind: 'digital', name: 'original-svg.zip', size: 500, rank: 2}, {id: 'preview', kind: 'reference', name: 'original.png', source: 'zip', size: 200, rank: 1})
  const ui = await mount(t, data)
  ui.set('description', 'My edited description')
  await ui.click('[data-step="1"]')
  await ui.click('[name="delivery_method"][value="google_drive"]')
  assert.deepEqual(ui.saved().assets, data.assets)
  assert.equal(ui.saved().details.description, 'My edited description')
  const reopened = await mount(t, copy(ui.saved()))
  assert.equal(reopened.el.querySelector('[name="delivery_method"][value="google_drive"]').checked, true)
  assert.deepEqual(reopened.saved().assets, data.assets)
  assert.match(reopened.el.textContent, /Google Drive \+ PDF/)
})


test('listing mockups enter local history with source and owner, even if upload fails', async t => {
  const data = draftFixture(); data.step = 2; data.assets[0].content_type = 'image/png'
  const history = []
  const ui = await mount(t, data, { upload: async () => { throw Error('Upload unavailable') } }, {
    getPublicMockups: async () => ({ results: [{ id: 11, tags: ['shirt'] }] }),
    saveHistory: async (...args) => { history.push(args) },
  })
  await ui.click('[data-template="11"]')
  await ui.click('[data-generate]')
  assert.equal(history.length, 1)
  assert.equal(history[0][3].source, 'etsy')
  assert.equal(history[0][3].ownerId, 42)
  assert.equal(history[0][3].listingId, data.id)
  assert.match(history[0][3].fileName, /\.jpg$/)
})

test('unavailable local history does not stop uploading a listing mockup', async t => {
  const data = draftFixture(); data.step = 2; data.assets[0].content_type = 'image/png'
  const ui = await mount(t, data, {}, {
    getPublicMockups: async () => ({ results: [{ id: 11, tags: ['shirt'] }] }),
    saveHistory: async () => { throw Error('Quota exceeded') },
  })
  await ui.click('[data-template="11"]'); await ui.click('[data-generate]')
  assert.equal(ui.saved().assets.filter(a => a.kind === 'image').length, 2)
})
