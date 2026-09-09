import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { loadModule } from './modules.js'

const copy = value => JSON.parse(JSON.stringify(value))
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)) }
const draftFixture = () => ({
  id: '12345678-1234-1234-1234-123456789012', step: 3, revision: 1, status: 'editing', title: 'Seller title',
  product_notes: '', language: 'en', currency: 'USD', rights_confirmed: false,
  details: { title: 'Seller title', description: 'Digital product. No physical item.', price: '4.50', quantity: 999,
    taxonomy_id: 7, tags: ['printable'], materials: [], who_made: 'i_did', when_made: '2020_2026',
    is_supply: false, should_auto_renew: false, properties: [], image_alt_texts: {} },
  assets: [{ id: 'file', kind: 'digital', name: 'download.png', size: 1000, rank: 1 }, { id: 'photo', kind: 'image', name: 'photo.jpg', size: 1000, rank: 1 }],
  ai_suggestions: { details: { title: 'Suggested botanical art', description: 'AI description of the digital design.', tags: ['botanical art'], taxonomy_id: 7, properties: [] }, warnings: [], category: 'Art > Prints' },
})

async function mount(t, data = draftFixture(), overrides = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: `http://localhost/#listings/${data.id}` })
  dom.window.HTMLElement.prototype.scrollIntoView = () => {}
  let saved = copy(data)
  const saves = [], submissions = []
  const api = {
    get: async () => copy(saved),
    status: async () => ({ configured: true, ai_configured: true, storage_ready: true, max_images: 10, shop: { name: 'MyShop', shop_id: 100, currency: 'USD' } }),
    taxonomy: async () => [{ id: 7, name: 'Art > Prints' }, { id: 8, name: 'Craft Supplies > Digital' }],
    properties: async () => [],
    asset: async () => new Blob(['image']),
    save: async (id, payload) => {
      saves.push(copy(payload))
      saved = { ...saved, ...payload, details: { ...saved.details, ...(payload.details || {}) }, revision: saved.revision + 1 }
      saved.title = saved.details.title
      return copy(saved)
    },
    submit: async (id, revision) => { submissions.push({ id, revision }); saved.status = 'submitting'; return copy(saved) },
    suggest: async () => { saved.status = 'analyzing'; return copy(saved) },
    ...overrides,
  }
  const { ListingWizard } = await loadModule(new URL('../src/components/commerce/ListingWizard.js', import.meta.url), {
    window: dom.window, document: dom.window.document, File: dom.window.File, URL: { createObjectURL: () => 'blob:test-image', revokeObjectURL: () => {} },
    setTimeout, clearTimeout,
  }, {
    '../../services/commerceApi.js': { commerceApi: api, commerceError: error => error.response?.data?.detail || error.message },
    '../../services/mockupApi.js': { getPublicMockups: async () => ({ results: [] }), getPublicMockupDetail: async () => ({}) },
    '../../services/mockupRenderer.js': { renderMockup: async () => ({}) },
    '../../services/auth.js': { getUser: () => ({ profile: { role: 'pro' } }) },
    '../../utils/images.js': { loadImage: async () => ({}) },
    './commerce.css': {},
  })
  const el = ListingWizard(data.id)
  dom.window.document.body.appendChild(el)
  t.after(() => { el.dispose(); dom.window.close() })
  await settle()
  const set = (name, value) => {
    const input = el.querySelector(`[name="${name}"]`)
    input.value = value
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    return input
  }
  const click = async selector => { el.querySelector(selector).click(); await settle() }
  return { el, dom, saves, submissions, set, click, saved: () => saved }
}

test('AI suggestions remain optional, can be edited and are persisted before leaving', async t => {
  const ui = await mount(t)
  assert.equal(ui.el.querySelector('[name="title"]').value, 'Seller title')
  await ui.click('[data-apply]')
  assert.equal(ui.el.querySelector('[name="title"]').value, 'Suggested botanical art')
  ui.set('title', 'My edited botanical title')
  await ui.click('[data-save-exit]')
  assert.equal(ui.saves.at(-1).details.title, 'My edited botanical title')
  assert.equal(ui.saves.at(-1).details.description, 'AI description of the digital design.')
  assert.equal(ui.dom.window.location.hash, '#listings')
})

test('category changes are persisted and previous attributes are cleared', async t => {
  const data = draftFixture()
  data.details.properties = [{ property_id: 1, value_ids: [2], values: ['Green'] }]
  const ui = await mount(t, data)
  const input = ui.set('category', 'Craft Supplies > Digital')
  input.dispatchEvent(new ui.dom.window.Event('change', { bubbles: true }))
  await settle()
  await ui.click('[data-save-exit]')
  assert.equal(ui.saves.at(-1).details.taxonomy_id, 8)
  assert.deepEqual(ui.saves.at(-1).details.properties, [])
})

test('review requires explicit confirmation and queues exactly one draft submission', async t => {
  const data = draftFixture(); data.step = 4
  const ui = await mount(t, data)
  await ui.click('[data-submit]')
  assert.equal(ui.submissions.length, 0)
  assert.match(ui.el.querySelector('[data-message]').textContent, /Confirm/)
  ui.el.querySelector('[name="rights_confirmed"]').checked = true
  await ui.click('[data-submit]')
  assert.equal(ui.submissions.length, 1)
  assert.equal(ui.saves.at(-1).rights_confirmed, true)
  assert.equal(ui.submissions[0].revision, 2)
  assert.match(ui.el.textContent, /Sending your digital product/)
  assert.equal(ui.el.querySelector('[data-submit]'), null)
})

test('a revision conflict keeps unsaved input visible and does not navigate away', async t => {
  const ui = await mount(t, draftFixture(), { save: async () => { throw { response: { data: { detail: 'This draft changed in another tab.' } } } } })
  ui.set('title', 'My unsaved changes')
  await ui.click('[data-save-exit]')
  assert.equal(ui.el.querySelector('[name="title"]').value, 'My unsaved changes')
  assert.match(ui.el.querySelector('[data-message]').textContent, /another tab/)
  assert.match(ui.dom.window.location.hash, /^#listings\//)
  assert.equal(ui.el.querySelector('[data-save-exit]').disabled, false)
})

test('listing photo alt text is editable and saved with the gallery', async t => {
  const data = draftFixture(); data.step = 2
  const ui = await mount(t, data)
  ui.set('alt_photo', 'A botanical print shown in a white frame.')
  await ui.click('[data-next]')
  assert.equal(ui.saves.at(-1).details.image_alt_texts.photo, 'A botanical print shown in a white frame.')
  assert.equal(ui.saved().step, 3)
})

test('raw titles, descriptions and filenames are displayed as text', async t => {
  const data = draftFixture(); data.step = 4
  data.title = '<img src=x onerror=alert(1)>'
  data.details.description = '<script>document.evil = true</script>'
  data.assets[0].name = '<img src=x>.png'
  const ui = await mount(t, data)
  assert.equal(ui.el.querySelector('script'), null)
  assert.equal(ui.el.querySelector('[onerror]'), null)
  assert.match(ui.el.textContent, /<script>/)
})

test('missing download files or photos block forward navigation', async t => {
  const data = draftFixture(); data.step = 1; data.assets = []
  const ui = await mount(t, data)
  await ui.click('[data-next]')
  assert.equal(ui.saves.length, 0)
  assert.match(ui.el.querySelector('[data-message]').textContent, /at least one file/)
})

test('a failed Etsy authorization request can be retried from the connection page', async t => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/#shops' })
  t.after(() => dom.window.close())
  let calls = 0
  const { Shops } = await loadModule(new URL('../src/components/commerce/Shops.js', import.meta.url), { window: dom.window, document: dom.window.document, URLSearchParams }, {
    '../../services/commerceApi.js': { commerceApi: {
      status: async () => ({ configured: true, shop: null }),
      connect: async () => { calls++; throw new Error('Etsy is unavailable. Please try again.') },
    }, commerceError: error => error.message },
    './commerce.css': {},
  })
  const el = Shops()
  dom.window.document.body.appendChild(el)
  await settle()
  el.querySelector('[data-connect]').click()
  await settle()
  assert.equal(el.querySelector('[data-connect]').disabled, false)
  assert.match(el.querySelector('[data-message]').textContent, /unavailable/)
  el.querySelector('[data-connect]').click()
  await settle()
  assert.equal(calls, 2)
})
