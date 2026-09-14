import { commerceApi, commerceError } from '../../services/commerceApi.js'
import { escapeHtml as e, page, message } from './shared.js'
import './commerce.css'

const results = {
  connected: 'Your Etsy shop is connected. You can now prepare and send digital listings.',
  cancelled: 'Connection cancelled. Your Vizu listings are still saved.',
  expired: 'The connection link expired or was opened in another browser. Please connect again.',
  'no-shop': 'This Etsy account does not have an available seller shop. Open your shop in Etsy first.',
  'already-linked': 'This Etsy shop is already connected to another Vizu account.',
  busy: 'Finish the current listing submission before switching shops.',
  failed: 'Etsy could not complete the connection. Check the app access and try again.',
}

export function Shops() {
  const el = page()
  el.innerHTML = `<header class="commerce-heading"><div><p class="commerce-eyebrow">SALES CHANNELS</p><h1>Connections</h1><p>Prepare your digital products in Vizu. Connect Etsy for sales and Google Drive for file delivery.</p></div><a href="#listings">Back to listings →</a></header><div data-message role="status" hidden></div><section class="commerce-panel" data-shop>Loading your connection…</section><section class="commerce-panel" data-drive>Loading Google Drive…</section><p class="commerce-small commerce-muted">The term 'Etsy' is a trademark of Etsy, Inc. This application uses the Etsy API but is not endorsed or certified by Etsy, Inc.</p>`
  const result = new URLSearchParams(window.location.hash.split('?')[1]).get('etsy')
  if (results[result]) message(el.querySelector('[data-message]'), results[result], result !== 'connected')
  const driveResult = new URLSearchParams(window.location.hash.split('?')[1]).get('drive')
  if (driveResult) message(el.querySelector('[data-message]'), ({ connected: 'Google Drive is connected. You can now deliver product files through Drive.', cancelled: 'Google Drive connection cancelled.', expired: 'The connection link expired. Please connect Google Drive again.', busy: 'Wait for the current delivery to finish before changing accounts.' })[driveResult] || 'Google Drive could not complete the connection. Check app access and try again.', driveResult !== 'connected')
  const load = async () => {
    try {
      const state = await commerceApi.status()
      const drive = state.drive || {}
      el.querySelector('[data-drive]').innerHTML = `<div class="commerce-heading"><div><span class="commerce-badge">${drive.account ? 'Connected' : 'Not connected'}</span><h2>Google Drive</h2><p>${e(drive.account?.email || 'Deliver larger digital products through your own Google Drive.')}</p></div><button class="btn-primary" data-drive-connect ${!drive.configured ? 'disabled' : ''}>${drive.account ? 'Reconnect Google Drive' : 'Connect Google Drive'}</button></div>
        <p>Vizu creates a product folder in your Drive and a thank-you PDF with download links for Etsy. Vizu only accesses files it creates through this integration.</p>
        <p class="commerce-small commerce-muted">Product folders are available to anyone with their link. Links have no scheduled expiry; keep the files and sharing permissions to preserve buyer access. Disconnecting Vizu does not remove previously delivered files.</p>
        ${!drive.configured ? '<p class="commerce-message">Google Drive connection is awaiting setup by the Vizu administrator.</p>' : ''}
        ${drive.account ? '<button class="commerce-text-button" data-drive-disconnect>Disconnect Google Drive</button>' : ''}`
      el.querySelector('[data-drive-connect]').onclick = async event => {
        event.currentTarget.disabled = true
        try { const result = await commerceApi.driveConnect(); window.location.assign(result.url) }
        catch (error) { message(el.querySelector('[data-message]'), commerceError(error), true); el.querySelector('[data-drive-connect]').disabled = false }
      }
      const driveDisconnect = el.querySelector('[data-drive-disconnect]')
      if (driveDisconnect) driveDisconnect.onclick = async () => {
        if (!window.confirm('Disconnect Google Drive from Vizu? Delivered files and buyer links will remain in Google Drive.')) return
        try { await commerceApi.driveDisconnect(); await load() }
        catch (error) { message(el.querySelector('[data-message]'), commerceError(error), true) }
      }
      el.querySelector('[data-shop]').innerHTML = `<div class="commerce-heading"><div><span class="commerce-badge">${state.shop ? 'Connected' : 'Not connected'}</span><h2>${e(state.shop?.name || 'Etsy')}</h2><p>${state.shop ? `Shop currency: ${e(state.shop.currency)}` : 'Connect your seller account to create digital download drafts.'}</p></div><button class="${state.shop ? 'btn-secondary' : 'btn-primary'}" data-connect ${!state.configured ? 'disabled' : ''}>${state.shop ? 'Reconnect Etsy' : 'Connect Etsy shop'}</button></div>
        ${!state.configured ? '<div class="commerce-message">Etsy connection is being set up. You can already save product files and prepare your listing in Vizu.</div>' : ''}
        <div class="commerce-connection-info"><div><h3>You approve access in Etsy</h3><p>Vizu can read your shop and create or update listings. Your Etsy password stays with Etsy.</p></div><div><h3>You review before sending</h3><p>Listings are created as drafts. You decide when to publish them in Etsy.</p></div></div>
        ${state.shop ? '<div class="commerce-divider"><button class="commerce-text-button" data-disconnect>Disconnect from Vizu</button><p class="commerce-muted">This removes the saved connection from Vizu. You can also revoke app access in your Etsy account settings.</p></div>' : ''}`
      el.querySelector('[data-connect]').onclick = async event => {
        const button = event.currentTarget
        button.disabled = true
        try { const data = await commerceApi.connect(); window.location.assign(data.url) }
        catch (error) { message(el.querySelector('[data-message]'), commerceError(error), true); button.disabled = false }
      }
      const disconnect = el.querySelector('[data-disconnect]')
      if (disconnect) disconnect.onclick = async () => {
        if (!window.confirm('Disconnect your Etsy shop from Vizu? Existing Etsy listings will remain in your shop.')) return
        try { await commerceApi.disconnect(); message(el.querySelector('[data-message]'), 'Your shop has been disconnected.'); await load() }
        catch (error) { message(el.querySelector('[data-message]'), commerceError(error), true) }
      }
    } catch (error) { el.querySelector('[data-shop]').textContent = 'Connection unavailable.'; message(el.querySelector('[data-message]'), commerceError(error), true) }
  }
  load()
  return el
}
