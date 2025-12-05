/*
Main App component.
*/
import { isAuthenticated, isAdmin } from './services/auth.js'
import { Login, Register } from './components/auth/Login.js'
import { Dashboard } from './components/user/Dashboard.js'
import { MyTemplates } from './components/admin/MyTemplates.js'
import { MockupCreator } from './components/admin/MockupCreator.js'
import { MockupEditor } from './components/admin/MockupEditor.js'
import { MockupGenerator } from './components/generator/MockupGenerator.js'
import { RecentGenerations } from './components/user/RecentGenerations.js'
import { Layout } from './components/common/Layout.js'

export default function App() {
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
    if (!isAuthenticated() && hash !== '#generator' && hash !== '#login' && hash !== '#register') {
      // Default unauth behavior: go to login
      window.location.hash = '#login'
      return true
    }
    return false
  }

  // Router Function
  const router = () => {
    let hash = window.location.hash || '#dashboard'

    // 1. Redirect if root and anonymous
    if ((!hash || hash === '#dashboard') && !isAuthenticated()) {
      window.location.hash = '#generator'
      return
    }

    // 2. Auth Guard
    if (handleAuthRedirects(hash)) return

    // 3. Route Handling
    appContainer.innerHTML = '' // Clear root

    if (hash === '#login') {
      if (isAuthenticated()) {
        window.location.hash = '#dashboard'
        return
      }
      appContainer.appendChild(Login())
    } else if (hash === '#register') {
      if (isAuthenticated()) {
        window.location.hash = '#dashboard'
        return
      }
      appContainer.appendChild(Register())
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
          pageContent = MockupEditor({ mockupId })
        } else {
          window.location.hash = '#mockup-templates'
          return
        }
      } else if (hash.startsWith('#mockup-templates')) {
        pageContent = MyTemplates()
      } else {
        pageContent = Dashboard()
      }

      // Append content to Layout
      if (pageContent instanceof Node) {
        mainContent.appendChild(pageContent)
      } else if (typeof pageContent === 'string') {
        mainContent.innerHTML = pageContent
      }

      // Append Layout to Root
      appContainer.appendChild(layout)
    }
  }

  // Listen for hash changes
  window.addEventListener('hashchange', router)

  // Initial Route
  router()

  return appContainer
}
