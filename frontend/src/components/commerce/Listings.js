import { commerceApi, commerceError } from '../../services/commerceApi.js'
import { escapeHtml as e, page, statusLabel, message } from './shared.js'
import './commerce.css'

export function Listings() {
  const el = page()
  el.innerHTML = `<header class="commerce-heading"><div><p class="commerce-eyebrow">ETSY · DIGITAL DOWNLOADS</p><h1>Your listings</h1><p>Turn your designs into ready-to-review Etsy listings.</p></div><button class="btn-primary" data-create>New listing <span aria-hidden="true">＋</span></button></header>
    <div data-message role="status" hidden></div><div class="commerce-shop-bar"><span>One workspace for files, mockups and listing details.</span><a href="#shops">Manage Etsy connection →</a></div>
    <div data-list aria-live="polite"><p class="commerce-muted">Loading your listings…</p></div>`
  el.querySelector('[data-create]').onclick = async event => {
    event.currentTarget.disabled = true
    try { const draft = await commerceApi.create(); window.location.hash = `#listings/${draft.id}` }
    catch (error) { message(el.querySelector('[data-message]'), commerceError(error), true); el.querySelector('[data-create]').disabled = false }
  }
  commerceApi.status().then(state => {
    el.querySelector('.commerce-shop-bar').innerHTML = state.shop
      ? `<span>Connected to <strong>${e(state.shop.name)}</strong> · New listings are sent as drafts.</span><a href="#shops">Manage connection →</a>`
      : '<span>Start with your files. Connect your Etsy shop when you are ready to send a draft.</span><a href="#shops">Connect Etsy shop →</a>'
  }).catch(() => { el.querySelector('.commerce-shop-bar').innerHTML = '<span>Connection status is unavailable.</span><a href="#shops">Check Etsy connection →</a>' })
  const load = () => commerceApi.list().then(data => {
    const drafts = data.results || data
    el.querySelector('[data-list]').innerHTML = drafts.length ? `<div class="commerce-list">${drafts.map(d => `<div class="commerce-list-row"><a href="#listings/${e(d.id)}"><span class="commerce-badge">${e(statusLabel(d.status))}</span><h2>${e(d.title || 'Untitled digital product')}</h2><p>${d.asset_count} files and images · Updated ${e(new Date(d.updated_at).toLocaleDateString())}</p></a>${['editing', 'attention', 'complete'].includes(d.status) ? `<button class="commerce-text-button commerce-small" data-remove="${e(d.id)}" aria-label="Remove ${e(d.title || 'untitled product')} from Vizu">Remove</button>` : '<span aria-hidden="true">→</span>'}</div>`).join('')}</div>` : `<section class="commerce-empty"><div class="commerce-empty-icon" aria-hidden="true">↗</div><h2>Your next product starts here</h2><p>Upload the files you sell, create mockups and let AI help write the listing. Review everything before creating a draft in Etsy.</p><ol class="commerce-flow"><li>01 <strong>Product files</strong></li><li>02 <strong>Mockups</strong></li><li>03 <strong>Listing details</strong></li><li>04 <strong>Review</strong></li></ol></section>`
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
