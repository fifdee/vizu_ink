/*
Main App component.
*/
import { isAuthenticated, isAdmin, checkAuth } from './services/auth.js'
import { Login, Register } from './components/auth/Login.js'
import { ResetPassword } from './components/auth/ResetPassword.js'
import { MyTemplates } from './components/admin/MyTemplates.js'
import { MockupCreator } from './components/admin/MockupCreator.js'
import { MockupEditor } from './components/admin/MockupEditor.js'
import { AdminFeedback } from './components/admin/AdminFeedback.js'
import { MockupGenerator } from './components/generator/MockupGenerator.js'
import { RecentGenerations } from './components/user/RecentGenerations.js'
import { PrivacyPolicy } from './components/legal/PrivacyPolicy.js'
import { TermsOfUse } from './components/legal/TermsOfUse.js'
import { Layout } from './components/common/Layout.js'
import { CookieBanner } from './components/common/CookieBanner.js'
import { PublicTemplatePage } from './components/public/PublicTemplatePage.js'
import { PricingPage } from './components/public/PricingPage.js'
import { SEO } from './services/seo.js'

export default function App() {
  // Check session on load (for auto-login via cookie)
  checkAuth().catch(() => { }).finally(() => {
    // Trigger router after check
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  // Root container for app
  const appContainer = document.createElement('div')
  appContainer.className = 'h-screen w-full'

  // Initialize Layout once (to preserve state/sidebar if needed, though we might re-render it)
  // Actually, for cleaner switching, we might want to re-render Layout when entering app mode
  // But to keep it simple and performant, let's keep one instance and attach/detach.
  const layout = Layout('')
  const mainContent = layout.querySelector('main')

  // Helper to handle Auth Redirects
  const handleAuthRedirects = (hash) => {
    // Allow access to public routes
    if (!isAuthenticated() &&
      hash !== '#generator' &&
      hash !== '#login' &&
      hash !== '#register' &&
      hash !== '#register' &&
      hash !== '#privacy-policy' &&
      hash !== '#privacy-policy' &&
      hash !== '#terms-of-use' &&
      !hash.startsWith('#templates/') &&
      !hash.startsWith('#password-reset')) {

      // Default unauth behavior: go to login
      window.location.hash = '#login'
      return true
    }
    return false
  }

  // Router Function
  const router = () => {
    let fullHash = window.location.hash || '#generator'
    // Split hash into route and search params (e.g. #login?confirmed=true)
    const [route, search] = fullHash.split('?')
    const hash = route // Use just the route part for matching logic

    // 1. Redirect if root and anonymous
    if ((!hash || hash === '#generator') && !isAuthenticated()) {
      // Allow access if specified in handleAuthRedirects, else goes to login
      if (handleAuthRedirects(hash)) return
    }

    // 2. Auth Guard
    if (handleAuthRedirects(hash)) return

    // 3. Route Handling
    appContainer.innerHTML = '' // Clear root

    if (hash === '#login') {
      if (isAuthenticated()) {
        window.location.hash = '#generator'
        return
      }
      appContainer.appendChild(Login())
    } else if (hash === '#register') {
      if (isAuthenticated()) {
        window.location.hash = '#generator'
        return
      }
      appContainer.appendChild(Register())
    } else if (hash.startsWith('#password-reset/')) {
      // Format: #password-reset/uid/token
      const parts = hash.split('/')
      if (parts.length >= 3) {
        const uid = parts[1]
        const token = parts[2]
        appContainer.appendChild(ResetPassword(uid, token))
      } else {
        window.location.hash = '#login'
        return
      }
    } else {
      // APP ROUTES (Render inside Layout)
      let pageContent = null

      // Clear layout main content
      mainContent.innerHTML = ''

      if (hash === '#generator') {
        pageContent = MockupGenerator()
      } else if (hash === '#recent-generations') {
        pageContent = RecentGenerations()
      } else if (hash.startsWith('#mockup-templates/create')) {
        pageContent = MockupCreator()
      } else if (hash.startsWith('#mockup-templates/edit/')) {
        const mockupId = hash.split('/')[2]
        if (mockupId) {
          const searchParams = new URLSearchParams(search)
          pageContent = MockupEditor({ mockupId, searchParams })
        } else {
          window.location.hash = '#mockup-templates'
          return
        }
      } else if (hash.startsWith('#mockup-templates')) {
        pageContent = MyTemplates()
      } else if (hash === '#admin') {
        if (!isAdmin()) {
          window.location.hash = '#generator'
          return
        }
        pageContent = AdminFeedback()
      } else if (hash === '#privacy-policy') {
        pageContent = PrivacyPolicy()
      } else if (hash === '#privacy-policy') {
        pageContent = PrivacyPolicy()
      } else if (hash === '#terms-of-use') {
        pageContent = TermsOfUse()
      } else if (hash === '#pricing') {
        pageContent = PricingPage()
      } else if (hash.startsWith('#templates/')) {
        const slug = hash.split('/')[1]
        if (slug) {
          // Public page handles its own layout (fullscreen but with back nav)
          // We can render it directly in appContainer OR inside Layout.
          // Based on design, it looks like a standalone landing page style.
          // Let's render it directly to avoid Sidebar distraction for guests.
          // But wait, the Layout provides nice structure. Let's see...
          // The component has a "Back to Templates" link.
          // Let's render it standalone for maximum SEO focus layout.
          appContainer.innerHTML = ''
          appContainer.appendChild(PublicTemplatePage(slug))

          const banner = CookieBanner()
          if (banner) appContainer.appendChild(banner)
          return

        } else {
          window.location.hash = '#generator'
          return
        }
      } else {
        window.location.hash = '#generator'
        return
      }

      // Reset SEO for SPA navigation
      SEO.reset()

      // Append content to Layout
      if (pageContent instanceof Node) {
        mainContent.appendChild(pageContent)
      } else if (typeof pageContent === 'string') {
        mainContent.innerHTML = pageContent
      }

      // Append Layout to Root
      appContainer.appendChild(layout)
    }

    // Cookie Banner
    const banner = CookieBanner()
    if (banner) appContainer.appendChild(banner)
  }

  // Listen for hash changes
  window.addEventListener('hashchange', router)

  // Initial Route
  router()

  return appContainer
}
