import { commerceApi, commerceError } from '../../services/commerceApi.js'
import { escapeHtml as e, page, statusLabel, message } from './shared.js'
import './commerce.css'

export function Listings() {
  const el = page()
  let disposed = false, renderNumber = 0, observer
  const imageUrls = new Set()
  const clearThumbnails = () => {
    renderNumber++
    observer?.disconnect()
    imageUrls.forEach(url => URL.revokeObjectURL(url))
    imageUrls.clear()
  }
  el.dispose = () => { disposed = true; clearThumbnails() }
  const loadThumbnails = () => {
    const render = renderNumber
    const loadImage = async target => {
      try {
        const blob = await commerceApi.asset(target.dataset.draft, target.dataset.thumbnail)
        if (disposed || render !== renderNumber) return
        const url = URL.createObjectURL(blob)
        imageUrls.add(url)
        const image = document.createElement('img')
        image.alt = ''
        image.decoding = 'async'
        image.onload = () => { if (!disposed && render === renderNumber) target.replaceChildren(image) }
        image.onerror = () => { URL.revokeObjectURL(url); imageUrls.delete(url) }
        image.src = url
      } catch { /* Keep the placeholder if the photo is unavailable. */ }
    }
    const targets = el.querySelectorAll('[data-thumbnail]')
    if (window.IntersectionObserver) {
      observer = new window.IntersectionObserver(entries => {
        if (disposed || render !== renderNumber) return
        entries.filter(entry => entry.isIntersecting).forEach(({ target }) => {
          observer.unobserve(target)
          loadImage(target)
        })
      }, { root: el, rootMargin: '200px' })
      targets.forEach(target => observer.observe(target))
    } else targets.forEach(loadImage)
  }
  el.innerHTML = `<header class="commerce-heading"><div><p class="commerce-eyebrow">ETSY · DIGITAL DOWNLOADS</p><h1>Your listings</h1><p>Turn your designs into ready-to-review Etsy listings.</p></div><button class="btn-primary" data-create>New listing <span aria-hidden="true">＋</span></button></header>
    <div data-message role="status" hidden></div><div class="commerce-shop-bar"><span>One workspace for files, mockups and listing details.</span><a href="#shops">Manage Connections →</a></div>
    <div data-list aria-live="polite"><p class="commerce-muted">Loading your listings…</p></div>`
  el.querySelector('[data-create]').onclick = async event => {
    event.currentTarget.disabled = true
    try { const draft = await commerceApi.create(); window.location.hash = `#listings/${draft.id}` }
    catch (error) { message(el.querySelector('[data-message]'), commerceError(error), true); el.querySelector('[data-create]').disabled = false }
  }
  commerceApi.status().then(state => {
    if (disposed) return
    el.querySelector('.commerce-shop-bar').innerHTML = state.shop
      ? `<span>Connected to <strong>${e(state.shop.name)}</strong> · New listings are sent as drafts.</span><a href="#shops">Manage connection →</a>`
      : '<span>Start with your files. Connect your Etsy shop when you are ready to send a draft.</span><a href="#shops">Connect Etsy shop →</a>'
  }).catch(() => { el.querySelector('.commerce-shop-bar').innerHTML = '<span>Connection status is unavailable.</span><a href="#shops">Check Connections →</a>' })
  const load = () => commerceApi.list().then(data => {
    if (disposed) return
    clearThumbnails()
    const drafts = data.results || data
    el.querySelector('[data-list]').innerHTML = drafts.length ? `<div class="commerce-list">${drafts.map(d => `<div class="commerce-list-row"><a class="commerce-list-link" href="#listings/${e(d.id)}"><span class="commerce-list-thumbnail" aria-hidden="true" ${d.thumbnail_asset_id ? `data-thumbnail="${e(d.thumbnail_asset_id)}" data-draft="${e(d.id)}"` : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/></svg></span><div class="commerce-list-copy"><span class="commerce-badge">${e(statusLabel(d.status))}</span><h2>${e(d.title || 'Untitled digital product')}</h2><p>${d.asset_count} files and images · Updated ${e(new Date(d.updated_at).toLocaleDateString())}</p></div></a>${['editing', 'attention', 'complete'].includes(d.status) ? `<button class="commerce-text-button commerce-small" data-remove="${e(d.id)}" aria-label="Remove ${e(d.title || 'untitled product')} from Vizu">Remove</button>` : '<span aria-hidden="true">→</span>'}</div>`).join('')}</div>` : `<section class="commerce-empty"><div class="commerce-empty-icon" aria-hidden="true">↗</div><h2>Your next product starts here</h2><p>Upload the files you sell, create mockups and let AI help write the listing. Review everything before creating a draft in Etsy.</p><ol class="commerce-flow"><li>01 <strong>Product files</strong></li><li>02 <strong>Mockups</strong></li><li>03 <strong>Listing details</strong></li><li>04 <strong>Review</strong></li></ol></section>`
    loadThumbnails()
    el.querySelectorAll('[data-remove]').forEach(button => { button.onclick = async () => {
      if (!window.confirm('Remove this listing and its saved files from Vizu? Any draft already created in Etsy will remain there.')) return
      button.disabled = true
      try { await commerceApi.remove(button.dataset.remove); await load() }
      catch (error) { message(el.querySelector('[data-message]'), commerceError(error), true); button.disabled = false }
    } })
  }).catch(error => { el.querySelector('[data-list]').textContent = ''; message(el.querySelector('[data-message]'), commerceError(error), true) })
  load()
  return el
}
