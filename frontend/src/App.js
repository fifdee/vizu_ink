/*
Main App component.
*/
import { isAuthenticated, isAdmin } from './services/auth.js'
import { Login } from './components/auth/Login.js'
import { Dashboard } from './components/user/Dashboard.js'
import { MockupListAdmin } from './components/admin/MockupListAdmin.js'
import { MockupCreator } from './components/admin/MockupCreator.js'
import { MockupEditor } from './components/admin/MockupEditor.js'
import { MockupGenerator } from './components/generator/MockupGenerator.js'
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
    } else if (hash.startsWith('#admin/create') && isAdmin()) {
      pageContent = MockupCreator()
    } else if (hash.startsWith('#admin/edit/') && isAdmin()) {
      const mockupId = hash.split('/')[2]
      if (mockupId) {
        pageContent = MockupEditor({ mockupId })
      } else {
        window.location.hash = '#admin'
        return
      }
    } else if (hash.startsWith('#admin') && isAdmin()) {
      pageContent = MockupListAdmin()
    } else if (hash.startsWith('#admin') && !isAdmin()) {
      const noAccessDiv = document.createElement('div')
      noAccessDiv.className = 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8'
      noAccessDiv.innerHTML = `
        <div class="card text-center">
          <h2 class="text-xl font-semibold text-red-600 mb-2">Access Denied</h2>
          <p class="text-gray-600">You don't have administrator privileges.</p>
        </div>
      `
      pageContent = noAccessDiv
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
