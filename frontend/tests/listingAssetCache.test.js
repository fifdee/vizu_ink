import test from 'node:test'
import assert from 'node:assert/strict'
import { loadModule } from './modules.js'

async function cacheModule(disabled = false) {
  const items = new Map()
  const cache = {
    match: async key => items.get(typeof key === 'string' ? key : key.url)?.clone(),
    put: async (key, value) => { items.set(key, value.clone()) },
    delete: async key => items.delete(typeof key === 'string' ? key : key.url),
    keys: async () => [...items.keys()].map(url => ({ url })),
  }
  const module = await loadModule(new URL('../src/services/listingAssetCache.js', import.meta.url), {
    URL, Response, window: { location: { origin: 'https://vizu.ink' } },
    caches: { open: async () => { if (disabled) throw Error('disabled'); return cache }, delete: async () => items.clear() },
  })
  return { ...module, items }
}
const picture = () => new Blob(['image'], { type: 'image/jpeg' })

test('assets survive reopening, are scoped by account and are cleared on logout', async () => {
  const cache = await cacheModule()
  let calls = 0
  const fetchBlob = async () => { calls++; return picture() }
  await cache.cachedListingAsset(1, 'draft', 'asset', fetchBlob)
  await cache.cachedListingAsset(1, 'draft', 'asset', fetchBlob)
  assert.equal(calls, 1)
  await cache.cachedListingAsset(2, 'draft', 'asset', fetchBlob)
  assert.equal(calls, 2)
  await cache.clearListingAssetCache()
  assert.equal(cache.items.size, 0)
  await cache.cachedListingAsset(1, 'draft', 'asset', fetchBlob)
  assert.equal(calls, 3)
  await cache.forgetListingAsset(1, 'draft', 'asset')
  assert.equal(cache.items.size, 0)
})

test('newly uploaded images need no download and disabled storage falls back to API', async () => {
  const cache = await cacheModule()
  await cache.rememberListingAsset(1, 'draft', 'asset', picture())
  await cache.cachedListingAsset(1, 'draft', 'asset', () => { throw Error('unexpected network') })
  const disabled = await cacheModule(true)
  assert.equal(await (await disabled.cachedListingAsset(1, 'draft', 'asset', async () => picture())).text(), 'image')
})

test('logout during a pending image request does not repopulate the cache', async () => {
  const cache = await cacheModule()
  let release
  const download = new Promise(r => { release = r })
  const pending = cache.cachedListingAsset(1, 'draft', 'asset', () => download)
  await cache.clearListingAssetCache()
  release(picture()); await pending
  assert.equal(cache.items.size, 0)
})
