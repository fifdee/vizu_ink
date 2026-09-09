import { loadImage } from '../utils/images.js'
import { renderMockup } from './mockupRenderer.js'

function asDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

// One queue per generator view; duplicate cards share a preview without retaining old templates.
export function createTemplatePreviewLoader({ render = renderMockup, load = loadImage } = {}) {
  const previews = new WeakMap()
  let queue = Promise.resolve()

  function preview(mockup) {
    if (!previews.has(mockup)) {
      const job = queue.then(async () => {
        const logo = await load('/images/placeholder.webp')
        const result = await render({ ...mockup, upscaled_base_image_url: null }, logo, { force512: true })
        try {
          return await asDataUrl(result.blob)
        } finally {
          URL.revokeObjectURL(result.url)
        }
      })
      previews.set(mockup, job)
      queue = job.catch(() => { previews.delete(mockup) })
    }
    return previews.get(mockup)
  }

  return function attachPreview(card, mockup) {
    const overlay = card.querySelector('.placeholder-overlay')
    let hasSavedPreview = Boolean(mockup.preview_thumbnail_url)
    let pending = false
    let ready = false
    let hovered = false

    overlay.addEventListener('load', () => { overlay.classList.remove('hidden') })
    overlay.addEventListener('error', () => {
      overlay.classList.add('hidden')
      if (hasSavedPreview) {
        hasSavedPreview = false
        if (hovered) showPreview()
      }
    })
    if (hasSavedPreview) overlay.src = mockup.preview_thumbnail_url

    async function showPreview() {
      if (hasSavedPreview || pending || ready || !overlay.isConnected) return
      // Without masks there is no safe product placement to preview.
      if (!mockup.layers?.length || mockup.layers.some(layer => !layer.mask_image_url)) return
      pending = true
      try {
        const url = await preview(mockup)
        if (overlay.isConnected) {
          overlay.src = url
          ready = true
        }
      } catch (error) {
        // Keep the original product photo visible; another hover may retry.
        console.warn(`Could not render template preview #${mockup.id}`, error)
      } finally {
        pending = false
      }
    }

    card.addEventListener('mouseenter', () => { hovered = true; showPreview() })
    card.addEventListener('mouseleave', () => { hovered = false })
  }
}
