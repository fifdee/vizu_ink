/*
Navbar component.
*/
import { isAuthenticated, logout, isAdmin } from '../../services/auth.js'

export const Navbar = () => {
  const navbar = document.createElement('nav')
  navbar.className = 'bg-white shadow-md'

  const navContent = document.createElement('div')
  navContent.className = 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8'

  const navFlex = document.createElement('div')
  navFlex.className = 'flex justify-between h-16'

  const logo = document.createElement('div')
  logo.className = 'flex items-center'
  logo.innerHTML = `
    <h1 class="text-xl font-bold text-primary-600">vizu.ink</h1>
  `

  const menu = document.createElement('div')
  menu.className = 'flex items-center space-x-4'

  if (isAuthenticated()) {
    const dashboardLink = document.createElement('a')
    dashboardLink.href = '#dashboard'
    dashboardLink.textContent = 'Dashboard'
    dashboardLink.className = 'text-gray-700 hover:text-primary-600'
    dashboardLink.onclick = (e) => {
      e.preventDefault()
      window.location.hash = '#dashboard'
      window.location.reload()
    }
    menu.appendChild(dashboardLink)

    const generatorLink = document.createElement('a')
    generatorLink.href = '#generator'
    generatorLink.textContent = 'Generator'
    generatorLink.className = 'text-gray-700 hover:text-primary-600'
    generatorLink.onclick = (e) => {
      e.preventDefault()
      window.location.hash = '#generator'
      window.location.reload()
    }
    menu.appendChild(generatorLink)

    if (isAdmin()) {
      const adminLink = document.createElement('a')
      adminLink.href = '#admin'
      adminLink.textContent = 'Admin Panel'
      adminLink.className = 'text-gray-700 hover:text-primary-600'
      adminLink.onclick = (e) => {
        e.preventDefault()
        window.location.hash = '#admin'
        window.location.reload()
      }
      menu.appendChild(adminLink)
    }

    const logoutBtn = document.createElement('button')
    logoutBtn.textContent = 'Logout'
    logoutBtn.className = 'btn-secondary'
    logoutBtn.onclick = () => {
      logout()
      window.location.reload()
    }
    menu.appendChild(logoutBtn)
  } else {
    const loginLink = document.createElement('a')
    loginLink.href = '#'
    loginLink.textContent = 'Login'
    loginLink.className = 'text-gray-700 hover:text-primary-600'
    menu.appendChild(loginLink)
  }

  navFlex.appendChild(logo)
  navFlex.appendChild(menu)
  navContent.appendChild(navFlex)
  navbar.appendChild(navContent)

  return navbar
}
