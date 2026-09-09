import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { loadModule } from './modules.js'

const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)) }
const fixture = id => ({ id, thumbnail_url: `/thumb-${id}.webp`, base_image_url: `/base-${id}.webp`, status: 'pending', is_public: true,
  creator_username: 'owner', layers: [{ mask_image_url: '/mask.png', config_json: { mask: { points: [[0, 0], [1, 0], [1, 1], [0, 1]] } } }] })

async function mount(t, getAllMockups) {
  const dom = new JSDOM('<body></body>', { url: 'https://vizu.ink/#mockup-templates' })
  t.after(() => dom.window.close())
  const attached = []
  const { MyTemplates } = await loadModule(new URL('../src/components/admin/MyTemplates.js', import.meta.url), {
    document: dom.window.document, window: dom.window,
  }, {
    '../../services/mockupApi.js': { getAllMockups, deleteMockup() {}, createTemplate() {}, approveMockup() {}, rejectMockup() {} },
    '../../services/auth.js': { isAdmin: () => true },
    '../../utils/toast.js': { showToast() {} },
    '../../utils/confirm.js': { showConfirm() {} },
    '../../services/templatePreview.js': { createTemplatePreviewLoader: () => (card, mockup) => attached.push({ card, mockup }) },
  })
  const el = MyTemplates()
  dom.window.document.body.append(el)
  await settle()
  const button = el.lastElementChild.querySelector('button')
  return { dom, el, button, attached, cards: () => el.querySelectorAll('img[alt^="Mockup "]:not(.placeholder-overlay)') }
}

test('load more follows every next URL and stays visible until the last page', async t => {
  const calls = []
  const ui = await mount(t, async params => {
    calls.push(params.url || null)
    const page = calls.length
    return { results: [fixture(page)], next: page < 4 ? `https://api.vizu.ink/api/admin/mockups/?page=${page + 1}` : null }
  })
  for (let page = 1; page < 4; page++) {
    assert.equal(ui.cards().length, page)
    assert.equal(ui.button.parentElement.classList.contains('hidden'), false)
    ui.button.click(); await settle()
    assert.equal(ui.button.isConnected, true)
    assert.equal(ui.button.disabled, false)
  }
  assert.equal(ui.cards().length, 4)
  assert.equal(ui.button.parentElement.classList.contains('hidden'), true)
  assert.deepEqual(calls, [null, ...[2, 3, 4].map(page => `https://api.vizu.ink/api/admin/mockups/?page=${page}`)])
})

test('a failed next page preserves cards and retries the same page without duplicate errors', async t => {
  let calls = 0
  const requested = []
  const ui = await mount(t, async params => {
    requested.push(params.url || null)
    calls++
    if (calls === 2 || calls === 3) throw new Error('Temporary failure')
    return { results: [fixture(calls)], next: calls === 1 ? '/api/admin/mockups/?page=2' : null }
  })
  for (let i = 0; i < 2; i++) {
    ui.button.click(); await settle()
    assert.equal(ui.cards().length, 1)
    assert.equal(ui.el.querySelectorAll('[role="alert"]').length, 1)
    assert.equal(ui.button.disabled, false)
    assert.equal(ui.button.parentElement.classList.contains('hidden'), false)
  }
  ui.button.click(); await settle()
  assert.equal(ui.cards().length, 2)
  assert.equal(ui.el.querySelector('[role="alert"]'), null)
  assert.deepEqual(requested.slice(1), Array(3).fill('/api/admin/mockups/?page=2'))
})

test('a loading page cannot be requested twice', async t => {
  let calls = 0, complete
  const ui = await mount(t, async () => {
    if (++calls === 1) return { results: [fixture(1)], next: '/api/admin/mockups/?page=2' }
    return new Promise(resolve => { complete = resolve })
  })
  ui.button.onclick(); ui.button.onclick()
  assert.equal(calls, 2)
  assert.equal(ui.button.disabled, true)
  complete({ results: [fixture(2)], next: null }); await settle()
  assert.equal(ui.cards().length, 2)
})

test('cards use API thumbnails, fall back to the base photo, and attach the shared masked preview', async t => {
  const mockup = fixture(1)
  const ui = await mount(t, async () => ({ results: [mockup], next: null }))
  const img = ui.cards()[0]
  assert.equal(img.getAttribute('src'), mockup.thumbnail_url)
  img.dispatchEvent(new ui.dom.window.Event('error'))
  assert.equal(img.getAttribute('src'), mockup.base_image_url)
  assert.equal(ui.attached.length, 1)
  assert.equal(ui.attached[0].mockup, mockup)
  assert.ok(ui.attached[0].card.querySelector('.placeholder-overlay.hidden'))
  assert.equal(ui.attached[0].card.querySelector('.placeholder-overlay').getAttribute('src'), null)
})
