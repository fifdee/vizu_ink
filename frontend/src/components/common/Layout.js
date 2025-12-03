import { isAuthenticated, logout, getUser, isAdmin } from '../../services/auth.js'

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
    <svg class="w-12 h-12 mr-2" viewBox="0 0 545.3 549.3" xmlns="http://www.w3.org/2000/svg">
      <path d="M0 274.7V0h545.3v549.3H0Zm480.7 269.1c32-11.9 52.6-34.8 60.8-67.8 3.1-12.5 2.7-390.4-.5-403.8a100.4 100.4 0 0 0-19.4-39c-6.5-7-6.5-7-15 3.5a1340.7 1340.7 0 0 1-52 61.3c-21.4 23.6-43 44.7-45.6 44.7-1 0-9.3-7-18.3-15.7-16.4-15.7-16.4-15.7-14.2-20 6.7-13 56.4-64.1 87.6-90.2 6.9-5.8 12.7-11 13-11.5 1.4-3.6-16.7-4-205.5-4-194 0-194 0-204.4 3.5a88.4 88.4 0 0 0-54.4 45.9C1.6 73.5 2.3 58.9 2.1 274.7c-.1 209.9-.4 200.6 7.7 219 10 22.8 31.1 41.5 56.2 50 12 4.2 12 4.2 208.7 4 196.6-.4 196.6-.4 206-3.9zM158 473.1c-7.7-4.2-7.3 3.3-7.3-119.4 0-84.4-.4-112.4-1.6-112.4-.8 0-8.5 4.2-17 9.2-21.3 12.7-26.6 15.2-30 14.3-1.8-.4-7.5-7-14.5-16.4-35.7-48.5-43.8-60-44.5-62.7-1-4.2 1.6-7.7 13.8-18.5l33.7-30c50.7-45 45.5-41.4 70.7-48.5a1112 1112 0 0 0 23.4-6.7 95.3 95.3 0 0 1 26.3-5.7c1.1.5 4.2 5.3 6.8 10.7 11 22.7 37.3 38 60.8 35 23-2.9 39-14.9 50.6-37.7 4.8-9.6 4.8-9.5 19.8-5.6 25.1 6.6 27.5 7.9 23.4 12.3a75 75 0 0 0-7 10.7c-2.4 4.2-5.1 7.6-6 7.6-5 0-14 11.4-14 17.7 0 3.5-7.3 7.9-41 25-16.4 8.2-16.4 8.2-18.2 14.4-1.8 6.3-1.8 6.3-49.7 6.6a988 988 0 0 0-50.9 1c-1.6.4-4.2 2.7-5.6 5-2.6 4.2-2.7 7.4-2.7 132 0 127.6 0 127.6 4 132 3.8 4.3 3.8 4.3 88.3 4.7 46.4.2 85.7 0 87.3-.3a23 23 0 0 0 7-4.2c4.1-3.4 4.1-3.4 4.1-105.3 0-71.4.4-102.6 1.5-104.3.8-1.2 6-14.8 11.6-30.1 10.2-27.9 10.2-27.9 16-29.6 8.4-2.5 14.9-9.5 14.9-16.2 0-1.4 2.3-3.6 5.9-5.5a93.4 93.4 0 0 0 16.1-13.7c10.3-10.5 10.3-10.5 14.7-6.8 13 10.8 51.5 46.1 52.6 48.3 3 5.4 2.6 6-31.1 51.7-15.7 21.2-25 32.6-26.9 33-3.5 1-12.5-3.4-32.6-15.8a74.7 74.7 0 0 0-15-8c-.6.3-1 50.7-1 112 0 120.8.2 116.7-7.3 120.2-4.8 2.2-225.4 2.2-229.4 0zm98.7-56.6a50.8 50.8 0 0 1-25.8-24.5c-3-6.4-3.6-9-3.6-20 0-14.8 3.2-22.6 20.5-51.2 12.3-20.1 17.7-31 21.6-43 3.4-10.5 4.5-11.2 5.9-3.5 1.6 8.9 7.9 21.8 20.6 42.8 14.8 24.5 21 37 22.8 46.9a47.6 47.6 0 0 1-24.3 50 57 57 0 0 1-37.7 2.5zm4.7-17.2c2-2.5.8-5.2-6-13.7-8.2-10.1-9.3-24.1-3.5-43.1 2.6-8.3 2.6-8.4 0-5.2-9.6 12.6-15.6 31-13.3 41.5 3.5 16.5 16.4 28.1 22.8 20.5zm29.4-155.6C322 209 327.3 204 332.3 204c11 0 14.7-15.6 5-20.7-8.6-4.4-17.7 1.5-17.1 11.2.3 4.6-.5 6-6.8 13l-23.8 26.8a288 288 0 0 1-17.1 18.6c-.2-.2 1.9-5.7 4.7-12.3 9.8-22.8 17-46 20.7-67.6.8-4.7 1.5-5.3 12.5-10.6l26.6-13.6 14.8-7.8 14.1 13.1a106 106 0 0 1 14.1 14.7c0 1.5-18 50.5-19.9 53.9-.6 1.1-7 3.5-15 5.6a228 228 0 0 0-53.9 22.4c-6 3.6-11.5 6.6-12 6.6-.4 0 4.8-6.1 11.6-13.6zm96.4-85.1c-10-7.8-29.9-28.3-29.9-30.7 0-1.3 1.6-3.6 3.5-5.1 4.7-3.7 6.1-2.8 24.4 14.7 15.6 15 17 17.6 12.1 22.5-3.4 3.5-4 3.4-10.1-1.4z" style="fill:#fafafb"/><path d="M66 543.8A92.1 92.1 0 0 1 4.3 476c-3.4-15-3.2-387 .1-402.8A92 92 0 0 1 67.2 4.8c10.4-3.5 10.4-3.5 204.4-3.5 188.8 0 207 .4 205.5 4-.3.5-6.1 5.7-13 11.5-31.2 26-80.9 77.2-87.6 90.1-2.2 4.4-2.2 4.4 14.2 20 9 8.7 17.3 15.8 18.3 15.8 2.6 0 24.2-21.1 45.6-44.7 15.4-17 27.7-31.5 52-61.3 8.5-10.5 8.5-10.5 15-3.5 7.8 8.5 16.3 25.6 19.4 39 3.2 13.4 3.6 391.3.5 403.8-8.2 33-28.7 56-60.8 67.8-9.4 3.5-9.4 3.5-206 3.8C78 548 78 548 66 543.8zM387.4 473c7.5-3.5 7.3.6 7.3-120.3 0-61.2.4-111.6 1-112 .5-.2 7.3 3.4 15 8.1 20 12.4 29.1 16.8 32.6 15.9 2-.5 11.2-11.9 26.9-33 33.7-45.8 34-46.4 31.1-51.8-1.1-2.2-39.6-37.5-52.6-48.3-4.4-3.7-4.4-3.7-14.7 6.8-5.6 5.8-12.9 12-16.1 13.7-3.6 2-5.9 4-5.9 5.5 0 6.7-6.5 13.7-14.9 16.2-5.8 1.7-5.8 1.7-16 29.6a541 541 0 0 1-11.6 30.1c-1 1.7-1.5 33-1.5 104.3 0 101.9 0 101.9-4.1 105.3a23 23 0 0 1-7 4.2c-1.6.4-40.9.5-87.3.3-84.5-.4-84.5-.4-88.4-4.7-3.9-4.4-3.9-4.4-3.9-132 0-124.6.1-127.8 2.7-132 1.4-2.3 4-4.6 5.6-5a988 988 0 0 1 51-1c47.8-.3 47.8-.3 49.6-6.6 1.8-6.2 1.8-6.2 18.1-14.5 33.8-17 41-21.4 41-24.9 0-6.3 9-17.7 14-17.7 1 0 3.7-3.4 6-7.6a75 75 0 0 1 7.1-10.7c4-4.4 1.7-5.7-23.4-12.3-15-4-15-4-19.8 5.6-11.5 22.8-27.6 34.8-50.6 37.7-23.5 3-49.9-12.3-60.8-35a33.4 33.4 0 0 0-6.8-10.7c-2-.7-14.6 2-26.3 5.7-3 1-13.5 4-23.4 6.7-25.2 7-20 3.5-70.7 48.5l-33.7 30C44.7 178 42 181.5 43 185.7c.7 2.8 8.8 14.2 44.5 62.7 7 9.4 12.7 16 14.5 16.4 3.4.9 8.7-1.6 30-14.3 8.5-5 16.2-9.2 17-9.2 1.2 0 1.6 28 1.6 112.4 0 122.7-.4 115.2 7.3 119.4 4 2.2 224.6 2.2 229.4 0zm-93-59c18.1-10 28-30.5 24.3-50.1-1.9-9.8-8-22.4-22.8-46.9-12.7-21-19-34-20.6-42.8-1.4-7.7-2.5-7-5.9 3.4-3.9 12-9.3 23-21.6 43.1-17.3 28.6-20.5 36.4-20.5 51.2 0 17.8 5.4 28.5 19.7 39 8.3 6.2 14 7.7 27.7 7.3 11-.3 13.5-.9 19.7-4.3zm-46-16.5a34.3 34.3 0 0 1-9.1-33.7 87.6 87.6 0 0 1 12.7-26.6c2.5-3.2 2.5-3.1 0 5.2-6 19-4.8 33 3.4 43.1 6.8 8.5 8 11.2 6 13.7-2.7 3.2-8.7 2.5-13-1.7zm42.8-147a228 228 0 0 1 54-22.3c7.9-2 14.3-4.5 15-5.6 1.8-3.4 19.8-52.4 19.8-54 0-.7-6.3-7.3-14-14.6l-14.2-13-14.8 7.7-26.6 13.6c-11 5.3-11.7 6-12.5 10.6a306.6 306.6 0 0 1-20.7 67.6c-2.8 6.6-5 12.1-4.7 12.3.2.2 7.9-8.1 17.1-18.6l23.8-26.8c6.3-7 7-8.4 6.8-13-.6-9.7 8.5-15.6 17-11.2 9.8 5 6 20.7-5 20.7-4 0-5.9 1.4-16.8 13a580.9 580.9 0 0 0-36.1 40.3c.4 0 5.8-3 12-6.6zM397.3 160c4.9-4.9 3.5-7.5-12.1-22.5-18.3-17.5-19.7-18.4-24.4-14.7-1.9 1.5-3.5 3.8-3.5 5.1 0 3.6 32.5 34.8 36.2 34.8.6 0 2.4-1.2 3.8-2.7z" style="fill:#8B5CF6"/>  
    </svg>
    <span class="text-2xl font-bold text-primary-600 tracking-tight">vizu.ink</span>
  `
  sidebar.appendChild(logoDiv)

  // Navigation
  const navigation = [
    { name: 'Dashboard', href: '#dashboard', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"/></svg>' },
    { name: 'Generator', href: '#generator', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>' },
    { name: 'Recently Generated', href: '#recent-generations', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>' },
    { name: 'Mockup Templates', href: '#mockup-templates', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" /></svg>' }
  ]

  if (isAdmin()) {
    navigation.push({ name: 'Admin', href: '#admin', icon: '<svg class="mr-3 flex-shrink-0 h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.96-.584 1.724-1.065 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>' })
  }

  const currentHash = window.location.hash || '#dashboard'

  navigation.forEach(item => {
    const link = document.createElement('a')
    link.href = item.href
    const isActive = currentHash === item.href || (item.href !== '#dashboard' && currentHash.startsWith(item.href))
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
  userDiv.innerHTML = `
    <div class="flex items-center w-full">
      <div class="ml-3 w-full">
        <p class="text-sm font-medium text-slate-700 group-hover:text-slate-900">
          ${user?.username || 'User'}
        </p>
        <button id="logout-btn" class="text-xs font-medium text-slate-500 group-hover:text-slate-700 hover:underline mt-1">
          Sign out
        </button>
      </div>
    </div>
  `
  sidebar.appendChild(userDiv)

  userDiv.querySelector('#logout-btn').addEventListener('click', () => {
    logout()
    window.location.reload()
  })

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
      window.location.reload()
    })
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
      <svg class="w-12 h-12 mr-2" viewBox="0 0 545.3 549.3" xmlns="http://www.w3.org/2000/svg">
        <path d="M0 274.7V0h545.3v549.3H0Zm480.7 269.1c32-11.9 52.6-34.8 60.8-67.8 3.1-12.5 2.7-390.4-.5-403.8a100.4 100.4 0 0 0-19.4-39c-6.5-7-6.5-7-15 3.5a1340.7 1340.7 0 0 1-52 61.3c-21.4 23.6-43 44.7-45.6 44.7-1 0-9.3-7-18.3-15.7-16.4-15.7-16.4-15.7-14.2-20 6.7-13 56.4-64.1 87.6-90.2 6.9-5.8 12.7-11 13-11.5 1.4-3.6-16.7-4-205.5-4-194 0-194 0-204.4 3.5a88.4 88.4 0 0 0-54.4 45.9C1.6 73.5 2.3 58.9 2.1 274.7c-.1 209.9-.4 200.6 7.7 219 10 22.8 31.1 41.5 56.2 50 12 4.2 12 4.2 208.7 4 196.6-.4 196.6-.4 206-3.9zM158 473.1c-7.7-4.2-7.3 3.3-7.3-119.4 0-84.4-.4-112.4-1.6-112.4-.8 0-8.5 4.2-17 9.2-21.3 12.7-26.6 15.2-30 14.3-1.8-.4-7.5-7-14.5-16.4-35.7-48.5-43.8-60-44.5-62.7-1-4.2 1.6-7.7 13.8-18.5l33.7-30c50.7-45 45.5-41.4 70.7-48.5a1112 1112 0 0 0 23.4-6.7 95.3 95.3 0 0 1 26.3-5.7c1.1.5 4.2 5.3 6.8 10.7 11 22.7 37.3 38 60.8 35 23-2.9 39-14.9 50.6-37.7 4.8-9.6 4.8-9.5 19.8-5.6 25.1 6.6 27.5 7.9 23.4 12.3a75 75 0 0 0-7 10.7c-2.4 4.2-5.1 7.6-6 7.6-5 0-14 11.4-14 17.7 0 3.5-7.3 7.9-41 25-16.4 8.2-16.4 8.2-18.2 14.4-1.8 6.3-1.8 6.3-49.7 6.6a988 988 0 0 0-50.9 1c-1.6.4-4.2 2.7-5.6 5-2.6 4.2-2.7 7.4-2.7 132 0 127.6 0 127.6 4 132 3.8 4.3 3.8 4.3 88.3 4.7 46.4.2 85.7 0 87.3-.3a23 23 0 0 0 7-4.2c4.1-3.4 4.1-3.4 4.1-105.3 0-71.4.4-102.6 1.5-104.3.8-1.2 6-14.8 11.6-30.1 10.2-27.9 10.2-27.9 16-29.6 8.4-2.5 14.9-9.5 14.9-16.2 0-1.4 2.3-3.6 5.9-5.5a93.4 93.4 0 0 0 16.1-13.7c10.3-10.5 10.3-10.5 14.7-6.8 13 10.8 51.5 46.1 52.6 48.3 3 5.4 2.6 6-31.1 51.7-15.7 21.2-25 32.6-26.9 33-3.5 1-12.5-3.4-32.6-15.8a74.7 74.7 0 0 0-15-8c-.6.3-1 50.7-1 112 0 120.8.2 116.7-7.3 120.2-4.8 2.2-225.4 2.2-229.4 0zm98.7-56.6a50.8 50.8 0 0 1-25.8-24.5c-3-6.4-3.6-9-3.6-20 0-14.8 3.2-22.6 20.5-51.2 12.3-20.1 17.7-31 21.6-43 3.4-10.5 4.5-11.2 5.9-3.5 1.6 8.9 7.9 21.8 20.6 42.8 14.8 24.5 21 37 22.8 46.9a47.6 47.6 0 0 1-24.3 50 57 57 0 0 1-37.7 2.5zm4.7-17.2c2-2.5.8-5.2-6-13.7-8.2-10.1-9.3-24.1-3.5-43.1 2.6-8.3 2.6-8.4 0-5.2-9.6 12.6-15.6 31-13.3 41.5 3.5 16.5 16.4 28.1 22.8 20.5zm29.4-155.6C322 209 327.3 204 332.3 204c11 0 14.7-15.6 5-20.7-8.6-4.4-17.7 1.5-17.1 11.2.3 4.6-.5 6-6.8 13l-23.8 26.8a288 288 0 0 1-17.1 18.6c-.2-.2 1.9-5.7 4.7-12.3 9.8-22.8 17-46 20.7-67.6.8-4.7 1.5-5.3 12.5-10.6l26.6-13.6 14.8-7.8 14.1 13.1a106 106 0 0 1 14.1 14.7c0 1.5-18 50.5-19.9 53.9-.6 1.1-7 3.5-15 5.6a228 228 0 0 0-53.9 22.4c-6 3.6-11.5 6.6-12 6.6-.4 0 4.8-6.1 11.6-13.6zm96.4-85.1c-10-7.8-29.9-28.3-29.9-30.7 0-1.3 1.6-3.6 3.5-5.1 4.7-3.7 6.1-2.8 24.4 14.7 15.6 15 17 17.6 12.1 22.5-3.4 3.5-4 3.4-10.1-1.4z" style="fill:#fafafb"/><path d="M66 543.8A92.1 92.1 0 0 1 4.3 476c-3.4-15-3.2-387 .1-402.8A92 92 0 0 1 67.2 4.8c10.4-3.5 10.4-3.5 204.4-3.5 188.8 0 207 .4 205.5 4-.3.5-6.1 5.7-13 11.5-31.2 26-80.9 77.2-87.6 90.1-2.2 4.4-2.2 4.4 14.2 20 9 8.7 17.3 15.8 18.3 15.8 2.6 0 24.2-21.1 45.6-44.7 15.4-17 27.7-31.5 52-61.3 8.5-10.5 8.5-10.5 15-3.5 7.8 8.5 16.3 25.6 19.4 39 3.2 13.4 3.6 391.3.5 403.8-8.2 33-28.7 56-60.8 67.8-9.4 3.5-9.4 3.5-206 3.8C78 548 78 548 66 543.8zM387.4 473c7.5-3.5 7.3.6 7.3-120.3 0-61.2.4-111.6 1-112 .5-.2 7.3 3.4 15 8.1 20 12.4 29.1 16.8 32.6 15.9 2-.5 11.2-11.9 26.9-33 33.7-45.8 34-46.4 31.1-51.8-1.1-2.2-39.6-37.5-52.6-48.3-4.4-3.7-4.4-3.7-14.7 6.8-5.6 5.8-12.9 12-16.1 13.7-3.6 2-5.9 4-5.9 5.5 0 6.7-6.5 13.7-14.9 16.2-5.8 1.7-5.8 1.7-16 29.6a541 541 0 0 1-11.6 30.1c-1 1.7-1.5 33-1.5 104.3 0 101.9 0 101.9-4.1 105.3a23 23 0 0 1-7 4.2c-1.6.4-40.9.5-87.3.3-84.5-.4-84.5-.4-88.4-4.7-3.9-4.4-3.9-4.4-3.9-132 0-124.6.1-127.8 2.7-132 1.4-2.3 4-4.6 5.6-5a988 988 0 0 1 51-1c47.8-.3 47.8-.3 49.6-6.6 1.8-6.2 1.8-6.2 18.1-14.5 33.8-17 41-21.4 41-24.9 0-6.3 9-17.7 14-17.7 1 0 3.7-3.4 6-7.6a75 75 0 0 1 7.1-10.7c4-4.4 1.7-5.7-23.4-12.3-15-4-15-4-19.8 5.6-11.5 22.8-27.6 34.8-50.6 37.7-23.5 3-49.9-12.3-60.8-35a33.4 33.4 0 0 0-6.8-10.7c-2-.7-14.6 2-26.3 5.7-3 1-13.5 4-23.4 6.7-25.2 7-20 3.5-70.7 48.5l-33.7 30C44.7 178 42 181.5 43 185.7c.7 2.8 8.8 14.2 44.5 62.7 7 9.4 12.7 16 14.5 16.4 3.4.9 8.7-1.6 30-14.3 8.5-5 16.2-9.2 17-9.2 1.2 0 1.6 28 1.6 112.4 0 122.7-.4 115.2 7.3 119.4 4 2.2 224.6 2.2 229.4 0zm-93-59c18.1-10 28-30.5 24.3-50.1-1.9-9.8-8-22.4-22.8-46.9-12.7-21-19-34-20.6-42.8-1.4-7.7-2.5-7-5.9 3.4-3.9 12-9.3 23-21.6 43.1-17.3 28.6-20.5 36.4-20.5 51.2 0 17.8 5.4 28.5 19.7 39 8.3 6.2 14 7.7 27.7 7.3 11-.3 13.5-.9 19.7-4.3zm-46-16.5a34.3 34.3 0 0 1-9.1-33.7 87.6 87.6 0 0 1 12.7-26.6c2.5-3.2 2.5-3.1 0 5.2-6 19-4.8 33 3.4 43.1 6.8 8.5 8 11.2 6 13.7-2.7 3.2-8.7 2.5-13-1.7zm42.8-147a228 228 0 0 1 54-22.3c7.9-2 14.3-4.5 15-5.6 1.8-3.4 19.8-52.4 19.8-54 0-.7-6.3-7.3-14-14.6l-14.2-13-14.8 7.7-26.6 13.6c-11 5.3-11.7 6-12.5 10.6a306.6 306.6 0 0 1-20.7 67.6c-2.8 6.6-5 12.1-4.7 12.3.2.2 7.9-8.1 17.1-18.6l23.8-26.8c6.3-7 7-8.4 6.8-13-.6-9.7 8.5-15.6 17-11.2 9.8 5 6 20.7-5 20.7-4 0-5.9 1.4-16.8 13a580.9 580.9 0 0 0-36.1 40.3c.4 0 5.8-3 12-6.6zM397.3 160c4.9-4.9 3.5-7.5-12.1-22.5-18.3-17.5-19.7-18.4-24.4-14.7-1.9 1.5-3.5 3.8-3.5 5.1 0 3.6 32.5 34.8 36.2 34.8.6 0 2.4-1.2 3.8-2.7z" style="fill:#8B5CF6"/>  
      </svg>
      <span class="text-2xl font-bold text-primary-600 tracking-tight">vizu.ink</span>
    </div>
    <button id="mobile-menu-btn" class="p-2 rounded-md text-slate-400 hover:text-slate-500 hover:bg-slate-100">
      <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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

  if (content instanceof Node) {
    main.appendChild(content)
  } else if (typeof content === 'string') {
    main.innerHTML = content
  }

  mainWrapper.appendChild(main)
  container.appendChild(mainWrapper)

  // Update active state on hash change (Defined here to access mobileSidebar)
  const updateSidebar = () => {
    const currentHash = window.location.hash || '#dashboard'

    // Update both desktop and mobile sidebars
    const allNavLists = [navList, mobileSidebar.querySelector('nav')]

    allNavLists.forEach(nav => {
      if (!nav) return
      const links = nav.querySelectorAll('a')

      links.forEach(link => {
        const href = link.getAttribute('href')
        const isActive = currentHash === href || (href !== '#dashboard' && currentHash.startsWith(href))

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
  // Initial update
  updateSidebar()

  return container
}
