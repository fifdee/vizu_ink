import test from 'node:test'
import assert from 'node:assert/strict'
import { loadModule } from './modules.js'
import { JSDOM } from 'jsdom'

async function historyWith(rows) {
  const { generationHistory } = await loadModule(new URL('../src/services/GenerationHistoryService.js', import.meta.url))
  generationHistory.initPromise = Promise.resolve()
  generationHistory.db = { transaction: () => ({ objectStore: () => ({ index: () => ({ openCursor: () => {
    const request = {}; let i = 0
    const next = () => setImmediate(() => request.onsuccess({ target: { result: i < rows.length ? { value: rows[i++], continue: next } : null } }))
    next(); return request
  } }) }) }) }
  return generationHistory
}

test('source filtering happens before pagination and legacy records remain generator history', async () => {
  const h = await historyWith([
    { id: 1, source: 'etsy', ownerId: '99' }, { id: 2 },
    { id: 3, source: 'etsy', ownerId: '42' }, { id: 4, source: 'generator' },
    { id: 5, source: 'etsy', ownerId: '42' },
  ])
  const ids = rows => [...rows].map(x => x.id)
  assert.deepEqual(ids(await h.getPaginated(2, 1, { source: 'etsy', ownerId: 42 })), [5])
  assert.deepEqual(ids(await h.getAll(50, { source: 'generator' })), [2, 4])
  assert.equal(await h.count({ source: 'all', ownerId: 42 }), 4)
  assert.equal(await h.count({ source: 'etsy' }), 0)
  const deleted = []; h.delete = async id => deleted.push(id)
  await h.clear({ source: 'etsy', ownerId: 42 })
  assert.deepEqual(deleted, [3, 5])
})

test('history source selector resets the page and scopes listing records to the signed-in account', async t => {
  const dom = new JSDOM('<body></body>'); t.after(() => dom.window.close())
  const queries = [], counts = []
  const { RecentGenerations } = await loadModule(new URL('../src/components/user/RecentGenerations.js', import.meta.url), {
    document: dom.window.document, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
  }, {
    '../../services/GenerationHistoryService.js': { generationHistory: { count: async filters => { counts.push(filters); return 0 }, getPaginated: async (...args) => { queries.push(args); return [] } } },
    '../../services/auth.js': { getUser: () => ({ pk: 42 }) },
    '../../utils/toast.js': { showToast() {} }, '../../utils/confirm.js': { showConfirm: async () => true },
    '../commerce/shared.js': { escapeHtml: x => x }, 'jszip': { default: class {} },
  })
  const el = RecentGenerations(); t.after(() => el.dispose())
  const settle = async () => { for(let n=0;n<5;n++) await new Promise(r => setImmediate(r)) }
  await settle()
  const select = el.querySelector('[aria-label="Mockup source"]')
  assert.equal(select.options.length, 3)
  select.value = 'etsy'; select.dispatchEvent(new dom.window.Event('change')); await settle()
  assert.equal(queries.at(-1)[0], 1)
  assert.equal(queries.at(-1)[2].source, 'etsy')
  assert.equal(counts.at(-1).ownerId, 42)
})
