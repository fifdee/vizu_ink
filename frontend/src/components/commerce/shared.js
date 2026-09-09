export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
export const statusLabel = status => ({ editing: 'In progress', analyzing: 'AI suggestions in progress', submitting: 'Sending to Etsy', attention: 'Action needed', uncertain: 'Check Etsy', complete: 'Etsy draft created' }[status] || status)
export const page = () => {
  const el = document.createElement('div')
  el.className = 'commerce-page'
  return el
}
export function message(el, text, error = false) {
  el.textContent = text
  el.className = `commerce-message${error ? ' commerce-message-error' : ''}`
  el.hidden = !text
}
