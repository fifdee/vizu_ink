import test from 'node:test'
import assert from 'node:assert/strict'
import { loadModule, memoryStorage } from './modules.js'
import { JSDOM } from 'jsdom'

async function registrationForm(register) {
  const { window } = new JSDOM('', { url: 'https://vizu.ink/#register' })
  const { Register } = await loadModule(new URL('../src/components/auth/Login.js', import.meta.url), {
    window, document: window.document, console: { error() {} },
  }, { '../../services/auth.js': { register, login() {}, passwordReset() {}, resendVerification() {} } })
  const page = Register()
  const form = page.querySelector('form')
  form.querySelector('#email').value = 'seller@example.com'
  form.querySelector('#password').value = 'Unique-Test-Pass!4729'
  form.querySelector('#password_confirm').value = 'Unique-Test-Pass!4729'
  return { page, form }
}

test('registration sends the email and both passwords, then shows verification instructions', async () => {
  let payload
  const { page, form } = await registrationForm(async data => { payload = data })
  assert.equal(form.querySelector('#password').autocomplete, 'new-password')
  assert.equal(form.querySelector('#password_confirm').autocomplete, 'new-password')
  await form.onsubmit({ preventDefault() {} })
  assert.deepEqual(JSON.parse(JSON.stringify(payload)), {
    email: 'seller@example.com', password1: 'Unique-Test-Pass!4729', password2: 'Unique-Test-Pass!4729',
  })
  assert.equal(page.querySelector('form'), null)
  assert.match(page.textContent, /Please check your email/)
})

test('registration errors identify the field and allow retrying', async () => {
  const { page, form } = await registrationForm(async () => {
    throw { response: { data: { email: ['This field is required.'], password2: ['Check this password.'] } } }
  })
  await form.onsubmit({ preventDefault() {} })
  assert.match(page.textContent, /Email: This field is required\./)
  assert.match(page.textContent, /Confirm password: Check this password\./)
  assert.equal(form.querySelector('button').disabled, false)
})

test('registration preserves general errors without internal field labels', async () => {
  const { page, form } = await registrationForm(async () => {
    throw { response: { data: { non_field_errors: ["The two password fields didn't match."] } } }
  })
  await form.onsubmit({ preventDefault() {} })
  assert.match(page.textContent, /The two password fields didn't match\./)
  assert.doesNotMatch(page.textContent, /non_field_errors/)
})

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
