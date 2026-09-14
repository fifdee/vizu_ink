import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { JSDOM } from 'jsdom'
import { loadModule } from './modules.js'

async function module(t) {
  const dom = new JSDOM('')
  t.after(() => dom.window.close())
  return loadModule(new URL('../src/components/commerce/productPreviews.js', import.meta.url), {
    File, Blob, Uint8Array, ArrayBuffer, DataView,
    DOMParser: dom.window.DOMParser, XMLSerializer: dom.window.XMLSerializer,
  }, { jszip: { default: JSZip } })
}

test('ZIP remains byte-identical while nested images and nonvisual entries are listed', async t => {
  const { prepareProductFile } = await module(t)
  const zip = new JSZip(); zip.file('folder/art.svg', '<svg/>'); zip.file('readme.txt', 'license'); zip.file('__MACOSX/._art.svg', 'ignored')
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  const file = new File([bytes], 'bundle.zip', { type: 'application/zip' })
  const prepared = await prepareProductFile(file)
  assert.equal(prepared.download, file)
  assert.deepEqual(JSON.parse(JSON.stringify(prepared.entries)), [{ name: 'folder/art.svg', preview: true }, { name: 'readme.txt', preview: false }])
  const previews = []; for await (const preview of prepared.previews()) previews.push(preview)
  assert.equal(previews.length, 1)
  assert.equal(await previews[0].file.text(), '<svg/>')
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes)
})

test('standalone SVG is packaged without modifying original bytes', async t => {
  const { prepareProductFile } = await module(t)
  const original = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'
  const file = new File([original], 'art.svg', { type: 'image/svg+xml' })
  const prepared = await prepareProductFile(file)
  assert.equal(prepared.download.name, 'art.svg.zip')
  const zip = await JSZip.loadAsync(await prepared.download.arrayBuffer())
  assert.equal(await zip.file('art.svg').async('string'), original)
})

test('SVG preview removes executable and external content while keeping internal shapes and styles', async t => {
  const { safeSvg } = await module(t)
  const svg = safeSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" onload="bad()"><style>.red { fill: red; }</style><script>bad()</script><foreignObject/><image href="https://example.com/private"/><rect class="red" width="100" height="50"/><use href="#shape"/></svg>')
  assert.ok(!/onload|script|foreignObject|https:\/\/example/.test(svg))
  assert.match(svg, /width="2048"/)
  assert.match(svg, /height="1024"/)
  assert.match(svg, /fill: red/)
  assert.match(svg, /href="#shape"/)
  assert.throws(() => safeSvg('<!DOCTYPE svg><svg/>'), /unsupported/)
})

test('preview extraction stops oversized inflated files', async t => {
  const { prepareProductFile } = await module(t)
  const zip = new JSZip(); zip.file('bomb.svg', new Uint8Array(21 * 1024 * 1024))
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  const prepared = await prepareProductFile(new File([bytes], 'compressed.zip'))
  await assert.rejects(async () => { for await (const preview of prepared.previews()) void preview }, /maximum 20 MB/)
})

test('Drive keeps the original SVG and accepts large downloads without unbounded preview extraction', async t => {
  const { prepareProductFile } = await module(t)
  const svg = new File(['<svg/>'], 'original.svg', {type: 'image/svg+xml'})
  const prepared = await prepareProductFile(svg, {preserveOriginal: true, maxFileSize: 524288000})
  assert.equal(prepared.download, svg)
  const large = new File([new Uint8Array(21 * 1024 * 1024)], 'large.zip')
  await assert.rejects(prepareProductFile(large), /20 MB/)
  const drive = await prepareProductFile(large, {maxFileSize: 524288000})
  assert.equal(drive.download, large)
  assert.match(drive.previewNotice, /large file/)
  assert.equal(drive.entries.length, 0)
})
