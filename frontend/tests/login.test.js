import test from 'node:test'
import assert from 'node:assert/strict'
import { loadModule, memoryStorage } from './modules.js'

test('login bootstraps CSRF before posting credentials with an existing session', async () => {
  const requests = []
  const api = {
    get: async (url, config) => { requests.push({ url, config }); return { data: { csrfToken: 'masked-token' } } },
    post: async (url, body, config) => { requests.push({ url, body, config }); return { data: { access: 'access', refresh: '', user: { id: 1 } } } },
  }
  const auth = await loadModule(new URL('../src/services/auth.js', import.meta.url), {
    localStorage: memoryStorage(),
  }, { './api': { default: api } })
  assert.equal((await auth.login('seller@example.com', 'password')).id, 1)
  assert.equal(requests[0].url, '/auth/csrf/')
  assert.equal(requests[0].config.withCredentials, true)
  assert.equal(requests[1].url, '/auth/login/')
  assert.equal(requests[1].config.headers['X-CSRFToken'], 'masked-token')
  assert.equal(requests[1].config.withCredentials, true)
})
