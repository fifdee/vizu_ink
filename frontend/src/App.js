/*
Main App component.
*/
import { isAuthenticated, isAdmin } from './services/auth.js'
import { Login } from './components/auth/Login.js'
import { Dashboard } from './components/user/Dashboard.js'
import { MyTemplates } from './components/admin/MyTemplates.js'
import { MockupCreator } from './components/admin/MockupCreator.js'
import { MockupEditor } from './components/admin/MockupEditor.js'
import { MockupGenerator } from './components/generator/MockupGenerator.js'
import { RecentGenerations } from './components/user/RecentGenerations.js'
import { Layout } from './components/common/Layout.js'

export default function App() {
  // If not authenticated, show Login
  if (!isAuthenticated()) {
    return Login()
  }

  // Create Layout once
  const layout = Layout('') // Start with empty content
  const mainContent = layout.querySelector('main')

  // Router Function
  const router = () => {
    const hash = window.location.hash || '#dashboard'
    let pageContent = null

    // Clear current content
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
      // "Mockup Templates" page - accessible to all logged in users
      pageContent = MyTemplates()
    } else {
      // Default to Dashboard
      pageContent = Dashboard()
    }

    // Append new content
    if (pageContent instanceof Node) {
      mainContent.appendChild(pageContent)
    } else if (typeof pageContent === 'string') {
      mainContent.innerHTML = pageContent
    }
  }

  // Listen for hash changes
  window.addEventListener('hashchange', router)

  // Initial Route
  router()

  return layout
}
