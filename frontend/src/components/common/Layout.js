import { logout, getUser, isAdmin } from '../../services/auth.js'
import { openCookieSettings } from './CookieBanner.js'
import { FeedbackButton } from './FeedbackButton.js'

export const Layout = (content) => {
  const container = document.createElement('div')
  container.className = 'flex h-screen bg-slate-50'
  const navDiv = document.createElement('div')
  navDiv.className = 'flex-1 flex flex-col overflow-y-auto pt-5 pb-4'
  const navList = document.createElement('nav')
  navList.className = 'mt-5 flex-1 px-2 space-y-1'

  const user = getUser()

  // Sidebar
  const sidebar = document.createElement('div')
  sidebar.className = 'hidden md:flex md:flex-shrink-0 md:w-64 bg-white border-r border-slate-200 flex-col'

  const logoDiv = document.createElement('div')
  logoDiv.className = 'flex items-center justify-center h-16 border-b border-slate-200 space-x-2'
  logoDiv.innerHTML = `
    <a href="/">
      <img src="/images/logo.webp" alt="vizu.ink" class="h-16 w-auto" width="64" height="64" />
    </a>
  `
  sidebar.appendChild(logoDiv)

  // Navigation
  let navigation = [
    { name: 'Listings', href: '#listings', icon: '<span class="mr-3 text-xl" aria-hidden="true">▤</span>' },
    { name: 'Connected shops', href: '#shops', icon: '<span class="mr-3 text-xl" aria-hidden="true">↗</span>' },
    { name: 'Mockup Generator', href: '#generator', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>' },
    { name: 'Recently Generated', href: '#recent-generations', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>' },
    { name: 'Mockup Templates', href: '#mockup-templates', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" /></svg>' },
    { name: 'Pricing', href: '#pricing', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>' }
  ]

  if (!user) {
    // Anonymous: Only Generator
    navigation = [
      { name: 'Mockup Generator', href: '#generator', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>' }
    ]
  } else if (isAdmin()) {
    navigation.push({ name: 'Admin', href: '#admin', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.96-.584 1.724-1.065 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>' })
  }

  const currentHash = window.location.hash || '#dashboard'

  navigation.forEach(item => {
    const link = document.createElement('a')
    link.href = item.href
    const isActive = currentHash === item.href || (item.href !== '#generator' && currentHash.startsWith(item.href))
    link.className = `sidebar-link ${isActive ? 'sidebar-link-active' : 'sidebar-link-inactive'}`
    link.innerHTML = `${item.icon}${item.name}`

    // Handle click to update active state manually since we aren't using React Router
    link.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-link').forEach(el => {
        el.classList.remove('sidebar-link-active')
        el.classList.add('sidebar-link-inactive')
      })
      link.classList.remove('sidebar-link-inactive')
      link.classList.add('sidebar-link-active')
    })

    navList.appendChild(link)
  })
  navDiv.appendChild(navList)
  sidebar.appendChild(navDiv)



  // User Profile / Logout
  const userDiv = document.createElement('div')
  userDiv.className = 'flex-shrink-0 flex border-t border-slate-200 p-4'

  if (user) {
    userDiv.innerHTML = `
      <div class="flex items-center w-full">
        <div class="ml-3 w-full">
          <p class="text-sm font-medium text-slate-700 group-hover:text-slate-900">
            ${user.email}
          </p>
          <div class="flex flex-col items-start mt-1 space-y-1">
             <button id="logout-btn" class="text-xs font-medium text-slate-500 group-hover:text-slate-700 hover:underline">
               Sign out
             </button>
             <button id="cookie-prefs-btn" class="text-xs font-medium text-slate-400 group-hover:text-slate-600 hover:underline text-left">
               Cookie Preferences
             </button>
           </div>
           
           <div class="mt-4 pt-4 border-t border-slate-100 flex flex-col space-y-1">
              <a href="#privacy-policy" class="text-[10px] text-slate-400 hover:text-slate-600 hover:underline">Privacy Policy</a>
              <a href="#terms-of-use" class="text-[10px] text-slate-400 hover:text-slate-600 hover:underline">Terms of Use</a>
              <a href="/templates/" class="text-[10px] text-slate-400 hover:text-slate-600 hover:underline">All mockup templates</a>
           </div>
        </div>
      </div>
    `
    userDiv.querySelector('#logout-btn').addEventListener('click', () => {
      logout()
      window.location.hash = '#generator'
      window.location.reload()
    })
    userDiv.querySelector('#cookie-prefs-btn').addEventListener('click', () => {
      openCookieSettings()
    })
  } else {
    userDiv.innerHTML = `
      <div class="w-full">
          <p class="text-sm font-medium text-slate-700 mb-2">Guest User</p>
          <a href="#login" class="w-full flex justify-center items-center px-4 py-2 border border-transparent shadow-sm text-xs font-medium rounded-md text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 mb-3">
            Sign In
          </a>
          <button id="cookie-prefs-btn-guest" class="w-full text-left text-xs text-center text-slate-400 hover:text-slate-600 hover:underline">
             Cookie Preferences
          </button>
          
          <div class="mt-4 pt-4 border-t border-slate-100 flex flex-col items-center space-y-1">
              <a href="#privacy-policy" class="text-[10px] text-slate-400 hover:text-slate-600 hover:underline">Privacy Policy</a>
              <a href="#terms-of-use" class="text-[10px] text-slate-400 hover:text-slate-600 hover:underline">Terms of Use</a>
              <a href="/templates/" class="text-[10px] text-slate-400 hover:text-slate-600 hover:underline">All mockup templates</a>
           </div>
      </div>
    `
    setTimeout(() => {
      const btn = sidebar.querySelector('#cookie-prefs-btn-guest')
      if (btn) btn.addEventListener('click', openCookieSettings)
    }, 0)
  }
  sidebar.appendChild(userDiv)

  container.appendChild(sidebar)

  // Mobile Sidebar (Overlay)
  const mobileSidebar = sidebar.cloneNode(true)
  mobileSidebar.className = 'fixed inset-y-0 left-0 z-50 w-64 bg-white shadow-xl transform -translate-x-full transition-transform duration-300 ease-in-out md:hidden flex flex-col'

  // Mobile Overlay Backdrop
  const mobileOverlay = document.createElement('div')
  mobileOverlay.className = 'fixed inset-0 bg-gray-600 bg-opacity-75 z-40 hidden md:hidden transition-opacity duration-300 ease-in-out opacity-0'

  const closeMobileMenu = () => {
    mobileSidebar.classList.add('-translate-x-full')
    mobileOverlay.classList.remove('opacity-100')
    setTimeout(() => mobileOverlay.classList.add('hidden'), 300)
  }

  mobileOverlay.onclick = closeMobileMenu

  // Re-attach event listeners to mobile sidebar links
  const mobileLinks = mobileSidebar.querySelectorAll('a')
  mobileLinks.forEach(link => {
    link.addEventListener('click', () => {
      closeMobileMenu()
      // Manually trigger active state update since hashchange might not fire immediately
      setTimeout(updateSidebar, 50)
    })
  })

  // Re-attach logout listener
  const mobileLogout = mobileSidebar.querySelector('#logout-btn')
  if (mobileLogout) {
    mobileLogout.addEventListener('click', () => {
      logout()
      window.location.hash = '#generator'
      window.location.reload()
    })
  }

  // Re-attach cookie prefs listener for mobile
  const mobileCookieBtn = mobileSidebar.querySelector('#cookie-prefs-btn') || mobileSidebar.querySelector('#cookie-prefs-btn-guest')
  if (mobileCookieBtn) {
    mobileCookieBtn.addEventListener('click', openCookieSettings)
  }

  container.appendChild(mobileOverlay)
  container.appendChild(mobileSidebar)

  // Main Content Area
  const mainWrapper = document.createElement('div')
  mainWrapper.className = 'flex-1 flex flex-col overflow-hidden'

  // Mobile Header
  const mobileHeader = document.createElement('div')
  mobileHeader.className = 'md:hidden flex items-center justify-between bg-white border-b border-slate-200 px-4 py-2'
  mobileHeader.innerHTML = `
    <div class="flex items-center justify-center h-16 space-x-2">
      <img src="/images/logo.webp" alt="vizu.ink" class="h-16 w-auto" width="64" height="64" />
    </div>
    <button id="mobile-menu-btn" class="p-2 rounded-md text-slate-400 hover:text-slate-500 hover:bg-slate-100" aria-label="Open navigation menu">
      <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
      </svg>
    </button>
  `
  mainWrapper.appendChild(mobileHeader)

  // Toggle Logic
  const mobileMenuBtn = mobileHeader.querySelector('#mobile-menu-btn')
  mobileMenuBtn.onclick = () => {
    const isClosed = mobileSidebar.classList.contains('-translate-x-full')
    if (isClosed) {
      mobileOverlay.classList.remove('hidden')
      setTimeout(() => mobileOverlay.classList.add('opacity-100'), 10)
      mobileSidebar.classList.remove('-translate-x-full')
    } else {
      closeMobileMenu()
    }
  }

  // Main Content
  const main = document.createElement('main')
  main.className = 'flex-1 flex flex-col overflow-hidden focus:outline-none'
  main.id = 'main-content'
  main.setAttribute('tabindex', '-1')

  // Skip Link (for keyboard accessibility)
  const skipLink = document.createElement('a')
  skipLink.href = '#main-content'
  skipLink.className = 'sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 bg-primary-600 text-white px-4 py-2 rounded-lg z-[100] font-medium shadow-lg'
  skipLink.textContent = 'Skip to main content'
  skipLink.onclick = (e) => {
    e.preventDefault()
    main.focus()
  }
  container.insertBefore(skipLink, container.firstChild)

  if (content instanceof Node) {
    main.appendChild(content)
  } else if (typeof content === 'string') {
    main.innerHTML = content
  }

  mainWrapper.appendChild(main)
  container.appendChild(mainWrapper)

  // Update active state on hash change (Defined here to access mobileSidebar)
  const updateSidebar = () => {
    const currentHash = window.location.hash || '#generator'

    // Update both desktop and mobile sidebars
    const allNavLists = [navList, mobileSidebar.querySelector('nav')]

    allNavLists.forEach(nav => {
      if (!nav) return
      const links = nav.querySelectorAll('a')

      links.forEach(link => {
        const href = link.getAttribute('href')
        const isActive = currentHash === href || (href !== '#generator' && currentHash.startsWith(href))

        if (isActive) {
          link.classList.remove('sidebar-link-inactive')
          link.classList.add('sidebar-link-active')
        } else {
          link.classList.remove('sidebar-link-active')
          link.classList.add('sidebar-link-inactive')
        }
      })
    })
  }

  window.addEventListener('hashchange', updateSidebar)
  container.dispose = () => window.removeEventListener('hashchange', updateSidebar)
  // Initial update
  updateSidebar()

  // Add floating feedback button
  container.appendChild(FeedbackButton())

  return container
}
