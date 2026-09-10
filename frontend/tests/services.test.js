import test from 'node:test'
import assert from 'node:assert/strict'
import { loadModule, memoryStorage } from './modules.js'

const service = name => new URL(`../src/services/${name}.js`, import.meta.url)
const plain = value => JSON.parse(JSON.stringify(value))

test('login, registration, logout and failed session checks share credential storage', async () => {
  const user = { id: 1, profile: { role: 'admin' } }
  const storage = memoryStorage({ consent: 'accepted' })
  let response = { access: 'access', refresh: 'refresh', user }
  const api = { post: async () => ({ data: response }), get: async url => {
    if (url === '/auth/csrf/') return { data: { csrfToken: 'test-csrf' } }
    throw new Error('expired')
  } }
  const auth = await loadModule(service('auth'), { localStorage: storage, window: { location: { hash: '', search: '' } } }, { './api': { default: api } })
  await auth.login('user@example.test', 'password')
  assert.equal(storage.getItem('access_token'), 'access')
  assert.deepEqual(plain(auth.getUser()), user)
  assert.equal(auth.isAdmin(), true)
  storage.setItem('user_session_active', 'true')
  auth.logout()
  for (const key of ['access_token', 'refresh_token', 'user', 'user_session_active']) assert.equal(storage.getItem(key), null)
  assert.equal(storage.getItem('consent'), 'accepted')
  response = { detail: 'Verify your email' }
  await auth.register({ email: 'user@example.test' })
  assert.equal(storage.getItem('access_token'), null)
  response = { access: 'next-access', refresh: 'next-refresh', user }
  await auth.register({ email: 'user@example.test' })
  assert.equal(storage.getItem('access_token'), 'next-access')
  await assert.rejects(auth.checkAuth(), /expired/)
  assert.equal(storage.getItem('refresh_token'), null)
  storage.setItem('user', '{invalid')
  assert.equal(auth.getUser(), null)
  assert.equal(auth.getUserRole(), 'user')
})

test('create and update upload the same file fields without mutating input data', async () => {
  for (const admin of [false, true]) {
    const uploads = [], writes = []
    const api = {
      get: async (_, { params }) => ({ data: { url: `https://upload.test/${params.folder}`, key: `${params.folder}/${params.filename}` } }),
      post: async (url, payload) => { writes.push({ url, payload }); return { data: payload } },
      patch: async (url, payload) => { writes.push({ url, payload }); return { data: payload } }
    }
    const methods = await loadModule(service('mockupApi'), { fetch: async (url, options) => { uploads.push({ url, options }); return { ok: true } } }, {
      './api': { default: api }, './auth': { isAdmin: () => admin }
    })
    const input = { tags: ['shirt'], base_image: new File(['base'], 'base.webp', { type: 'image/webp' }), mask_image: new File(['mask'], 'mask.png', { type: 'image/png' }), thumbnail: new File(['thumb'], 'thumb.webp'), preview_thumbnail: new File(['preview'], 'preview.webp') }
    const created = await methods.createMockup(input)
    const updated = await methods.updateMockup(7, input)
    const expected = { tags: ['shirt'], base_image_path: 'base/base.webp', mask_image_path: 'masks/mask.png', thumbnail_path: 'thumbnails/thumb.webp', preview_thumbnail_path: 'previews/preview.webp' }
    assert.deepEqual(plain(created), expected)
    assert.deepEqual(plain(updated), expected)
    assert.equal(input.base_image.name, 'base.webp')
    assert.equal(input.base_image_path, undefined)
    assert.equal(uploads.length, 8)
    assert.equal(uploads[0].options.body, input.base_image)
    assert.equal(uploads[0].options.headers['Content-Type'], 'image/webp')
    assert.equal(writes[0].url, admin ? '/admin/mockups/' : '/my-mockups/')
    assert.equal(writes[1].url, `${writes[0].url}7/`)
    await methods.updateMockup(7, { medium_base_image_path: 'base/medium.webp', mask_image_path: null })
    assert.equal(uploads.length, 8)
    assert.deepEqual(plain(writes[2].payload), { medium_base_image_path: 'base/medium.webp', mask_image_path: null })
  }
})

test('a failed upload prevents creating the mockup record', async () => {
  let writes = 0
  const api = {
    get: async () => ({ data: { url: 'https://upload.test/base', key: 'base/file' } }),
    post: async () => { writes++ }
  }
  const methods = await loadModule(service('mockupApi'), { fetch: async () => { throw new Error('network failure') } }, {
    './api': { default: api }, './auth': { isAdmin: () => false }
  })
  await assert.rejects(methods.createMockup({ base_image: new File(['data'], 'base.webp') }), /network failure/)
  assert.equal(writes, 0)
})

test('401 responses retry once anonymously after refresh failure or missing credentials', async () => {
  for (const refresh of [null, 'expired-refresh']) {
    const storage = memoryStorage({ access_token: 'expired', user: '{}', user_session_active: 'true', consent: 'accepted' })
    if (refresh) storage.setItem('refresh_token', refresh)
    let onError, retried, refreshAttempts = 0
    const client = async config => { retried = config; return { data: 'anonymous result' } }
    client.interceptors = { request: { use() {} }, response: { use(_, handler) { onError = handler } } }
    const axios = { create: () => client, post: async () => { refreshAttempts++; throw new Error('invalid refresh') } }
    await loadModule(service('api'), { localStorage: storage }, { axios: { default: axios } })
    const request = { headers: { Authorization: 'Bearer expired' } }
    const result = await onError({ response: { status: 401 }, config: request })
    assert.equal(result.data, 'anonymous result')
    assert.equal(retried._retry, true)
    assert.equal(retried.headers.Authorization, undefined)
    assert.equal(storage.getItem('access_token'), null)
    assert.equal(storage.getItem('consent'), 'accepted')
    assert.equal(refreshAttempts, refresh ? 1 : 0)
    const repeated = { response: { status: 401 }, config: retried }
    await assert.rejects(onError(repeated), error => error === repeated)
  }
})
