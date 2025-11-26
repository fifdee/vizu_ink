/*
Dashboard component showing public mockups.
*/
import { getPublicMockups } from '../../services/mockupApi.js'

export const Dashboard = () => {
  const container = document.createElement('div')
  container.className = 'h-full overflow-y-auto space-y-8'

  // Hero Section
  const hero = document.createElement('div')
  hero.className = 'bg-white border-b border-slate-200 px-8 py-12'
  hero.innerHTML = `
    <div class="max-w-3xl">
        <h1 class="text-4xl font-bold text-slate-900 mb-4 tracking-tight">Welcome to vizu.ink</h1>
        <p class="text-lg text-slate-600 mb-8">Create stunning product mockups in seconds. Choose a template below to get started.</p>
        <a href="#generator" class="btn-primary text-base px-6 py-3 shadow-lg shadow-primary-500/20">
            Start Generating
        </a>
    </div>
  `
  container.appendChild(hero)

  // Content Section
  const content = document.createElement('div')
  content.className = 'px-8 pb-12'

  const sectionHeader = document.createElement('div')
  sectionHeader.className = 'flex items-center justify-between mb-6'
  sectionHeader.innerHTML = `
    <h2 class="text-xl font-semibold text-slate-900">Featured Templates</h2>
    <div class="flex space-x-2">
        <select class="input-field w-auto">
            <option>Newest First</option>
            <option>Popular</option>
        </select>
    </div>
  `
  content.appendChild(sectionHeader)

  const mockupsGrid = document.createElement('div')
  mockupsGrid.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6'

  const loading = document.createElement('div')
  loading.className = 'col-span-full flex justify-center py-12'
  loading.innerHTML = `
    <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
  `
  mockupsGrid.appendChild(loading)

  content.appendChild(mockupsGrid)
  container.appendChild(content)

  loadMockups(mockupsGrid)

  return container
}

async function loadMockups(grid) {
  try {
    const mockups = await getPublicMockups()

    // Filter out drafts (incomplete mockups)
    const results = (mockups.results || mockups).filter(m => m.base_image_url && m.mask_image)

    grid.innerHTML = ''

    if (results.length === 0) {
      const emptyState = document.createElement('div')
      emptyState.className = 'col-span-full text-center py-16 bg-white rounded-xl border border-slate-200 border-dashed'
      emptyState.innerHTML = `
        <svg class="mx-auto h-12 w-12 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        <h3 class="mt-2 text-sm font-medium text-slate-900">No templates found</h3>
        <p class="mt-1 text-sm text-slate-500">Check back later for new mockups.</p>
      `
      grid.appendChild(emptyState)
      return
    }


    results.forEach(mockup => {
      const card = createMockupCard(mockup)
      grid.appendChild(card)
    })
  } catch (error) {
    grid.innerHTML = ''
    const errorDiv = document.createElement('div')
    errorDiv.className = 'col-span-full text-center py-12 text-red-600 bg-red-50 rounded-xl border border-red-100'
    errorDiv.textContent = 'Error loading mockups. Please try again.'
    grid.appendChild(errorDiv)
  }
}

function createMockupCard(mockup) {
  const card = document.createElement('div')
  card.className = 'group bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col'

  card.innerHTML = `
    <div class="relative bg-slate-100 overflow-hidden w-full pt-[100%]">
        <div class="absolute inset-0 flex items-center justify-center z-0">
            <div class="animate-spin rounded-full h-8 w-8 border-4 border-slate-200 border-t-primary-600"></div>
        </div>
        <img src="${mockup.thumbnail || mockup.base_image_url}" 
             alt="${mockup.name}" 
             class="absolute inset-0 w-full h-full object-contain z-10 opacity-0 transition-opacity duration-300"
             onload="this.classList.remove('opacity-0'); this.previousElementSibling.classList.add('hidden')" 
             onerror="this.previousElementSibling.classList.add('hidden')" />
        
        <!-- Preview Thumbnail (Hover) -->
        <img src="${mockup.preview_thumbnail || '/images/placeholder.webp'}" class="absolute inset-0 w-full h-full object-contain opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none z-20" />

        <div class="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end p-4 z-30">
            <a href="#generator" class="w-full btn-primary bg-white text-slate-900 hover:bg-slate-50 border-none shadow-lg">
                Use Template
            </a>
        </div>
    </div>
    <div class="p-4 flex-1 flex flex-col">
        <div class="flex items-start justify-between mb-2">
            <h3 class="text-base font-semibold text-slate-900 line-clamp-1" title="${mockup.name}">${mockup.name}</h3>
        </div>
        <div class="flex flex-wrap gap-1 mb-3">
            ${(mockup.tags || []).slice(0, 3).map(tag => `
                <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-800">
                    ${tag}
                </span>
            `).join('')}
        </div>
        <div class="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>By ${mockup.creator_username}</span>
            <span>${new Date(mockup.created_at).toLocaleDateString()}</span>
        </div>
    </div>
  `

  return card
}
