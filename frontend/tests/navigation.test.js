import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { loadModule } from './modules.js'
const settle = async () => { for (let n = 0; n < 12; n++) await new Promise(r => setImmediate(r)) }

test('workspace menu groups Etsy first, marks nested listings active and escapes user data', async t => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://vizu.ink/#listings/abc' })
  t.after(() => dom.window.close())
  const { Layout } = await loadModule(new URL('../src/components/common/Layout.js', import.meta.url), {
    window: dom.window, document: dom.window.document, Node: dom.window.Node,
  }, {
    '../../services/auth.js': { getUser: () => ({ email: '<img src=x onerror=bad>' }), isAdmin: () => false, logout: async () => {} },
    './CookieBanner.js': { openCookieSettings: () => {} },
    './FeedbackButton.js': { FeedbackButton: () => dom.window.document.createElement('div') },
  })
  const el = Layout(''); dom.window.document.body.append(el)
  t.after(() => el.dispose())
  assert.deepEqual([...el.querySelectorAll('aside nav h2')].map(x => x.textContent), ['ETSY WORKSPACE', 'DESIGN TOOLS', 'ACCOUNT'])
  assert.equal(el.querySelector('aside [aria-current="page"]').textContent, '▤Your listings')
  assert.equal(el.querySelector('footer img'), null)
  assert.ok(!el.textContent.includes('Administration'))
  const changed = new Promise(resolve => dom.window.addEventListener('hashchange', resolve, { once: true }))
  dom.window.location.hash = '#shops'; await changed
  assert.equal(el.querySelector('aside [aria-current="page"]').getAttribute('href'), '#shops')
})

test('guests get public navigation and an honest account boundary', async t => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://vizu.ink/#generator' })
  t.after(() => dom.window.close())
  const { Layout } = await loadModule(new URL('../src/components/common/Layout.js', import.meta.url), { window: dom.window, document: dom.window.document, Node: dom.window.Node }, {
    '../../services/auth.js': { getUser: () => null, isAdmin: () => false, logout: async () => {} },
    './CookieBanner.js': { openCookieSettings: () => {} }, './FeedbackButton.js': { FeedbackButton: () => dom.window.document.createElement('div') },
  })
  const el = Layout('')
  assert.equal(el.querySelector('.workspace-sidebar'), null)
  assert.ok(el.querySelector('a[href="#pricing"]'))
  assert.ok(el.querySelector('a[href="#register"]'))
  assert.match(el.textContent, /Create an account to save listing drafts/)
})

async function appAt(t, hash) {
  const dom = new JSDOM('<!doctype html><head></head><body></body>', { url: `https://vizu.ink/${hash}` })
  t.after(() => dom.window.close())
  const component = name => () => { const el = dom.window.document.createElement('section'); el.dataset.component = name; return el }
  const stubs = {
    './services/auth.js': { isAuthenticated: () => false, isAdmin: () => false, checkAuth: async () => null, getUser: () => null },
    './components/common/Layout.js': { Layout: () => { const el = dom.window.document.createElement('div'); el.innerHTML = '<main></main>'; return el } },
    './components/common/CookieBanner.js': { CookieBanner: () => null },
    './components/auth/Login.js': { Login: component('Login'), Register: component('Register') },
  }
  for (const [folder, name] of [['auth','ResetPassword'], ['admin','MyTemplates'], ['admin','MockupCreator'], ['admin','MockupEditor'], ['admin','AdminFeedback'], ['generator','MockupGenerator'], ['user','RecentGenerations'], ['legal','PrivacyPolicy'], ['legal','TermsOfUse'], ['public','PublicTemplatePage'], ['public','PricingPage'], ['commerce','ListingWizard'], ['commerce','Shops'], ['commerce','Listings']]) stubs[`./components/${folder}/${name}.js`] = { [name]: component(name) }
  stubs['../common/CookieBanner.js'] = { openCookieSettings: () => {} }
  stubs['./services/routeViews.js'] = Object.assign({}, ...Object.entries(stubs).filter(([key]) => key.startsWith('./components/') && !key.includes('/common/')).map(([, value]) => value))
  const { default: App } = await loadModule(new URL('../src/App.js', import.meta.url), { window: dom.window, document: dom.window.document, Node: dom.window.Node, HashChangeEvent: dom.window.HashChangeEvent, URLSearchParams, setTimeout }, stubs)
  dom.window.document.body.appendChild(App()); await settle()
  return dom.window.document
}

test('home is public, pricing is public and private listings require login', async t => {
  const home = await appAt(t, '')
  assert.match(home.querySelector('h1').textContent, /Etsy listing/)
  assert.equal(home.querySelector('meta[name="robots"]').content, 'index,follow')
  const pricing = await appAt(t, '#pricing')
  assert.ok(pricing.querySelector('[data-component="PricingPage"]'))
  const privatePage = await appAt(t, '#listings')
  assert.ok(privatePage.querySelector('[data-component="Login"]'))
  assert.equal(privatePage.querySelector('meta[name="robots"]').content, 'noindex,follow')
})

test('SEO resets stale image metadata and keeps canonical URLs free of fragments', async () => {
  const dom = new JSDOM('<!doctype html><head></head>')
  const { SEO } = await loadModule(new URL('../src/services/seo.js', import.meta.url), { document: dom.window.document })
  SEO.update('A mockup', 'Description', 'https://example.com/photo.jpg', 'https://vizu.ink/templates/one/#preview')
  assert.equal(dom.window.document.querySelector('link[rel="canonical"]').href, 'https://vizu.ink/templates/one/')
  SEO.reset()
  assert.equal(dom.window.document.querySelector('meta[property="og:image"]').content, 'https://vizu.ink/images/logo.webp')
  assert.equal(dom.window.document.title, 'Etsy Listing Tool for Digital Downloads | Vizu.ink')
  dom.window.close()
})


test('public template loads with its canonical public URL', async t => {
  const dom = new JSDOM('<!doctype html><head></head><body></body>', { url: 'https://vizu.ink/#templates/123' })
  t.after(() => dom.window.close())
  const { PublicTemplatePage } = await loadModule(new URL('../src/components/public/PublicTemplatePage.js', import.meta.url), {
    window: dom.window, document: dom.window.document, Image: dom.window.Image,
  }, {
    '../../services/api.js': { default: { get: async () => ({ data: { id: 123, slug: 'art-print', title: 'Art print', image_url: 'https://example.com/image.jpg', creator: { username: 'Designer' }, created_at: '2026-09-11', tags: [] } }) } },
  })
  const page = PublicTemplatePage('123'); await settle()
  assert.equal(page.querySelector('#template-title').textContent, 'Art print')
  assert.equal(dom.window.document.querySelector('link[rel="canonical"]').href, 'https://vizu.ink/templates/art-print/')
  assert.ok(page.querySelector('a[href="/templates/"]'))
})
