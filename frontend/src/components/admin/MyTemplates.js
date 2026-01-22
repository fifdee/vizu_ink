/*
 * Mockup List component for admin users.
 */
import { getAllMockups, deleteMockup, createTemplate, approveMockup, rejectMockup } from '../../services/mockupApi.js'
import api from '../../services/api.js'
import { showToast } from '../../utils/toast.js'
import { showConfirm } from '../../utils/confirm.js'

import { isAdmin } from '../../services/auth.js'

export const MyTemplates = () => {
  const container = document.createElement('div')
  container.className = 'w-full px-4 sm:px-6 lg:px-8 py-8 h-full overflow-y-auto'

  // Header
  const header = document.createElement('div')
  header.className = 'flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4'

  const titleGroup = document.createElement('div')
  titleGroup.innerHTML = `
    <h1 class="text-2xl font-bold text-gray-900">Mockup Templates</h1>
    <p class="text-sm text-gray-500 mt-1">Manage your templates</p>
  `

  const createBtn = document.createElement('button')
  createBtn.className = 'btn-primary flex items-center space-x-2'
  createBtn.innerHTML = `
    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
    </svg>
    <span>Create Template</span>
  `
  createBtn.onclick = (e) => createNewMockup(createBtn, e)

  header.appendChild(titleGroup)
  header.appendChild(createBtn)

  // Grid
  const mockupsGrid = document.createElement('div')
  mockupsGrid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6'

  const loading = document.createElement('div')
  loading.className = 'col-span-full flex justify-center py-12'
  loading.innerHTML = `
    <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
  `
  mockupsGrid.appendChild(loading)

  const loadMoreBtn = document.createElement('div')
  loadMoreBtn.className = 'col-span-full text-center py-8 hidden'
  loadMoreBtn.innerHTML = `<button class="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50">Load More Templates</button>`

  let nextPageUrl = null

  loadMoreBtn.querySelector('button').onclick = async () => {
    if (nextPageUrl) {
      const btn = loadMoreBtn.querySelector('button')
      const originalContent = btn.innerHTML
      btn.disabled = true
      btn.innerHTML = `<div class="flex items-center justify-center"><div class="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-600 mr-2"></div> Loading...</div>`

      await loadMockups(mockupsGrid, nextPageUrl, false)

      btn.disabled = false
      btn.innerHTML = originalContent
    }
  }

  loadMockups(mockupsGrid, null, true, (next) => {
    nextPageUrl = next
    if (next) {
      loadMoreBtn.classList.remove('hidden')
      mockupsGrid.appendChild(loadMoreBtn)
    } else {
      loadMoreBtn.classList.add('hidden')
    }
  })

  container.appendChild(header)
  container.appendChild(mockupsGrid)

  return container
}

async function loadMockups(grid, url = null, reset = true, onNextPage = null) {
  try {
    // If reset, clear grid but keep loading spinner if it was there (or re-add it)
    if (reset) {
      grid.innerHTML = ''
      const loading = document.createElement('div')
      loading.className = 'col-span-full flex justify-center py-12'
      loading.innerHTML = `<div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>`
      grid.appendChild(loading)
    }

    const mockups = await getAllMockups(url ? { url } : {}) // Pass URL if exists, otherwise empty params

    if (reset) {
      grid.innerHTML = ''
    } else {
      // Remove load more button temporarily if it's inside grid (it is)
      const btn = grid.querySelector('.col-span-full.text-center.py-8')
      if (btn) btn.remove()
    }

    if (mockups.results.length === 0 && reset) {
      const emptyState = document.createElement('div')
      emptyState.className = 'col-span-full text-center py-16 bg-white rounded-lg border border-dashed border-gray-300'
      emptyState.innerHTML = `
        <svg class="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        <h3 class="mt-2 text-sm font-medium text-gray-900">No templates</h3>
        <p class="mt-1 text-sm text-gray-500">Get started by creating a new mockup template.</p>
        <div class="mt-6">
            <button id="empty-create-btn" class="btn-primary">
                Create Template
            </button>
        </div>
      `
      grid.appendChild(emptyState)

      const emptyCreateBtn = emptyState.querySelector('#empty-create-btn')
      if (emptyCreateBtn) {
        emptyCreateBtn.onclick = (e) => createNewMockup(emptyCreateBtn, e)
      }
      if (onNextPage) onNextPage(null)
      return
    }

    mockups.results.forEach(mockup => {
      const card = createMockupCard(mockup)
      grid.appendChild(card)
    })

    if (onNextPage) {
      // Ensure relative path if needed, remove host AND /api prefix (axios adds baseURL)
      let next = mockups.next
      if (next) {
        next = next.replace('http://localhost:8000', '')
        // Remove /api prefix since axios baseURL already includes it
        if (next.startsWith('/api/')) {
          next = next.substring(4) // Remove '/api'
        }
      }
      onNextPage(next)
    }

  } catch (error) {
    if (reset) grid.innerHTML = ''
    const errorDiv = document.createElement('div')
    errorDiv.className = 'col-span-full bg-red-50 border border-red-200 rounded-md p-4 text-center text-red-600'
    errorDiv.textContent = `Failed to load mockups: ${error.message}`
    grid.appendChild(errorDiv)
  }
}

async function createNewMockup(btnElement, e) {
  const originalContent = btnElement.innerHTML
  try {
    btnElement.disabled = true
    btnElement.innerHTML = `<div class="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div> Creating...`

    const response = await createTemplate({
      tags: [],
      config_json: '{}',
      is_public: true
    })

    window.location.hash = `#mockup-templates/edit/${response.id}`
  } catch (error) {
    console.error('Failed to create template:', error)
    showToast('Failed to create template. Please try again.', 'error', 3000, e ? { x: e.clientX, y: e.clientY } : {})
    btnElement.disabled = false
    btnElement.innerHTML = originalContent
  }
}

function createMockupCard(mockup) {
  const card = document.createElement('div')
  card.className = 'group bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col relative hover:z-10'

  const imgContainer = document.createElement('div')
  imgContainer.className = 'relative bg-gray-100 overflow-hidden w-full pt-[100%] rounded-t-xl'

  const img = document.createElement('img')
  const imgSrc = mockup.thumbnail || mockup.base_image_url

  // Check if Draft (no image or no mask)
  let isDraft = false
  if (!mockup.base_image_url) {
    isDraft = true
  } else {
    try {
      // Check layers for config
      let config = {}
      if (mockup.layers && mockup.layers.length > 0) {
        config = mockup.layers[0].config_json || {}
      } else {
        // Fallback for legacy or direct config (though model doesn't have it anymore, API might not send it)
        config = mockup.config_json || {}
      }

      if (typeof config === 'string') {
        config = JSON.parse(config)
      }

      if (!config.mask || !config.mask.points || config.mask.points.length === 0) {
        isDraft = true
      }
    } catch (e) {
      console.warn('Error parsing config for draft check:', e)
      isDraft = true
    }
  }

  if (imgSrc) {
    // Spinner
    const spinner = document.createElement('div')
    spinner.className = 'absolute inset-0 flex items-center justify-center z-0'
    spinner.innerHTML = '<div class="animate-spin rounded-full h-8 w-8 border-4 border-gray-200 border-t-primary-600"></div>'
    imgContainer.appendChild(spinner)

    img.src = imgSrc
    img.alt = `Mockup ${mockup.id}`
    img.crossOrigin = 'anonymous'
    img.className = 'absolute inset-0 w-full h-full object-contain opacity-0 transition-opacity duration-300 z-10'
    img.onload = () => {
      img.classList.remove('opacity-0')
      spinner.classList.add('hidden')
    }
    img.onerror = () => {
      spinner.classList.add('hidden')
    }
    imgContainer.appendChild(img)

    if (mockup.preview_thumbnail_url) {
      const hoverImg = document.createElement('img')
      hoverImg.src = mockup.preview_thumbnail_url
      hoverImg.alt = `Mockup ${mockup.id} Preview`
      hoverImg.crossOrigin = 'anonymous'
      hoverImg.className = 'absolute inset-0 w-full h-full object-contain opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-10'
      imgContainer.appendChild(hoverImg)
    }
  } else {
    const placeholder = document.createElement('div')
    placeholder.className = 'absolute inset-0 flex flex-col items-center justify-center bg-gray-50 text-gray-300'
    placeholder.innerHTML = `
        <svg class="w-16 h-16 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
        <span class="text-sm font-medium text-gray-400">No Image</span>
    `
    imgContainer.appendChild(placeholder)
  }

  if (isDraft) {
    const draftOverlay = document.createElement('div')
    draftOverlay.className = 'absolute inset-0 flex items-center justify-center bg-gray-900/10 z-20 pointer-events-none'
    draftOverlay.innerHTML = `
        <div class="bg-yellow-100 text-yellow-800 text-xs font-bold px-3 py-1 rounded-full shadow-sm border border-yellow-200 uppercase tracking-wide">
            Draft
        </div>
    `
    imgContainer.appendChild(draftOverlay)
  }

  const badge = document.createElement('span')
  badge.className = `absolute top-2 right-2 px-2 py-1 text-xs font-medium rounded-full shadow-sm z-20 ${mockup.is_public ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
    }`
  badge.textContent = mockup.is_public ? 'Public' : 'Private'

  const statusBadge = document.createElement('span')
  let statusColor = 'bg-gray-100 text-gray-800'
  let statusText = mockup.status || 'Pending'

  if (mockup.status === 'approved') statusColor = 'bg-green-100 text-green-800'
  if (mockup.status === 'rejected') statusColor = 'bg-red-100 text-red-800'
  if (mockup.status === 'pending') {
    statusColor = 'bg-yellow-100 text-yellow-800'
    statusText = 'Pending approval'
  }

  statusBadge.className = `absolute top-2 left-2 px-2 py-1 text-xs font-medium rounded-full shadow-sm z-20 ${statusColor}`
  // Capitalize first letter if it's not our custom string (which is already capitalized)
  if (mockup.status !== 'pending') {
    statusText = statusText.charAt(0).toUpperCase() + statusText.slice(1)
  }
  statusBadge.textContent = statusText

  imgContainer.appendChild(badge)
  if (mockup.is_public) {
    imgContainer.appendChild(statusBadge)
  }

  const content = document.createElement('div')
  content.className = 'p-4'

  const header = document.createElement('div')
  header.className = 'flex justify-between items-start mb-2'

  // Removed name/ID label as requested

  const meta = document.createElement('div')
  meta.className = 'flex items-center text-xs text-gray-500 mb-4 space-x-2'
  meta.innerHTML = `
    <span>By ${mockup.creator_username}</span>
    <span>•</span>
    <span>${new Date(mockup.created_at || Date.now()).toLocaleDateString()}</span>
  `

  const actions = document.createElement('div')
  actions.className = 'flex space-x-2 pt-2 border-t border-gray-100'

  const editBtn = document.createElement('button')
  editBtn.className = 'flex-1 btn-secondary text-xs py-1.5 flex items-center justify-center'
  editBtn.innerHTML = `
    <svg class="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
    Edit
  `

  const deleteBtn = document.createElement('button')
  deleteBtn.className = 'flex-1 bg-red-50 text-red-600 hover:bg-red-200 rounded text-xs py-1.5 flex items-center justify-center ml-2 transition-colors'
  deleteBtn.innerHTML = `
    <svg class="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
    Delete
  `
  const isLocked = mockup.status === 'approved' && !isAdmin()

  if (isLocked) {
    const createTooltipWrapper = (btn, text) => {
      const wrapper = document.createElement('div')
      wrapper.className = 'relative group/btn flex-1'

      btn.disabled = true
      btn.classList.add('opacity-50', 'cursor-not-allowed', 'w-full')
      btn.classList.remove('ml-2', 'flex-1') // Remove layout classes that might conflict

      const tooltip = document.createElement('div')
      tooltip.className = 'absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-1.5 bg-gray-900 text-white text-xs font-medium rounded-lg shadow-xl opacity-0 group-hover/btn:opacity-100 transition-all duration-200 pointer-events-none whitespace-nowrap z-50 translate-y-2 group-hover/btn:translate-y-0'
      tooltip.textContent = text

      // Arrow
      const arrow = document.createElement('div')
      arrow.className = 'absolute top-full left-1/2 transform -translate-x-1/2 -mt-1 border-4 border-transparent border-t-gray-900'
      tooltip.appendChild(arrow)

      wrapper.appendChild(btn)
      wrapper.appendChild(tooltip)
      return wrapper
    }

    actions.appendChild(createTooltipWrapper(editBtn, 'Approved templates cannot be edited'))
    actions.appendChild(createTooltipWrapper(deleteBtn, 'Approved templates cannot be deleted'))

  } else {
    editBtn.onclick = () => window.location.hash = `#mockup-templates/edit/${mockup.id}`

    deleteBtn.onclick = async (e) => {
      if (await showConfirm('Are you sure you want to delete this template? This action cannot be undone.', 'Delete Template', 'Delete')) {
        // Optimistic UI: Hide immediately
        card.style.display = 'none'

        // Background delete
        deleteMockup(mockup.id)
          .then(() => {
            // Success: Remove from DOM permanently
            card.remove()
          })
          .catch((error) => {
            // Failure: Restore UI
            card.style.display = ''
            showToast('Deletion error: ' + error.message, 'error', 3000, { x: e.clientX, y: e.clientY })
          })
      }
    }
    actions.appendChild(editBtn)
    actions.appendChild(deleteBtn)
  }

  // Admin Approve/Reject Buttons (Always available if pending/draft/etc for admins)
  if (isAdmin() && mockup.status !== 'approved') {
    const adminActions = document.createElement('div')
    adminActions.className = 'flex space-x-2 mt-2'

    // Approve Button
    const approveBtn = document.createElement('button')
    approveBtn.className = 'flex-1 bg-green-50 text-green-700 hover:bg-green-100 rounded text-xs py-1.5 flex items-center justify-center transition-colors'
    approveBtn.innerHTML = `
      <svg class="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" /></svg>
      Approve
    `
    approveBtn.onclick = async (e) => {
      try {
        await approveMockup(mockup.id)
        mockup.status = 'approved'

        // Update Status Badge
        const statusBadge = card.querySelector('.absolute.top-2.left-2')
        if (statusBadge) {
          statusBadge.className = 'absolute top-2 left-2 px-2 py-1 text-xs font-medium rounded-full shadow-sm z-20 bg-green-100 text-green-800'
          statusBadge.textContent = 'Approved'
        }

        // Remove Buttons
        adminActions.remove()
        showToast('Template approved!', 'success', 3000, { x: e.clientX, y: e.clientY })
      } catch (err) {
        console.error('Approval failed', err)
        showToast('Failed to approve template', 'error', 3000, { x: e.clientX, y: e.clientY })
      }
    }

    // Reject Button
    const rejectBtn = document.createElement('button')
    rejectBtn.className = 'flex-1 bg-red-50 text-red-600 hover:bg-red-100 rounded text-xs py-1.5 flex items-center justify-center transition-colors'
    rejectBtn.innerHTML = `
      <svg class="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
      Reject
    `
    rejectBtn.onclick = async (e) => {
      if (await showConfirm('Are you sure you want to reject this template? It will be hidden from the admin list.', 'Reject Template', 'Reject')) {
        try {
          await rejectMockup(mockup.id)
          mockup.status = 'rejected'
          // Remove card from view
          card.remove()
          showToast('Template rejected', 'warning', 3000, { x: e.clientX, y: e.clientY })
        } catch (err) {
          console.error('Rejection failed', err)
          showToast('Failed to reject template', 'error', 3000, { x: e.clientX, y: e.clientY })
        }
      }
    }

    adminActions.appendChild(approveBtn)
    adminActions.appendChild(rejectBtn)
    content.appendChild(adminActions)
  }


  content.appendChild(header)
  content.appendChild(meta)
  content.appendChild(actions)

  card.appendChild(imgContainer)
  card.appendChild(content)

  return card
}
