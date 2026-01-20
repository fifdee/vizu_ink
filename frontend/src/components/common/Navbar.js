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

  // Logo
  const logo = document.createElement('div')
  logo.className = 'flex items-center'
  logo.innerHTML = `
    <img src="/images/logo.webp" alt="vizu.ink" class="h-16 w-auto" width="64" height="64" />
  `

  // Desktop Menu
  const desktopMenu = document.createElement('div')
  desktopMenu.className = 'hidden md:flex items-center space-x-4'

  // Mobile Menu Button
  const mobileMenuBtn = document.createElement('div')
  mobileMenuBtn.className = 'flex items-center md:hidden'
  mobileMenuBtn.innerHTML = `
    <button type="button" class="text-gray-500 hover:text-gray-600 focus:outline-none focus:text-gray-600" aria-label="Toggle menu">
      <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path>
      </svg>
    </button>
  `

  // Mobile Menu Container (Hidden by default)
  const mobileMenu = document.createElement('div')
  mobileMenu.className = 'hidden md:hidden pb-4 px-4 space-y-2'

  // Helper to create links
  const createLink = (text, href, isMobile = false) => {
    const link = document.createElement('a')
    link.href = href
    link.textContent = text
    link.className = isMobile
      ? 'block py-2 text-gray-700 hover:text-primary-600 font-medium'
      : 'text-gray-700 hover:text-primary-600 font-medium'

    link.onclick = (e) => {
      e.preventDefault()
      window.location.hash = href
      window.location.reload()
    }
    return link
  }

  const createLogout = (isMobile = false) => {
    const btn = document.createElement('button')
    btn.textContent = 'Logout'
    btn.className = isMobile
      ? 'block w-full text-left py-2 text-red-600 font-medium'
      : 'btn-secondary'
    btn.onclick = () => {
      logout()
      window.location.reload()
    }
    return btn
  }

  if (isAuthenticated()) {
    // Desktop Links
    desktopMenu.appendChild(createLink('Dashboard', '#dashboard'))
    desktopMenu.appendChild(createLink('Generator', '#generator'))
    if (isAdmin()) {
      desktopMenu.appendChild(createLink('Admin Panel', '#admin'))
    }
    desktopMenu.appendChild(createLogout())

    // Mobile Links
    mobileMenu.appendChild(createLink('Dashboard', '#dashboard', true))
    mobileMenu.appendChild(createLink('Generator', '#generator', true))
    if (isAdmin()) {
      mobileMenu.appendChild(createLink('Admin Panel', '#admin', true))
    }
    mobileMenu.appendChild(createLogout(true))

  } else {
    const loginLink = document.createElement('a')
    loginLink.href = '#'
    loginLink.textContent = 'Login'
    loginLink.className = 'text-gray-700 hover:text-primary-600 font-medium'
    desktopMenu.appendChild(loginLink)

    const mobileLogin = loginLink.cloneNode(true)
    mobileLogin.className = 'block py-2 text-gray-700 hover:text-primary-600 font-medium'
    mobileMenu.appendChild(mobileLogin)
  }

  // Toggle Logic
  mobileMenuBtn.onclick = () => {
    mobileMenu.classList.toggle('hidden')
  }

  navFlex.appendChild(logo)
  navFlex.appendChild(desktopMenu)
  navFlex.appendChild(mobileMenuBtn)

  navContent.appendChild(navFlex)
  navbar.appendChild(navContent)
  navbar.appendChild(mobileMenu)

  return navbar
}
