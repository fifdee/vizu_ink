import JSZip from 'jszip'

const MAX_FILE = 20 * 1024 * 1024
const MAX_EXPANDED = 100 * 1024 * 1024
const MAX_ENTRIES = 100
const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml' }
const extension = name => name.split('.').at(-1).toLowerCase()

// Check entry count before asking JSZip to allocate its directory objects.
function checkZipDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) !== 0x06054b50 || i + 22 + view.getUint16(i + 20, true) !== bytes.length) continue
    const count = view.getUint16(i + 10, true)
    if (view.getUint16(i + 4, true) || count === 65535 || count > 500 || (i >= 20 && view.getUint32(i - 20, true) === 0x07064b50)) throw new Error('This ZIP is too large for previews. Use a smaller archive (up to 100 files).')
    return
  }
  throw new Error('This ZIP could not be read. Check that it is a complete, unencrypted ZIP archive.')
}

function boundedRead(entry, budget) {
  return new Promise((resolve, reject) => {
    let size = 0, failed = false
    const chunks = [], stream = entry.internalStream('uint8array')
    stream.on('data', chunk => {
      if (failed) return
      size += chunk.length; budget.bytes += chunk.length
      if (size > MAX_FILE || budget.bytes > MAX_EXPANDED) {
        failed = true; stream.pause(); chunks.length = 0
        reject(new Error('Preview extraction stopped: maximum 20 MB per image and 100 MB expanded per archive.'))
        return
      }
      chunks.push(chunk)
    }).on('error', reject).on('end', () => {
      if (failed) return
      const result = new Uint8Array(size); let offset = 0
      for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length }
      resolve(result)
    }).resume()
  })
}

export function safeSvg(text) {
  if (text.length > 4 * 1024 * 1024 || /<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('SVG preview is too large or uses unsupported document declarations.')
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (root.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('This SVG could not be read.')
  if (!root.namespaceURI) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  // The copy rendered for previews is isolated. Original SVG bytes are never changed.
  const forbidden = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'animate', 'animatetransform', 'animatemotion', 'set'])
  for (const node of [...doc.querySelectorAll('*')]) {
    if (forbidden.has(node.localName.toLowerCase()) || (node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/2000/svg')) { node.remove(); continue }
    if (node.localName === 'style' && (/@|\\/.test(node.textContent) || [...node.textContent.matchAll(/url\s*\((.*?)\)/gi)].some(match => !/^\s*['"]?#[\w:.-]+['"]?\s*$/.test(match[1])))) { node.remove(); continue }
    for (const attr of [...node.attributes]) {
      const name = attr.localName.toLowerCase(), value = attr.value.trim()
      if (name.startsWith('on') || name === 'base' || (name === 'href' && !value.startsWith('#') && !/^data:image\/(png|jpeg);base64,/i.test(value)) || /@import|expression\s*\(/i.test(value) || (/\\/.test(value) || [...value.matchAll(/url\s*\((.*?)\)/gi)].some(match => !/^\s*['"]?#[\w:.-]+['"]?\s*$/.test(match[1])))) node.removeAttributeNode(attr)
    }
  }
  const box = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
  const length = value => /^\d+(\.\d+)?(px)?$/.test(value || '') ? parseFloat(value) : 0
  const w = box.length === 4 && box[2] > 0 ? box[2] : length(root.getAttribute('width')) || 1024
  const h = box.length === 4 && box[3] > 0 ? box[3] : length(root.getAttribute('height')) || 1024
  if (!Number.isFinite(w + h) || w / h > 100 || h / w > 100) throw new Error('SVG dimensions are not supported.')
  const scale = 2048 / Math.max(w, h)
  const width = Math.max(50, Math.round(w * scale)), height = Math.max(50, Math.round(h * scale))
  if (!root.hasAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${w} ${h}`)
  root.setAttribute('width', width); root.setAttribute('height', height)
  return new XMLSerializer().serializeToString(root)
}

export async function rasterPreview(file) {
  const svg = extension(file.name) === 'svg'
  const blob = svg ? new Blob([safeSvg(await file.text())], { type: 'image/svg+xml' }) : file
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Image preview timed out.')), 15000)
      image.onload = () => { clearTimeout(timer); resolve() }
      image.onerror = () => { clearTimeout(timer); reject(new Error('Image could not be converted to a preview.')) }
      image.src = url
    })
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40_000_000) throw new Error('Image exceeds the 40 megapixel preview limit.')
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(50, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(50, Math.round(image.naturalHeight * scale))
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale
    canvas.getContext('2d').drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw new Error('PNG preview could not be created.')
    return png
  } finally { URL.revokeObjectURL(url) }
}

export async function prepareProductFile(file, { maxFileSize = MAX_FILE, preserveOriginal = false } = {}) {
  if (file.size > maxFileSize) throw new Error(`Each buyer download must be no larger than ${Math.round(maxFileSize / 1024 / 1024)} MB.`)
  const ext = extension(file.name)
  if (preserveOriginal && ext === 'svg') return { download: file, entries: [], async *previews() { yield { name: file.name, file } } }
  if (file.size > MAX_FILE) return { download: file, entries: [], previewNotice: 'This large file was kept unchanged. Add a smaller design image for AI and mockup previews.', async *previews() {} }
  if (ext === 'svg') {
    const original = new Uint8Array(await file.arrayBuffer())
    const zip = new JSZip(); zip.file(file.name, original)
    const zipped = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
    return { download: new File([zipped], `${file.name}.zip`, { type: 'application/zip' }),
      entries: [{ name: file.name, preview: true }], async *previews() { yield { name: file.name, file } } }
  }
  if (['bmp', 'gif'].includes(ext)) return { download: file, entries: [{ name: file.name, preview: true }], async *previews() { yield { name: file.name, file } } }
  if (ext !== 'zip') return { download: file, entries: [], async *previews() {} }
  const bytes = new Uint8Array(await file.arrayBuffer()); checkZipDirectory(bytes)
  const zip = await JSZip.loadAsync(bytes)
  const entries = Object.values(zip.files).filter(e => !e.dir && !e.name.startsWith('__MACOSX/') && !e.name.split('/').at(-1).startsWith('.'))
  if (entries.length > MAX_ENTRIES) throw new Error('ZIP previews support up to 100 files per archive.')
  const inventory = entries.map(e => ({ name: e.name, preview: Boolean(types[extension(e.name)]) }))
  return { download: file, entries: inventory, async *previews() {
    const budget = { bytes: 0 }
    for (const entry of entries) {
      const type = types[extension(entry.name)]
      if (!type) continue
      const bytes = await boundedRead(entry, budget)
      yield { name: entry.name, file: new File([bytes], entry.name.split('/').at(-1), { type }) }
    }
  } }
}
