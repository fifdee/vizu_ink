import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { loadModule } from './modules.js'

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)) }

async function setup(t, fail = false) {
  const dom = new JSDOM('<body></body>', { url: 'https://vizu.ink' })
  t.after(() => dom.window.close())
  const renders = [], revoked = [], warnings = []
  const { createTemplatePreviewLoader } = await loadModule(new URL('../src/services/templatePreview.js', import.meta.url), {
    FileReader: dom.window.FileReader,
    URL: { revokeObjectURL: url => revoked.push(url) },
    console: { warn: (...args) => warnings.push(args) },
  }, { '../utils/images.js': { loadImage: async () => ({}) }, './mockupRenderer.js': { renderMockup: async () => ({}) } })
  const logo = { width: 100, height: 100 }
  const attach = createTemplatePreviewLoader({
    load: async () => logo,
    render: async (...args) => {
      renders.push(args)
      if (fail) throw new Error('Image unavailable')
      return { blob: new dom.window.Blob(['composite'], { type: 'image/webp' }), url: 'blob:temporary' }
    },
  })
  const card = mockup => {
    const el = dom.window.document.createElement('div')
    el.innerHTML = '<img class="placeholder-overlay hidden">'
    dom.window.document.body.append(el)
    attach(el, mockup)
    return { el, image: el.firstChild, hover: () => el.dispatchEvent(new dom.window.Event('mouseenter')) }
  }
  return { dom, card, renders, revoked, warnings, logo }
}

const template = () => ({ id: 12, base_image_url: '/base.webp', upscaled_base_image_url: '/large.webp',
  layers: [{ mask_image_url: '/mask.png', config_json: { mask: { points: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]] } } }] })

test('missing previews render the logo through product masks on hover and share the result across cards', async t => {
  const ui = await setup(t), mockup = template()
  const a = ui.card(mockup), b = ui.card(mockup)
  assert.equal(a.image.getAttribute('src'), null)
  assert.equal(ui.renders.length, 0)
  a.hover(); b.hover(); await settle()
  assert.equal(ui.renders.length, 1)
  assert.equal(ui.renders[0][1], ui.logo)
  assert.equal(ui.renders[0][0].layers, mockup.layers)
  assert.equal(ui.renders[0][0].upscaled_base_image_url, null)
  assert.equal(ui.renders[0][2].force512, true)
  assert.match(a.image.src, /^data:image\/webp;base64,/)
  assert.equal(a.image.src, b.image.src)
  a.image.dispatchEvent(new ui.dom.window.Event('load'))
  assert.equal(a.image.classList.contains('hidden'), false)
  assert.deepEqual(ui.revoked, ['blob:temporary'])
  assert.equal(mockup.upscaled_base_image_url, '/large.webp')
})

test('saved previews are reused and a broken saved image falls back to the compositor', async t => {
  const ui = await setup(t)
  const item = ui.card({ ...template(), preview_thumbnail_url: '/saved.webp' })
  item.hover(); await settle()
  assert.match(item.image.src, /\/saved.webp$/)
  assert.equal(ui.renders.length, 0)
  item.image.dispatchEvent(new ui.dom.window.Event('error')); await settle()
  assert.equal(ui.renders.length, 1)
  assert.match(item.image.src, /^data:image\/webp/)
})

test('failed renders keep the product photo visible and can be retried', async t => {
  const ui = await setup(t, true), item = ui.card(template())
  item.hover(); await settle()
  assert.equal(item.image.getAttribute('src'), null)
  assert.equal(item.image.classList.contains('hidden'), true)
  item.hover(); await settle()
  assert.equal(ui.renders.length, 2)
})

test('cards without masks and removed preview overlays do not trigger rendering', async t => {
  const ui = await setup(t)
  ui.card({ ...template(), layers: [] }).hover()
  const item = ui.card(template())
  item.image.remove(); item.hover(); await settle()
  assert.equal(ui.renders.length, 0)
})
