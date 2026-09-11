// Silent, browser-only H.264 recording. Never relabel WebM as MP4.
export const VIDEO_SECONDS = 7
export function videoMime(Recorder = globalThis.MediaRecorder) {
  return ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4'].find(type => Recorder?.isTypeSupported(type)) || ''
}

// Sample a large gallery evenly, including its cover and last photo.
export function selectVideoImages(images) {
  const count = Math.min(images.length, 5)
  return Array.from({ length: count }, (_, i) => images[count === 1 ? 0 : Math.round(i * (images.length - 1) / (count - 1))])
}

export function slideFrame(seconds, count) {
  seconds = Math.max(0, Math.min(VIDEO_SECONDS, seconds))
  const span = VIDEO_SECONDS / count
  const index = Math.min(count - 1, Math.floor(seconds / span))
  const local = Math.min(1, (seconds - index * span) / span)
  const blend = index < count - 1 ? Math.max(0, (local - 0.72) / 0.28) : 0
  return { index, zoom: 1 + local * 0.045, blend: blend * blend * (3 - 2 * blend) }
}

export async function createListingVideo(blobs, { onProgress = () => {}, isCancelled = () => false } = {}) {
  const mimeType = videoMime()
  if (!mimeType) throw new Error('This browser cannot create MP4 videos. Use a current Safari or Chrome, or turn off listing video below.')
  if (!blobs.length) throw new Error('Add listing photos before creating a video.')
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1080
  const ctx = canvas.getContext('2d', { alpha: false })
  const layer = document.createElement('canvas')
  layer.width = layer.height = 1080
  const paint = layer.getContext('2d', { alpha: false })
  let stream, recorder, frame, timeout, visibility
  const urls = [], images = []
  try {
    for (const blob of selectVideoImages(blobs)) {
      const url = URL.createObjectURL(blob); urls.push(url)
      const image = new Image()
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('A gallery photo could not be loaded.')); image.src = url })
      images.push(image)
    }
    if (!canvas.captureStream) throw new Error('Video recording is unavailable in this browser. Turn off listing video or use a current Safari or Chrome.')
    // Fit the whole product with a margin, so the subtle zoom never crops the artwork.
    const draw = (image, zoom, alpha = 1) => {
      paint.fillStyle = '#f5f3ef'; paint.fillRect(0, 0, 1080, 1080)
      const scale = Math.min(1000 / image.naturalWidth, 1000 / image.naturalHeight) * zoom
      const w = image.naturalWidth * scale, h = image.naturalHeight * scale
      paint.drawImage(image, (1080 - w) / 2, (1080 - h) / 2, w, h)
      ctx.globalAlpha = alpha
      ctx.drawImage(layer, 0, 0)
      ctx.globalAlpha = 1
    }
    draw(images[0], 1)
    stream = canvas.captureStream(30)
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 })
    const chunks = []
    await new Promise((resolve, reject) => {
      let failure
      const stop = error => { failure ||= error; cancelAnimationFrame(frame); if (recorder.state !== 'inactive') recorder.stop(); else if (error) reject(error) }
      visibility = () => { if (document.hidden) stop(new Error('Keep this tab visible while the video is created. Your photos are saved; try again.')) }
      document.addEventListener('visibilitychange', visibility)
      const cleanup = () => { document.removeEventListener('visibilitychange', visibility); clearTimeout(timeout) }
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => { cleanup(); reject(new Error('Video recording failed. Try again or turn off listing video.')) }
      recorder.onstop = () => { cleanup(); failure ? reject(failure) : resolve() }
      recorder.start()
      const start = performance.now()
      const tick = now => {
        if (isCancelled() || document.hidden) { stop(new Error('Video creation interrupted. Please try again.')); return }
        const seconds = (now - start) / 1000
        if (seconds >= VIDEO_SECONDS) { stop(seconds > 7.8 ? new Error('Recording was interrupted. Keep this tab visible and try again.') : null); return }
        try {
          const state = slideFrame(seconds, images.length)
          draw(images[state.index], state.zoom)
          if (state.blend) draw(images[state.index + 1], 1, state.blend)
          onProgress(Math.min(99, Math.round(seconds / VIDEO_SECONDS * 100)))
          frame = requestAnimationFrame(tick)
        } catch (error) { stop(error) }
      }
      frame = requestAnimationFrame(tick)
      timeout = setTimeout(() => { cleanup(); reject(new Error('Video recording took too long. Please try again.')) }, 8500)
    })
    const blob = new Blob(chunks, { type: 'video/mp4' })
    if (!blob.size || blob.size > 20 * 1024 * 1024) throw new Error('The video could not be saved within the upload limit. Try again.')
    onProgress(100)
    return new File([blob], 'listing-preview.mp4', { type: 'video/mp4' })
  } finally {
    cancelAnimationFrame(frame); clearTimeout(timeout)
    if (visibility) document.removeEventListener('visibilitychange', visibility)
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    stream?.getTracks().forEach(track => track.stop())
    urls.forEach(url => URL.revokeObjectURL(url))
    canvas.width = canvas.height = layer.width = layer.height = 0
  }
}
