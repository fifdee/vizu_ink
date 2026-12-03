import { loadImage } from '../../utils/images.js'
import { fitImageToArea } from '../../utils/geometry.js'
/*
 * Mockup Editor component for admin users.
 */
import { getMockupDetail, updateMockup, getUploadUrl } from '../../services/mockupApi.js'
import { MaskEditor } from '../editor/MaskEditor/index.js'
import { showToast } from '../../utils/toast.js'
import { renderMockup } from '../../services/mockupRenderer.js'
import { getUserRole, isAdmin } from '../../services/auth.js'

// API base URL for production/development
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

export const MockupEditor = ({ mockupId, searchParams }) => {
  const container = document.createElement('div')
  container.className = 'w-full px-4 sm:px-6 lg:px-8 py-8 h-full overflow-y-auto' // Wider layout

  // ... (Header code remains same, skipping for brevity in replacement if possible, but need to be precise)
  // Actually, I should target specific blocks.

  // Let's do multiple replacements if needed or one big one if contiguous.
  // The container definition is at the top. The buttons are further down.
  // I will split this into two edits or use multi_replace if supported (I have multi_replace).

  // Wait, I should use multi_replace_file_content for non-contiguous edits.
  // But I am using replace_file_content here. I will do it in steps.
  // First, widen the container.


  // Header
  const header = document.createElement('div')
  header.className = 'mb-8'
  header.innerHTML = `
    <div class="flex items-center space-x-4 mb-4">
        <button id="back-btn" class="text-gray-500 hover:text-gray-700 transition-colors">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
        </button>
        <h1 class="text-2xl font-bold text-gray-900">Edit Template</h1>
    </div>
    <p class="text-gray-500 ml-10">Changes are saved automatically.</p>
  `
  header.querySelector('#back-btn').onclick = () => window.location.hash = '#mockup-templates'
  container.appendChild(header)

  const card = document.createElement('div')
  card.className = 'bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mb-8'

  const loadingDiv = document.createElement('div')
  loadingDiv.className = 'flex justify-center py-20'
  loadingDiv.innerHTML = '<div class="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600"></div>'
  card.appendChild(loadingDiv)

  loadMockup(mockupId, card, searchParams)

  container.appendChild(card)
  return container
}

async function loadMockup(mockupId, card, searchParams) {
  try {
    const mockup = await getMockupDetail(mockupId)
    renderEditor(card, mockup, searchParams)
  } catch (error) {
    card.innerHTML = ''
    const errorDiv = document.createElement('div')
    errorDiv.className = 'p-8 text-center text-red-600'
    errorDiv.textContent = `Error while loading mockup: ${error.message}`
    card.appendChild(errorDiv)
  }
}

function renderEditor(card, mockup, searchParams) {
  card.innerHTML = ''

  const form = document.createElement('div') // Changed to div as we don't submit
  form.className = 'p-6 space-y-8'

  const hasMask = mockup.layers && mockup.layers.length > 0 && (mockup.layers[0].mask_image_url || mockup.layers[0].mask_image)

  // 1. Image Section (Moved to top)
  const imageSection = document.createElement('div')
  imageSection.className = 'space-y-6'
  imageSection.innerHTML = `
    <h2 class="text-lg font-semibold text-gray-900 border-b border-gray-100 pb-2">1. Base Image & Mask</h2>
    <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">Base Image</label>
        <div class="relative group max-w-2xl mx-auto">
            <div class="relative rounded-lg overflow-hidden border border-gray-200 bg-gray-50 aspect-video flex items-center justify-center" id="image-preview-container">
                <img src="${mockup.base_image_url || ''}" crossorigin="anonymous" alt="Mockup ${mockup.id}" class="max-h-full max-w-full object-contain object-center w-full h-full absolute inset-0 ${!mockup.base_image_url ? 'hidden' : ''}" id="current-image" />
                <div id="empty-state" class="${mockup.base_image_url ? 'hidden' : ''} text-center p-8">
                    <svg class="mx-auto h-12 w-12 text-gray-400" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                        <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    <p class="mt-1 text-sm text-gray-500">Upload a base image to start</p>
                </div>
                <canvas id="preview-mask-overlay" class="absolute inset-0 w-full h-full pointer-events-none"></canvas>
                
                <div class="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-40 transition-all duration-200 flex flex-col items-center justify-center" id="image-overlay">
                    
                    <!-- State 1: Image Selected (Default View) -->
                    <div id="selected-actions" class="${!mockup.base_image_url ? 'hidden' : 'flex flex-col items-center space-y-4 opacity-0 group-hover:opacity-100 transition-opacity duration-200'}">
                        <button type="button" id="configure-mask-btn" class="bg-primary-600 text-white px-6 py-3 rounded-xl shadow-lg font-bold text-lg hover:bg-primary-700 flex items-center space-x-2 transform transition-transform hover:scale-105">
                            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                            <span>Configure Mask</span>
                        </button>
                        
                        <button type="button" id="change-image-btn" class="bg-white/90 backdrop-blur-sm text-gray-700 px-4 py-2 rounded-lg shadow-md text-sm font-medium hover:bg-white flex items-center space-x-2 transition-colors">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                            <span>Change Image</span>
                        </button>
                    </div>

                    <!-- State 2: Change Image / No Image -->
                    <div id="change-options" class="flex flex-col items-center space-y-4 opacity-0 group-hover:opacity-100 transition-opacity duration-200 ${mockup.base_image_url ? 'hidden' : ''}">
                        <label for="base_image" class="cursor-pointer transform transition-transform hover:scale-105 w-56 block">
                            <div class="bg-white text-gray-900 px-4 py-2 rounded-lg shadow-lg font-medium hover:bg-gray-50 flex items-center justify-center space-x-2 w-full">
                                <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                                <span>Select local image</span>
                            </div>
                            <input id="base_image" name="base_image" type="file" class="sr-only" accept="image/*">
                        </label>
                        
                        <button type="button" id="generate-ai-btn" class="transform transition-transform hover:scale-105 w-56 block">
                            <div class="bg-purple-600 text-white px-4 py-2 rounded-lg shadow-lg font-medium hover:bg-purple-700 flex items-center justify-center space-x-2 w-full">
                                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
                                <span>Generate with AI</span>
                            </div>
                        </button>
                        
                        <button type="button" id="cancel-change-btn" class="${!mockup.base_image_url ? 'hidden' : ''} mt-2 bg-gray-800/50 text-white p-2 rounded-full hover:bg-gray-800/70 transition-colors" title="Cancel">
                            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                        </button>
                    </div>
                </div>
            </div>
            <div id="upload-status" class="mt-2 text-sm text-center font-medium hidden"></div>
            <div id="mask-warning" class="mt-4 p-4 bg-yellow-50 border border-yellow-200 rounded-md flex items-start ${!mockup.base_image_url || hasMask ? 'hidden' : ''}">
                <svg class="w-5 h-5 text-yellow-400 mt-0.5 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <div>
                    <h4 class="text-sm font-medium text-yellow-800">Mask Configuration Required</h4>
                    <p class="text-sm text-yellow-700 mt-1">This template is currently a draft. You must configure the mask area to make it available in the generator.</p>
                </div>
            </div>
        </div>
    </div>
  `
  form.appendChild(imageSection)

  // 2. Additional Info Section (Renamed and moved down)
  const basicInfo = document.createElement('div')
  basicInfo.className = 'space-y-6'

  // Format tags for display
  const tagsString = Array.isArray(mockup.tags) ? mockup.tags.join(', ') : ''

  const role = getUserRole()
  // Free and Community users must keep templates public
  const isFreeOrCommunityUser = role === 'free' || role === 'user_free' || role === 'community'
  const isLocked = mockup.status === 'approved' && !isAdmin()

  let publicCheckboxHtml = ''
  if (isFreeOrCommunityUser) {
    publicCheckboxHtml = `
            <div class="flex items-center h-10">
                <input type="checkbox" id="is_public" checked disabled class="h-4 w-4 text-gray-400 border-gray-300 rounded cursor-not-allowed" />
                <label class="ml-2 block text-sm text-gray-500">Public (${role === 'community' ? 'Community' : 'Free'} plan requires public templates)</label>
                <svg class="w-4 h-4 text-gray-400 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" title="Upgrade to PRO plan to create private templates"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
            </div>
    `
  } else {
    publicCheckboxHtml = `
            <div class="flex items-center h-10">
                <input type="checkbox" id="is_public" ${mockup.is_public ? 'checked' : ''} ${isLocked ? 'disabled' : ''} class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded accent-primary-600" />
                <label for="is_public" class="ml-2 block text-sm text-gray-900">Public (visible to everyone)</label>
            </div>
    `
  }

  basicInfo.innerHTML = `
    <h2 class="text-lg font-semibold text-gray-900 border-b border-gray-100 pb-2">2. Additional Information</h2>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-2">Visibility</label>
          ${publicCheckboxHtml}
        </div>
        <div class="col-span-full hidden">
          <label class="block text-sm font-medium text-gray-700 mb-2">Tags (comma separated)</label>
          <div class="flex gap-2">
            <input type="text" id="tags" class="input-field flex-1" value="${tagsString}" placeholder="e.g. t-shirt, summer, cotton" ${isLocked ? 'disabled' : ''} />
          </div>
        </div>
      </div>
  `

  form.appendChild(basicInfo)

  if (isLocked) {
    // Disable other inputs
    form.querySelectorAll('input, button').forEach(el => {
      if (el.id !== 'close-btn' && el.id !== 'back-btn') {
        el.disabled = true
        el.classList.add('opacity-50', 'cursor-not-allowed')
      }
    })

    const lockedMsg = document.createElement('div')
    lockedMsg.className = 'bg-primary-50 border-l-4 border-primary-400 p-4 mb-4'
    lockedMsg.innerHTML = `
        <div class="flex">
            <div class="flex-shrink-0">
                <svg class="h-5 w-5 text-primary-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                    <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd" />
                </svg>
            </div>
            <div class="ml-3">
                <p class="text-sm text-primary-700">
                    This template has been approved by an admin and is now locked for editing.
                </p>
            </div>
        </div>
    `
    form.insertBefore(lockedMsg, form.firstChild)
  }

  // Submit Actions
  const actions = document.createElement('div')
  actions.className = 'pt-6 border-t border-gray-100 flex justify-end space-x-3'
  actions.innerHTML = `
    <button type="button" id="close-btn" class="btn-primary min-w-[120px]">Close</button>
      `
  form.appendChild(actions)

  // Message Area
  const messageDiv = document.createElement('div')
  messageDiv.className = 'fixed bottom-4 right-4 z-50 hidden'
  form.appendChild(messageDiv)

  card.appendChild(form)

  // --- MODAL ---
  const modal = document.createElement('div')
  modal.className = 'fixed inset-0 z-50 hidden'
  modal.innerHTML = `
      <div class="absolute inset-0 bg-black bg-opacity-75 backdrop-blur-sm transition-opacity"></div>
        <div class="absolute inset-0 flex flex-col bg-white h-full w-full overflow-hidden" id="modal-editor-container">
          <!-- MaskEditor will be injected here -->
        </div>
  `
  document.body.appendChild(modal)

  // --- CLEANUP OLD AI MODALS/OVERLAYS ---
  // Remove any stale modals from previous editor instances to prevent duplicate elements
  document.querySelectorAll('#ai-loading-overlay').forEach(el => el.remove())
  document.querySelectorAll('#ai-generation-modal').forEach(el => el.remove())
  document.querySelectorAll('#ai-transition-overlay').forEach(el => el.remove())

  // --- AI GENERATION PROGRESS OVERLAY ---
  const genProgressOverlay = document.createElement('div')
  genProgressOverlay.id = 'gen-progress-overlay'
  genProgressOverlay.className = 'fixed inset-0 z-[75] hidden'
  genProgressOverlay.innerHTML = `
    <div class="absolute inset-0 bg-black bg-opacity-90 backdrop-blur-sm flex flex-col items-center justify-center p-4">
      <div class="bg-white rounded-2xl p-10 max-w-lg w-full text-center shadow-2xl">
        <div class="mb-6 relative">
          <div class="w-20 h-20 bg-gradient-to-br from-purple-100 to-purple-200 rounded-full flex items-center justify-center mx-auto">
            <svg class="w-10 h-10 text-purple-600 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
          </div>
        </div>
        
        <h3 id="gen-progress-title" class="text-2xl font-bold text-gray-900 mb-3">Generating...</h3>
        <p id="gen-progress-desc" class="text-gray-600 mb-6">AI is working on your request</p>
        
        <div class="flex items-center justify-center gap-6 mb-6">
          <div class="text-center">
            <div id="gen-elapsed-time" class="text-4xl font-bold text-purple-600">0s</div>
            <div class="text-xs text-gray-500 uppercase tracking-wide mt-1">Elapsed</div>
          </div>
          <div id="gen-eta-container" class="text-center hidden">
            <div id="gen-eta-time" class="text-4xl font-bold text-gray-400">~15s</div>
            <div class="text-xs text-gray-500 uppercase tracking-wide mt-1">Typical</div>
          </div>
        </div>
        
        <div class="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
          <div id="gen-progress-bar" class="bg-gradient-to-r from-purple-500 to-purple-600 h-2 rounded-full transition-all duration-500" style="width: 30%"></div>
        </div>
        
        <p class="text-xs text-gray-400 mt-4" id="gen-progress-step">Step 1 of 2</p>
      </div>
    </div>
  `
  document.body.appendChild(genProgressOverlay)

  // --- Generation Progress State ---
  let genStartTime = null
  let genTimerInterval = null
  let medianTimes = { prompt_enhance: null, image_generation: null, auto_mask: null, base_image_upload: null }

  // Fetch median times from API
  async function fetchMedianTimes() {
    const types = ['prompt_enhance', 'image_generation', 'auto_mask', 'base_image_upload']
    for (const type of types) {
      try {
        const res = await fetch(`${API_URL}/statistics/median/${type}/`)
        if (res.ok) {
          const data = await res.json()
          medianTimes[type] = data.median
        }
      } catch (e) { /* ignore */ }
    }
  }
  fetchMedianTimes() // Fetch on load

  // Record timing to API
  async function recordTiming(taskType, durationSeconds) {
    try {
      await fetch(`${API_URL}/statistics/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task_type: taskType, duration_seconds: durationSeconds })
      })
      // Refresh medians after recording
      fetchMedianTimes()
    } catch (e) { /* ignore */ }
  }

  function showGenProgress(title, description, step, taskType) {
    genProgressOverlay.classList.remove('hidden')
    genProgressOverlay.querySelector('#gen-progress-title').textContent = title
    genProgressOverlay.querySelector('#gen-progress-desc').textContent = description
    genProgressOverlay.querySelector('#gen-progress-step').textContent = step

    // Show ETA - use median if available, otherwise use reasonable defaults
    const etaContainer = genProgressOverlay.querySelector('#gen-eta-container')
    const etaTime = genProgressOverlay.querySelector('#gen-eta-time')

    // Default fallback estimates for each task type (in seconds)
    const defaultEstimates = {
      prompt_enhance: 5,
      image_generation: 15,
      auto_mask: 20,
      base_image_upload: 3
    }

    const estimatedTime = medianTimes[taskType] !== null ? medianTimes[taskType] : defaultEstimates[taskType]
    if (estimatedTime) {
      etaContainer.classList.remove('hidden')
      etaTime.textContent = `~${Math.round(estimatedTime)}s`
    } else {
      etaContainer.classList.add('hidden')
    }

    // Start timer
    genStartTime = Date.now()
    const elapsedEl = genProgressOverlay.querySelector('#gen-elapsed-time')
    const progressBar = genProgressOverlay.querySelector('#gen-progress-bar')

    if (genTimerInterval) clearInterval(genTimerInterval)
    genTimerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - genStartTime) / 1000)
      elapsedEl.textContent = `${elapsed}s`

      // Animate progress bar based on ETA (use estimatedTime which includes fallback)
      const progress = Math.min(95, (elapsed / estimatedTime) * 100)
      progressBar.style.width = `${progress}%`
    }, 100)
  }

  function hideGenProgress() {
    genProgressOverlay.classList.add('hidden')
    if (genTimerInterval) {
      clearInterval(genTimerInterval)
      genTimerInterval = null
    }
  }

  function getElapsedSeconds() {
    return genStartTime ? (Date.now() - genStartTime) / 1000 : 0
  }

  // --- AI LOADING OVERLAY (for local processing like image analysis) ---
  const aiOverlay = document.createElement('div')
  aiOverlay.id = 'ai-loading-overlay'
  aiOverlay.className = 'fixed inset-0 z-[60] hidden'
  aiOverlay.innerHTML = `
    <div class="absolute inset-0 bg-black bg-opacity-80 backdrop-blur-sm flex flex-col items-center justify-center p-4">
      <div class="bg-white rounded-xl p-8 max-w-md w-full text-center shadow-2xl">
        <div class="mb-6 relative">
          <div class="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto animate-pulse">
            <svg class="w-8 h-8 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
          </div>
        </div>
        <h3 class="text-xl font-bold text-gray-900 mb-2">Analyzing Image</h3>
        <p class="text-gray-600 mb-6" id="ai-status-text">Downloading AI model... (This only happens once)</p>

        <div class="w-full bg-gray-200 rounded-full h-2.5 mb-2 overflow-hidden">
          <div id="ai-progress-bar" class="bg-purple-600 h-2.5 rounded-full transition-all duration-300" style="width: 0%"></div>
        </div>
        <p class="text-xs text-gray-500 text-right" id="ai-progress-text">0%</p>
      </div>
    </div>
    `
  document.body.appendChild(aiOverlay)

  // --- AI GENERATION MODAL ---
  const aiGenModal = document.createElement('div')
  aiGenModal.id = 'ai-generation-modal'
  aiGenModal.className = 'fixed inset-0 z-[70] hidden'
  aiGenModal.innerHTML = `
    <div class="absolute inset-0 bg-black bg-opacity-75 backdrop-blur-sm flex items-center justify-center p-4">
        <div id="ai-modal-content" class="bg-white rounded-xl shadow-2xl max-w-5xl w-full overflow-hidden transition-all duration-300 max-h-[90vh] overflow-y-auto">
            <div class="p-6 border-b border-gray-100 flex justify-between items-center">
                <div>
                    <h3 class="text-lg font-bold text-gray-900">Generate Base Image for Mockup Template</h3>
                    <p id="ai-gen-usage" class="text-xs text-gray-500 mt-1">Loading usage...</p>
                </div>
                <button id="close-ai-gen" class="text-gray-400 hover:text-gray-600">
                    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="p-6 space-y-4">
                <!-- Tab Navigation -->
                <div id="ai-tab-nav" class="flex border-b border-gray-200 mb-4">
                    <button type="button" class="ai-input-tab px-4 py-2 text-sm font-medium border-b-2 border-purple-600 text-purple-600" data-tab="prompt">
                        Custom Prompt
                    </button>
                    <button type="button" class="ai-input-tab px-4 py-2 text-sm font-medium border-b-2 border-transparent text-gray-500 hover:text-gray-700" data-tab="upload">
                        Upload Image
                    </button>
                    <button type="button" class="ai-input-tab px-4 py-2 text-sm font-medium border-b-2 border-transparent text-gray-500 hover:text-gray-700" data-tab="url">
                        Image URL
                    </button>
                </div>

                <!-- Tab Content: Prompt -->
                <div id="ai-tab-prompt" class="ai-tab-content">
                    <label class="block text-sm font-medium text-gray-700 mb-1">Describe the product</label>
                    <textarea id="ai-prompt" rows="3" class="w-full rounded-lg border-gray-300 focus:ring-purple-500 focus:border-purple-500" placeholder="e.g. A plain white t-shirt on a wooden hanger, studio lighting"></textarea>
                    <!-- Hidden checkbox - enhancement is always enabled internally -->
                    <input type="checkbox" id="ai-enhance-prompt" checked class="hidden" />

                    <!-- Popular Categories -->
                    <div class="mt-6 border-t border-gray-100 pt-4">
                        <label class="block text-sm font-medium text-gray-700 mb-3">Popular Mockup Types</label>
                        <div id="ai-categories-container" class="space-y-4">
                            <!-- Categories will be rendered here by JS -->
                        </div>
                    </div>
                </div>

                <!-- Tab Content: Upload -->
                <div id="ai-tab-upload" class="ai-tab-content hidden">
                    <label class="block text-sm font-medium text-gray-700 mb-2">Upload a reference image</label>
                    <div id="ai-upload-zone" class="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-purple-400 cursor-pointer transition-colors">
                        <input type="file" id="ai-ref-file" accept="image/*" class="hidden" />
                        <div id="ai-upload-placeholder">
                            <svg class="w-10 h-10 text-gray-400 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                            <p class="text-sm text-gray-600">Click or drag an image here</p>
                            <p class="text-xs text-gray-400 mt-1">Max 768x768 (will be resized)</p>
                        </div>
                        <div id="ai-upload-preview" class="hidden">
                            <img id="ai-upload-img" class="max-h-40 mx-auto rounded-lg" />
                            <button type="button" id="ai-upload-clear" class="text-xs text-red-500 hover:text-red-700 mt-2">Remove</button>
                        </div>
                    </div>
                    <p class="text-xs text-gray-500 mt-2">AI will analyze this image and generate a similar mockup with a blank product.</p>
                </div>

                <!-- Tab Content: URL -->
                <div id="ai-tab-url" class="ai-tab-content hidden">
                    <label class="block text-sm font-medium text-gray-700 mb-1">Reference image URL</label>
                    <input type="url" id="ai-ref-url" class="w-full rounded-lg border-gray-300 focus:ring-purple-500 focus:border-purple-500" placeholder="https://example.com/image.jpg" />
                    <div id="ai-url-preview" class="mt-3 hidden">
                        <img id="ai-url-img" class="max-h-40 mx-auto rounded-lg border border-gray-200" />
                    </div>
                    <p class="text-xs text-gray-500 mt-2">AI will analyze this image and generate a similar mockup with a blank product.</p>
                </div>
                
                <div id="turnstile-container" class="flex justify-center items-center" style="min-height: 70px;"></div>
                
                <div id="ai-gen-error" class="text-red-600 text-sm hidden"></div>

                <div id="ai-gen-preview" class="hidden space-y-4">
                    <div class="aspect-video bg-gray-100 rounded-lg overflow-hidden relative">
                        <img id="ai-generated-img" crossorigin="anonymous" class="w-full h-full object-contain" />
                    </div>
                    <div class="flex space-x-3">
                        <button id="ai-accept-btn" class="flex-1 bg-green-600 text-white py-2 rounded-lg hover:bg-green-700 font-medium">Use this Image</button>
                        <button id="ai-retry-btn" class="flex-1 bg-gray-100 text-gray-700 py-2 rounded-lg hover:bg-gray-200 font-medium">Try Again</button>
                    </div>
                </div>

                <button id="ai-generate-submit" disabled class="w-full bg-purple-600 text-white py-3 rounded-lg hover:bg-purple-700 font-medium flex justify-center items-center disabled:opacity-50 disabled:cursor-not-allowed">
                    <span>Generate Image</span>
                </button>
            </div>
        </div>
    </div>
  `
  document.body.appendChild(aiGenModal)


  // --- RENDER CATEGORIES ---
  const mockupCategories = [
    {
      name: 'Apparel',
      color: 'blue',
      items: ['T-shirt Mockup', 'Hoodie Mockup', 'Sweatshirt Mockup', 'Tote Bag Mockup', 'Cap Mockup', 'Socks Mockup', 'Leggings Mockup']
    },
    {
      name: 'Devices',
      color: 'purple',
      items: ['iPhone Mockup', 'MacBook Mockup', 'iPad Mockup', 'Smartwatch Mockup', 'Multi-Device Scene']
    },
    {
      name: 'Print',
      color: 'green',
      items: ['Business Card Mockup', 'Flyer Mockup', 'Book Cover Mockup', 'Magazine Mockup', 'Sticker Mockup', 'Notebook Mockup']
    },
    {
      name: 'Home',
      color: 'orange',
      items: ['Wall Art Mockup', 'Mug Mockup', 'Pillow Mockup', 'Bedding Mockup', 'Candle Mockup']
    },
    {
      name: 'Packaging',
      color: 'pink',
      items: ['Box Mockup', 'Bottle Mockup', 'Cosmetic Jar Mockup', 'Pouch Mockup', 'Can Mockup']
    },
    {
      name: 'Outdoor',
      color: 'teal',
      items: ['Billboard Mockup', 'Bus Stop Mockup', 'Signage Mockup', 'Vehicle Wrap Mockup']
    }
  ];

  const categoriesContainer = aiGenModal.querySelector('#ai-categories-container');
  if (categoriesContainer) {
    // Define explicit color classes to avoid Tailwind purging dynamic classes
    const colorClasses = {
      blue: {
        title: 'text-blue-600',
        chip: 'bg-blue-50 text-blue-700 hover:bg-blue-100 border-blue-100'
      },
      purple: {
        title: 'text-purple-600',
        chip: 'bg-purple-50 text-purple-700 hover:bg-purple-100 border-purple-100'
      },
      green: {
        title: 'text-green-600',
        chip: 'bg-green-50 text-green-700 hover:bg-green-100 border-green-100'
      },
      orange: {
        title: 'text-orange-600',
        chip: 'bg-orange-50 text-orange-700 hover:bg-orange-100 border-orange-100'
      },
      pink: {
        title: 'text-pink-600',
        chip: 'bg-pink-50 text-pink-700 hover:bg-pink-100 border-pink-100'
      },
      teal: {
        title: 'text-teal-600',
        chip: 'bg-teal-50 text-teal-700 hover:bg-teal-100 border-teal-100'
      }
    };

    mockupCategories.forEach(cat => {
      const catDiv = document.createElement('div');
      const colors = colorClasses[cat.color] || colorClasses.blue;

      // Category Title
      const title = document.createElement('h4');
      title.className = `text-xs font-semibold ${colors.title} uppercase tracking-wider mb-2`;
      title.textContent = cat.name;
      catDiv.appendChild(title);

      // Chips Container
      const chipsDiv = document.createElement('div');
      chipsDiv.className = 'flex flex-wrap gap-2';

      cat.items.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mockup-chip px-3 py-1 text-xs font-medium rounded-full ${colors.chip} border transition-colors disabled:opacity-50 disabled:cursor-not-allowed`;
        btn.textContent = item;
        btn.disabled = true; // Disabled until turnstile verified

        btn.onclick = () => {
          // Set prompt
          const promptInput = aiGenModal.querySelector('#ai-prompt');
          if (promptInput) promptInput.value = item;

          // Ensure enhance is checked
          const enhanceCheck = aiGenModal.querySelector('#ai-enhance-prompt');
          if (enhanceCheck) enhanceCheck.checked = true;

          // Auto-submit
          const submitBtn = aiGenModal.querySelector('#ai-generate-submit');
          if (submitBtn) submitBtn.click();
        };
        chipsDiv.appendChild(btn);
      });

      catDiv.appendChild(chipsDiv);
      categoriesContainer.appendChild(catDiv);
    });
  }


  // --- TRANSITION OVERLAY ---
  const transitionOverlay = document.createElement('div')
  transitionOverlay.className = 'fixed inset-0 z-[80] hidden'
  transitionOverlay.innerHTML = `
    <div class="absolute inset-0 bg-black bg-opacity-90 backdrop-blur-sm flex flex-col items-center justify-center p-4">
         <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-white mb-4"></div>
         <p class="text-white text-lg font-medium" id="transition-text">Preparing Editor...</p>
    </div>
    `
  document.body.appendChild(transitionOverlay)

  // Inject Turnstile Script if not present
  // Inject Turnstile Script if not present
  if (!document.querySelector('script[src*="turnstile"]')) {
    const script = document.createElement('script')
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" // Use explicit render mode
    script.async = true
    script.defer = true
    document.head.appendChild(script)
  }


  // --- LOGIC ---

  const fileInput = form.querySelector('#base_image')
  const currentImage = form.querySelector('#current-image')
  const emptyState = form.querySelector('#empty-state')
  const previewMaskOverlay = form.querySelector('#preview-mask-overlay')
  const configureMaskBtn = form.querySelector('#configure-mask-btn')
  const uploadStatus = form.querySelector('#upload-status')
  const maskWarning = form.querySelector('#mask-warning')
  const modalEditorContainer = modal.querySelector('#modal-editor-container')
  const tagsInput = form.querySelector('#tags')
  const aiStatusText = aiOverlay.querySelector('#ai-status-text')
  const aiProgressBar = aiOverlay.querySelector('#ai-progress-bar')
  const aiProgressText = aiOverlay.querySelector('#ai-progress-text')

  let currentImageUrl = mockup.base_image_url
  let autoSaveTimeout

  // Initial Draw
  if (currentImageUrl) {
    currentImage.onload = () => drawPreviewMask()
    if (currentImage.complete) drawPreviewMask()
  }

  // Auto-Save Handlers
  const inputs = ['#tags', '#is_public']
  inputs.forEach(selector => {
    const el = form.querySelector(selector)
    el.addEventListener('input', () => {
      clearTimeout(autoSaveTimeout)
      autoSaveTimeout = setTimeout(() => saveChanges().catch(console.error), 1000)
    })
    if (selector === '#is_public') {
      el.addEventListener('change', () => saveChanges().catch(console.error))
    }
  })

  // Image Upload & Resize
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0]
    if (!file) return

    uploadStatus.textContent = 'Processing image...'
    uploadStatus.className = 'mt-2 text-sm text-center font-medium text-primary-600'
    uploadStatus.classList.remove('hidden')

    try {
      // 1. Base Image (High Res -> Max 1024x1024 per user request)
      const resizedBlob = await resizeImage(file, 1024, 1024, 0.8)
      const resizedFile = new File([resizedBlob], file.name.replace(/\.[^/.]+$/, "") + ".webp", { type: 'image/webp' })

      // 2. Thumbnail (Max 512x512)
      const thumbBlob = await resizeImage(file, 512, 512, 0.7)
      const thumbFile = new File([thumbBlob], "thumbnail.webp", { type: 'image/webp' })

      uploadStatus.textContent = 'Uploading...'

      // Clear tags as we have a new image
      tagsInput.value = ''

      await saveChanges({ base_image: resizedFile, thumbnail: thumbFile })

      // Update UI
      const objectUrl = URL.createObjectURL(resizedBlob)
      currentImage.src = objectUrl
      currentImageUrl = objectUrl
      currentImage.classList.remove('hidden')
      emptyState.classList.add('hidden')
      configureMaskBtn.classList.remove('hidden')

      // Show warning since new image means mask needs update/config
      maskWarning.classList.remove('hidden')

      uploadStatus.textContent = 'Image updated'
      uploadStatus.className = 'mt-2 text-sm text-center font-medium text-green-600'
      setTimeout(() => uploadStatus.classList.add('hidden'), 2000)

      // Reset Change Image UI
      const selectedActions = form.querySelector('#selected-actions')
      const changeOptions = form.querySelector('#change-options')
      const cancelChangeBtn = form.querySelector('#cancel-change-btn')

      if (selectedActions && changeOptions) {
        selectedActions.classList.remove('hidden')
        // Restore flex classes
        selectedActions.classList.add('flex', 'flex-col', 'items-center', 'space-y-4', 'opacity-0', 'group-hover:opacity-100', 'transition-opacity', 'duration-200')

        changeOptions.classList.add('hidden')
      }

      if (cancelChangeBtn) {
        cancelChangeBtn.classList.remove('hidden')
      }

    } catch (error) {
      console.error(error)
      uploadStatus.textContent = 'Error processing image'
      uploadStatus.className = 'mt-2 text-sm text-center font-medium text-red-600'
    }
  })

  configureMaskBtn.onclick = (e) => {
    if (window.innerWidth < 768) {
      showToast('Please use a tablet (with pencil) or computer to configure the mask. This feature is optimized for larger screens.', 'warning', 5000, { x: e.clientX, y: e.clientY })
      return
    }
    openMaskEditor()
  }

  // Change Image Toggle Logic
  const changeImageBtn = form.querySelector('#change-image-btn')
  const cancelChangeBtn = form.querySelector('#cancel-change-btn')
  const selectedActions = form.querySelector('#selected-actions')
  const changeOptions = form.querySelector('#change-options')

  if (changeImageBtn) {
    changeImageBtn.onclick = () => {
      selectedActions.classList.add('hidden')
      changeOptions.classList.remove('hidden')
    }
  }

  if (cancelChangeBtn) {
    cancelChangeBtn.onclick = (e) => {
      e.stopPropagation() // Prevent triggering other clicks if any
      changeOptions.classList.add('hidden')
      selectedActions.classList.remove('hidden')
    }
  }

  // AI Generation Logic
  const generateAiBtn = form.querySelector('#generate-ai-btn')
  const closeAiGenBtn = aiGenModal.querySelector('#close-ai-gen')
  const aiPromptInput = aiGenModal.querySelector('#ai-prompt')
  const aiGenerateSubmit = aiGenModal.querySelector('#ai-generate-submit')
  const aiGenError = aiGenModal.querySelector('#ai-gen-error')
  const aiGenPreview = aiGenModal.querySelector('#ai-gen-preview')
  const aiGeneratedImg = aiGenModal.querySelector('#ai-generated-img')
  const aiAcceptBtn = aiGenModal.querySelector('#ai-accept-btn')
  const aiRetryBtn = aiGenModal.querySelector('#ai-retry-btn')
  const aiModalContent = aiGenModal.querySelector('#ai-modal-content')

  let turnstileWidgetId = null
  let turnstileToken = null
  let currentMaskingProducts = null
  let renderTurnstileRetries = 0
  const MAX_TURNSTILE_RETRIES = 25 // 5 seconds max wait

  const renderTurnstile = () => {
    const container = document.querySelector('#turnstile-container')
    if (!container) {
      console.warn('Turnstile container not found')
      return
    }

    // Clear previous if exists
    if (turnstileWidgetId && window.turnstile) {
      try { window.turnstile.remove(turnstileWidgetId) } catch (e) { }
      turnstileWidgetId = null
    }

    // Check if script is loaded
    if (!window.turnstile) {
      renderTurnstileRetries++
      if (renderTurnstileRetries > MAX_TURNSTILE_RETRIES) {
        console.error('Turnstile script failed to load after max retries')
        container.innerHTML = '<div class="text-xs text-red-500 py-2">Security check failed to load. Please refresh the page.</div>'
        return
      }
      container.innerHTML = '<div class="text-xs text-gray-500 animate-pulse py-2">Loading security check...</div>'
      setTimeout(renderTurnstile, 200) // Poll again
      return
    }

    // Reset retry counter
    renderTurnstileRetries = 0
    container.innerHTML = '' // Clear loading text

    // Helper to enable/disable generation controls based on turnstile state
    const updateGenerationControls = (enabled) => {
      aiGenerateSubmit.disabled = !enabled
      aiGenModal.querySelectorAll('.mockup-chip').forEach(chip => {
        chip.disabled = !enabled
      })
    }

    // Ensure container has minimum height for widget
    container.style.minHeight = '70px'

    // Save focus to restore it after render if needed
    const lastActiveElement = document.activeElement

    try {
      console.log('Rendering Turnstile widget...')
      turnstileWidgetId = window.turnstile.render('#turnstile-container', {
        sitekey: '0x4AAAAAACDxrdQst8bynrFy',
        callback: function (token) {
          console.log('Turnstile token received')
          turnstileToken = token
          aiGenError.classList.add('hidden')
          updateGenerationControls(true)
        },
        'expired-callback': function () {
          console.log('Turnstile token expired')
          turnstileToken = null
          updateGenerationControls(false)
        },
        'error-callback': function (err) {
          console.error('Turnstile error:', err)
          turnstileToken = null
          updateGenerationControls(false)
        },
      })
      console.log('Turnstile widget ID:', turnstileWidgetId)

      // Restore focus if we were typing
      if (lastActiveElement && (lastActiveElement.id === 'ai-prompt' || lastActiveElement.tagName === 'TEXTAREA' || lastActiveElement.tagName === 'INPUT')) {
        setTimeout(() => {
          lastActiveElement.focus()
        }, 100)
      }

    } catch (e) {
      console.error('Turnstile render error:', e)
      container.innerHTML = '<div class="text-xs text-red-500 py-2">Security check failed to load. Please refresh.</div>'
    }
  }

  // Add Enter key support
  aiPromptInput.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      aiGenerateSubmit.click()
    }
  }

  generateAiBtn.onclick = async () => {
    aiGenModal.classList.remove('hidden')

    // Fetch and display usage info
    const usageDisplay = aiGenModal.querySelector('#ai-gen-usage')
    try {
      const res = await fetch(`${API_URL}/subscriptions/status/`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('access_token')}` }
      })
      if (res.ok) {
        const data = await res.json()
        const usage = data.template_usage || {}
        const limit = usage.limit || 2
        const used = usage.used || 0
        const period = usage.period || 'day'
        const remaining = usage.remaining ?? Math.max(0, limit - used)
        usageDisplay.textContent = `${remaining} of ${limit} templates remaining(resets ${period === 'day' ? 'daily' : 'monthly'})`
        usageDisplay.className = remaining > 0 ? 'text-xs text-gray-500 mt-1' : 'text-xs text-red-500 mt-1 font-medium'
      }
    } catch (e) {
      usageDisplay.textContent = ''
    }

    // Auto focus the prompt
    setTimeout(() => {
      aiPromptInput.focus()
    }, 50)

    renderTurnstile()
  }

  // --- TAB SWITCHING & IMAGE INPUT HANDLING ---
  let activeInputTab = 'prompt'
  let uploadedImageBase64 = null

  const tabButtons = aiGenModal.querySelectorAll('.ai-input-tab')
  const tabContents = aiGenModal.querySelectorAll('.ai-tab-content')
  const aiRefFile = aiGenModal.querySelector('#ai-ref-file')
  const aiUploadZone = aiGenModal.querySelector('#ai-upload-zone')
  const aiUploadPlaceholder = aiGenModal.querySelector('#ai-upload-placeholder')
  const aiUploadPreview = aiGenModal.querySelector('#ai-upload-preview')
  const aiUploadImg = aiGenModal.querySelector('#ai-upload-img')
  const aiUploadClear = aiGenModal.querySelector('#ai-upload-clear')
  const aiRefUrl = aiGenModal.querySelector('#ai-ref-url')
  const aiUrlPreview = aiGenModal.querySelector('#ai-url-preview')
  const aiUrlImg = aiGenModal.querySelector('#ai-url-img')

  // Tab switching
  tabButtons.forEach(btn => {
    btn.onclick = () => {
      const tab = btn.dataset.tab
      activeInputTab = tab

      // Update button styles
      tabButtons.forEach(b => {
        b.classList.remove('border-purple-600', 'text-purple-600')
        b.classList.add('border-transparent', 'text-gray-500')
      })
      btn.classList.remove('border-transparent', 'text-gray-500')
      btn.classList.add('border-purple-600', 'text-purple-600')

      // Show/hide content
      tabContents.forEach(content => content.classList.add('hidden'))
      aiGenModal.querySelector(`#ai-tab-${tab}`).classList.remove('hidden')
    }
  })

  // File upload zone click
  aiUploadZone.onclick = () => aiRefFile.click()

  // File upload handler
  aiRefFile.onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return

    try {
      // Read and resize
      const reader = new FileReader()
      reader.onload = async (evt) => {
        const resized = await resizeImageToMax(evt.target.result, 768)
        uploadedImageBase64 = resized
        aiUploadImg.src = resized
        aiUploadPlaceholder.classList.add('hidden')
        aiUploadPreview.classList.remove('hidden')
      }
      reader.readAsDataURL(file)
    } catch (err) {
      console.error('Upload error:', err)
    }
  }

  // Clear upload
  aiUploadClear.onclick = (e) => {
    e.stopPropagation()
    uploadedImageBase64 = null
    aiRefFile.value = ''
    aiUploadPlaceholder.classList.remove('hidden')
    aiUploadPreview.classList.add('hidden')
  }

  // URL preview on blur
  aiRefUrl.onblur = () => {
    const url = aiRefUrl.value.trim()
    if (url && url.startsWith('http')) {
      aiUrlImg.src = url
      aiUrlImg.onload = () => aiUrlPreview.classList.remove('hidden')
      aiUrlImg.onerror = () => aiUrlPreview.classList.add('hidden')
    } else {
      aiUrlPreview.classList.add('hidden')
    }
  }

  // Resize image utility
  async function resizeImageToMax(dataUrl, maxSize) {
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        let { width, height } = img
        if (Math.max(width, height) > maxSize) {
          const ratio = maxSize / Math.max(width, height)
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/png'))
      }
      img.src = dataUrl
    })
  }


  closeAiGenBtn.onclick = () => {
    aiGenModal.classList.add('hidden')
    aiGenPreview.classList.add('hidden')
    aiGenerateSubmit.classList.remove('hidden')
    aiPromptInput.value = ''
    aiGenError.classList.add('hidden')
    const aiGenStatus = aiGenModal.querySelector('#ai-gen-status')
    if (aiGenStatus) aiGenStatus.classList.add('hidden')

    // Reset size
    aiModalContent.classList.remove('max-w-5xl')
    aiModalContent.classList.add('max-w-3xl')

    // Clean up Turnstile widget to ensure fresh render on reopen
    if (turnstileWidgetId && window.turnstile) {
      try { window.turnstile.remove(turnstileWidgetId) } catch (e) { }
      turnstileWidgetId = null
    }
    turnstileToken = null
    const container = document.querySelector('#turnstile-container')
    if (container) container.innerHTML = ''
  }

  aiGenerateSubmit.onclick = async () => {
    // Build payload based on active tab
    let payload = { turnstile_token: turnstileToken }

    if (activeInputTab === 'prompt') {
      const prompt = aiPromptInput.value.trim()
      if (!prompt) {
        aiGenError.textContent = 'Please enter a description.'
        aiGenError.classList.remove('hidden')
        return
      }
      payload.prompt = prompt
      // Check if enhance prompt checkbox is checked
      const enhanceCheckbox = aiGenModal.querySelector('#ai-enhance-prompt')
      payload.enhance_prompt = enhanceCheckbox ? enhanceCheckbox.checked : false
    } else if (activeInputTab === 'upload') {
      if (!uploadedImageBase64) {
        aiGenError.textContent = 'Please upload an image.'
        aiGenError.classList.remove('hidden')
        return
      }
      payload.reference_image = uploadedImageBase64
    } else if (activeInputTab === 'url') {
      const url = aiRefUrl.value.trim()
      if (!url || !url.startsWith('http')) {
        aiGenError.textContent = 'Please enter a valid image URL.'
        aiGenError.classList.remove('hidden')
        return
      }
      payload.reference_image_url = url
    }

    if (!turnstileToken) {
      aiGenError.textContent = 'Please complete the security check.'
      aiGenError.classList.remove('hidden')
      return
    }

    aiGenerateSubmit.disabled = true
    aiGenerateSubmit.innerHTML = `<div class="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>${activeInputTab === 'prompt' ? 'Starting...' : 'Analyzing image...'}`
    aiGenError.classList.add('hidden')

    // Hide modal and show fullscreen overlay
    aiGenModal.classList.add('hidden')
    // Single unified step - Gemini handles enhancement + validation, then Runware generates
    showGenProgress(
      activeInputTab === 'prompt' ? 'Preparing & Generating' : 'Analyzing & Generating',
      activeInputTab === 'prompt' ? 'AI is enhancing your prompt and generating the mockup...' : 'AI is analyzing your image and generating the mockup...',
      'Please wait...',
      'image_generation'
    )
    let currentTaskType = 'image_generation'

    // Status element (for cleanup reference)
    let aiGenStatus = aiGenModal.querySelector('#ai-gen-status')
    if (!aiGenStatus) {
      aiGenStatus = document.createElement('div')
      aiGenStatus.id = 'ai-gen-status'
      aiGenStatus.className = 'text-center text-gray-600 text-sm mt-2'
      aiGenerateSubmit.parentNode.insertBefore(aiGenStatus, aiGenerateSubmit.nextSibling)
    }
    aiGenStatus.classList.add('hidden')

    try {
      const res = await fetch(`${API_URL}/generate-image/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('access_token')}`
        },
        body: JSON.stringify(payload)
      })

      const data = await res.json()

      if (!res.ok) throw new Error(data.error || 'Generation failed')

      const taskId = data.task_id

      // Poll Status
      let attempts = 0
      const maxAttempts = 360 // Allow the 5-minute Runware limit plus prompt preparation.

      const pollInterval = setInterval(async () => {
        attempts++
        try {
          const statusRes = await fetch(`${API_URL}/generated/status/${taskId}/`, {
            headers: {
              'Authorization': `Bearer ${localStorage.getItem('access_token')}`
            }
          })

          if (!statusRes.ok) throw new Error('Failed to check status')

          const statusData = await statusRes.json()

          if (statusData.status === 'COMPLETED') {
            clearInterval(pollInterval)

            // Record timing
            const elapsed = getElapsedSeconds()
            recordTiming('image_generation', elapsed)
            hideGenProgress()

            // Show modal again with results
            aiGenModal.classList.remove('hidden')
            aiGenStatus.classList.add('hidden')

            aiGeneratedImg.src = statusData.image_url + (statusData.image_url.includes('?') ? '&' : '?') + 't=' + Date.now()
            aiGenPreview.classList.remove('hidden')
            aiGenerateSubmit.classList.add('hidden')

            // Hide input elements when showing preview
            aiGenModal.querySelector('#ai-tab-nav').classList.add('hidden')
            tabContents.forEach(tc => tc.classList.add('hidden'))
            aiGenModal.querySelector('#turnstile-container').classList.add('hidden')

            // Expand modal
            aiModalContent.classList.remove('max-w-3xl')
            aiModalContent.classList.add('max-w-5xl')

            // Perform prompt update if necessary
            if (statusData.refactored_prompt) {
              aiPromptInput.value = statusData.refactored_prompt
            }

            // Capture masking prompt
            currentMaskingProducts = statusData.masking_products

            aiGenerateSubmit.disabled = false
            aiGenerateSubmit.innerHTML = '<span>Generate Image</span>'
            return

          } else if (statusData.status === 'FAILED') {
            clearInterval(pollInterval)
            hideGenProgress()
            aiGenModal.classList.remove('hidden')
            aiGenStatus.classList.add('hidden')
            throw new Error(statusData.error || 'Generation failed')
          } else if (statusData.status === 'PROCESSING') {
            // Still processing - no step transition needed since it's a unified flow
          }

          if (attempts >= maxAttempts) {
            clearInterval(pollInterval)
            aiGenStatus.classList.add('hidden')
            throw new Error('Generation timed out')
          }

        } catch (pollError) {
          clearInterval(pollInterval)
          hideGenProgress()
          aiGenModal.classList.remove('hidden')
          aiGenStatus.classList.add('hidden')
          console.error(pollError)
          aiGenError.textContent = pollError.message
          aiGenError.classList.remove('hidden')
          aiGenerateSubmit.disabled = false
          aiGenerateSubmit.innerHTML = '<span>Generate Image</span>'

          if (window.turnstile) window.turnstile.reset(turnstileWidgetId)
          turnstileToken = null
        }
      }, 1000)

    } catch (error) {
      console.error(error)
      aiGenError.textContent = error.message
      aiGenError.classList.remove('hidden')
      // Reset Turnstile
      if (window.turnstile) window.turnstile.reset(turnstileWidgetId)
      turnstileToken = null

      aiGenerateSubmit.disabled = false
      aiGenerateSubmit.innerHTML = '<span>Generate Image</span>'

      const aiGenStatus = aiGenModal.querySelector('#ai-gen-status')
      if (aiGenStatus) aiGenStatus.classList.add('hidden')
    }
  }

  aiRetryBtn.onclick = () => {
    aiGenPreview.classList.add('hidden')
    aiGenerateSubmit.classList.remove('hidden')
    const aiGenStatus = aiGenModal.querySelector('#ai-gen-status')
    if (aiGenStatus) aiGenStatus.classList.add('hidden')

    // Reset size to original width
    aiModalContent.classList.remove('max-w-5xl')
    aiModalContent.classList.add('max-w-3xl')

    // Restore input elements - show tab nav and active tab content
    aiGenModal.querySelector('#ai-tab-nav').classList.remove('hidden')
    aiGenModal.querySelector(`#ai-tab-${activeInputTab}`).classList.remove('hidden')
    aiGenModal.querySelector('#turnstile-container').classList.remove('hidden')

    turnstileToken = null

    // Re-render Turnstile to ensure it works
    renderTurnstile()
  }

  aiAcceptBtn.onclick = async () => {
    // Show progress overlay immediately for saving step
    showGenProgress(
      'Saving Image',
      'Processing and uploading your mockup base image...',
      'Step 1 of 2',
      'base_image_upload'
    )

    // Save the generated image as base image
    const imgUrl = aiGeneratedImg.src

    try {
      aiAcceptBtn.disabled = true
      aiAcceptBtn.textContent = 'Saving...'

      // Fetch the image to get a blob
      const res = await fetch(imgUrl)
      const rawBlob = await res.blob()

      // Convert to WebP (ensure it matches the extension we give it)
      const webpBlob = await resizeImage(rawBlob, 1024, 1024, 0.9)
      const file = new File([webpBlob], "generated_mockup.webp", { type: "image/webp" })

      // Convert to thumbnail
      const thumbBlob = await resizeImage(file, 512, 512, 0.7)
      const thumbFile = new File([thumbBlob], "thumbnail.webp", { type: 'image/webp' })

      // Clear tags as we have a new image
      tagsInput.value = ''

      await saveChanges({ base_image: file, thumbnail: thumbFile })

      // Update UI
      const objectUrl = URL.createObjectURL(webpBlob)
      currentImage.src = objectUrl
      currentImageUrl = objectUrl
      currentImage.classList.remove('hidden')
      emptyState.classList.add('hidden')
      configureMaskBtn.classList.remove('hidden')
      maskWarning.classList.remove('hidden')

      // Reset Change Image UI
      const selectedActions = form.querySelector('#selected-actions')
      const changeOptions = form.querySelector('#change-options')
      const cancelChangeBtn = form.querySelector('#cancel-change-btn')

      if (selectedActions && changeOptions) {
        selectedActions.classList.remove('hidden')
        // Restore flex classes
        selectedActions.classList.add('flex', 'flex-col', 'items-center', 'space-y-4', 'opacity-0', 'group-hover:opacity-100', 'transition-opacity', 'duration-200')

        changeOptions.classList.add('hidden')
      }

      if (cancelChangeBtn) {
        cancelChangeBtn.classList.remove('hidden')
      }

      showMessage('Image saved successfully', 'success')
      aiGenModal.classList.add('hidden')

      // --- AUTO MASKING ---
      if (currentMaskingProducts) {
        try {
          // Hide any old overlays and show auto-mask overlay with timer
          transitionOverlay.classList.add('hidden')
          showGenProgress(
            'Creating Masks',
            'AI is analyzing the product and generating mask layers...',
            'Final Step',
            'auto_mask'
          )

          const autoMaskRes = await fetch(`${API_URL}/auto-mask/`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${localStorage.getItem('access_token')}`
            },
            body: JSON.stringify({
              mockup_id: mockup.id,
              masking_products: currentMaskingProducts
            })
          })

          if (autoMaskRes.ok || autoMaskRes.status === 202) {
            // Start Polling with timer overlay
            await pollAutoMaskStatus(mockup.id, genProgressOverlay, async () => {
              // Record timing
              const elapsed = getElapsedSeconds()
              recordTiming('auto_mask', elapsed)
              hideGenProgress()

              // Refresh Mockup Data
              const updatedMockup = await getMockupDetail(mockup.id)
              mockup.layers = updatedMockup.layers
              mockup.auto_mask_status = updatedMockup.auto_mask_status

              showMessage(`Auto-generated masks completed`, 'success')

              // Open Mask Editor
              openMaskEditor()
            })

            // If we rely on polling, we don't need to open mask editor immediately here
            return
          } else {
            console.error("Auto mask failed but proceeding", await autoMaskRes.text())
            hideGenProgress()
            openMaskEditor()
          }

        } catch (e) {
          console.error("Auto mask error", e)
          hideGenProgress()
          openMaskEditor()
        }
      } else {
        hideGenProgress()
        openMaskEditor()
      }

    } catch (error) {
      console.error(error)
      showMessage(error.message, 'error')
      aiAcceptBtn.disabled = false
      aiAcceptBtn.textContent = 'Use this Image'
      hideGenProgress()
    }
  }

  // --- POLLING HELPER ---
  async function pollAutoMaskStatus(mockupId, overlay, onComplete) {
    const progressDesc = overlay.querySelector('#gen-progress-desc')
    let attempts = 0
    const maxAttempts = 360 // Allow the 5-minute Runware limit plus mask processing.

    const poll = setInterval(async () => {
      attempts++
      try {
        const res = await getMockupDetail(mockupId)
        const status = res.auto_mask_status

        if (status === 'completed') {
          clearInterval(poll)
          await onComplete()
          return
        } else if (status === 'failed') {
          clearInterval(poll)
          hideGenProgress()
          showMessage('Auto-masking failed. Please configure manually.', 'error')
          openMaskEditor()
          return
        } else {
          if (progressDesc) progressDesc.textContent = `AI is analyzing and generating mask layers...`
        }

        if (attempts >= maxAttempts) {
          clearInterval(poll)
          hideGenProgress()
          showMessage('Auto-masking timed out.', 'error')
          openMaskEditor()
        }
      } catch (e) {
        console.error("Polling error", e)
      }
    }, 1000)
  }




  form.querySelector('#close-btn').onclick = () => {
    if (modal.parentNode) modal.parentNode.removeChild(modal)
    if (aiOverlay.parentNode) aiOverlay.parentNode.removeChild(aiOverlay)
    if (transitionOverlay.parentNode) transitionOverlay.parentNode.removeChild(transitionOverlay)
    window.location.hash = '#mockup-templates'
  }

  function openMaskEditor() {
    modalEditorContainer.innerHTML = ''

    // meaningful layers structure
    const editorLayers = (mockup.layers || []).map(l => ({
      id: l.id,
      maskImageUrl: l.mask_image_url,
      originalMaskImageUrl: l.original_mask_image_url,
      config: typeof l.config_json === 'string' ? JSON.parse(l.config_json) : (l.config_json || l.config || {})
    }))

    if (editorLayers.length === 0) {
      // Init with one default layer
      editorLayers.push({ id: 'new-1', maskImageUrl: null, config: {} })
    }

    const maskEditor = MaskEditor({
      baseImageUrl: currentImageUrl,
      layers: editorLayers,
      mockup: mockup,
      onSave: async (layersData, blob) => {
        try {
          const backendLayers = []
          const tempLayers = []

          // Function to upload file using presigned URL
          const uploadFile = async (file, folder = 'masks') => {
            const { url, key } = await getUploadUrl(file.name, file.type, folder)
            await fetch(url, {
              method: 'PUT',
              body: file,
              headers: { 'Content-Type': file.type }
            })
            return key
          }

          for (let i = 0; i < layersData.length; i++) {
            const l = layersData[i]
            const layerPayload = {
              id: l.id && String(l.id).startsWith('new') ? null : l.id,
              config_json: l.config
            }

            let maskUrl = l.maskImageUrl // Existing URL
            if (l.maskBlob) {
              const file = new File([l.maskBlob], `mask_${i}_${Date.now()}.png`, { type: 'image/png' })
              layerPayload.mask_image_path = await uploadFile(file, 'masks')
              maskUrl = URL.createObjectURL(l.maskBlob) // Temp URL for rendering
            }

            backendLayers.push(layerPayload)

            tempLayers.push({
              config_json: l.config,
              mask_image_url: maskUrl
            })
          }

          // Regenerate Thumbnail (Composite of ALL layers)
          let compositeBlob = blob // Fallback
          try {
            const tempMockup = {
              ...mockup,
              layers: tempLayers,
              base_image_url: currentImageUrl // Ensure we use the current base image
            }

            // Load Placeholder Image
            let placeholderImg
            try {
              placeholderImg = await loadImage('/images/placeholder.webp')
            } catch (e) {
              console.warn("Failed to load placeholder.webp, using white canvas fallback", e)
              const dummyCanvas = document.createElement('canvas')
              dummyCanvas.width = 1000; dummyCanvas.height = 1000;
              const dCtx = dummyCanvas.getContext('2d')
              dCtx.fillStyle = '#FFFFFF'
              dCtx.fillRect(0, 0, 1000, 1000)
              placeholderImg = dummyCanvas
            }

            // Render
            const result = await renderMockup(tempMockup, placeholderImg, {
              baseImg: currentImage, // Reuse loaded image
              force512: true
            })
            compositeBlob = result.blob

          } catch (err) {
            console.error("Failed to generate composite thumbnail", err)
          }

          await saveChanges({
            layers: backendLayers,
            preview_thumbnail: compositeBlob
          })

          modal.classList.add('hidden')
          if (maskWarning) maskWarning.classList.add('hidden')

          showMessage('Mask saved', 'success')

          // Reload to sync state
          setTimeout(() => loadMockup(mockup.id, card), 500)

        } catch (e) {
          console.error(e)
          showMessage('Error saving mask: ' + e.message, 'error')
        }
      },
      onCancel: () => modal.classList.add('hidden')
    })

    modalEditorContainer.appendChild(maskEditor)
    modal.classList.remove('hidden')

    // Trigger background tag generation
    generateTagsBackground()
  }
  async function generateTagsBackground() {
    const currentTags = tagsInput.value.trim()
    if (currentTags) return

    // Determine format from URL
    let format = 'jpeg' // default
    if (currentImageUrl) {
      const ext = currentImageUrl.split('.').pop().toLowerCase()
      if (ext === 'png') format = 'png'
      else if (ext === 'webp') format = 'webp'
      else if (ext === 'gif') format = 'gif'
    }

    try {
      const res = await fetch(`${API_URL}/generate-tags/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('access_token')}`
        },
        body: JSON.stringify({ mockup_id: mockup.id, image_format: format })
      })

      if (!res.ok) throw new Error('Failed to generate tags')

      const data = await res.json()
      if (data.tags && data.tags.length > 0) {
        tagsInput.value = data.tags.join(', ')
        await saveChanges()
        showMessage(`Auto-generated ${data.tags.length} tags`, 'success')
      }
    } catch (e) {
      console.error('Auto-tag generation failed', e)
    }
  }

  async function saveChanges(extraData = {}) {
    const tags = form.querySelector('#tags').value.split(',').map(t => t.trim()).filter(t => t)
    const isPublic = form.querySelector('#is_public').checked

    const payload = {
      tags,
      is_public: isPublic,
      ...extraData
    }

    if (extraData.mask_image) {
      // Ensure mask_image is a File object if it's a blob
      if (extraData.mask_image instanceof Blob && !(extraData.mask_image instanceof File)) {
        payload.mask_image = new File([extraData.mask_image], 'mask.png', { type: 'image/png' })
      }
    }

    if (extraData.thumbnail && extraData.thumbnail instanceof Blob && !(extraData.thumbnail instanceof File)) {
      payload.thumbnail = new File([extraData.thumbnail], 'thumbnail.webp', { type: 'image/webp' })
    }

    if (extraData.preview_thumbnail) {
      console.log('Saving preview_thumbnail:', extraData.preview_thumbnail)
      if (extraData.preview_thumbnail instanceof Blob && !(extraData.preview_thumbnail instanceof File)) {
        payload.preview_thumbnail = new File([extraData.preview_thumbnail], 'preview.webp', { type: 'image/webp' })
      }
    }

    try {
      await updateMockup(mockup.id, payload)
      if (!extraData.mask_image && !extraData.base_image) {
        showMessage('Saved', 'success')
      }
    } catch (error) {
      console.error(error)
      showMessage('Save failed', 'error')
      throw error
    }
  }

  function showMessage(msg, type) {
    messageDiv.innerHTML = `
        <div class="px-4 py-2 rounded shadow-lg ${type === 'error' ? 'bg-red-600 text-white' : 'bg-gray-800 text-white'}">
            ${msg}
        </div>
    `
    messageDiv.classList.remove('hidden')
    setTimeout(() => messageDiv.classList.add('hidden'), 2000)
  }

  function drawPreviewMask() {
    const ctx = previewMaskOverlay.getContext('2d')
    const width = previewMaskOverlay.offsetWidth
    const height = previewMaskOverlay.offsetHeight
    previewMaskOverlay.width = width
    previewMaskOverlay.height = height
    ctx.clearRect(0, 0, width, height)

    const img = currentImage
    if (!img.naturalWidth) return

    const { x: offsetX, y: offsetY, width: renderWidth, height: renderHeight } = fitImageToArea(
      img.naturalWidth / img.naturalHeight, width / height, { x: 0, y: 0, w: width, h: height }
    )

    // Loop through layers
    if (mockup.layers && mockup.layers.length > 0) {
      mockup.layers.forEach(layer => {
        const config = typeof layer.config_json === 'string' ? JSON.parse(layer.config_json) : (layer.config_json || {})
        const maskUrl = layer.mask_image_url

        if (maskUrl) {
          const maskImg = new Image()
          maskImg.crossOrigin = 'anonymous'
          maskImg.onload = () => {
            ctx.save()
            ctx.save()
            ctx.globalAlpha = 0.5
            ctx.drawImage(maskImg, offsetX, offsetY, renderWidth, renderHeight)
            ctx.globalCompositeOperation = 'source-in'
            ctx.fillStyle = '#3B82F6' // Blue
            ctx.fillRect(0, 0, width, height)
            ctx.restore()
            drawTransformOverlay(ctx, offsetX, offsetY, renderWidth, renderHeight, config)
            ctx.restore()
          }
          maskImg.src = maskUrl
        } else {
          drawTransformOverlay(ctx, offsetX, offsetY, renderWidth, renderHeight, config)
        }
      })
    }
  }

  function drawTransformOverlay(ctx, offsetX, offsetY, renderWidth, renderHeight, config) {
    if (!config) return

    const mapX = (x) => offsetX + x * renderWidth
    const mapY = (y) => offsetY + y * renderHeight

    // Helper to get point at UV coordinate within the quad
    function getPointAtUV(u, v, points) {
      if (!points || points.length < 4) return { x: mapX(u), y: mapY(v) } // Fallback

      const p0 = Array.isArray(points[0]) ? { x: points[0][0], y: points[0][1] } : points[0]
      const p1 = Array.isArray(points[1]) ? { x: points[1][0], y: points[1][1] } : points[1]
      const p2 = Array.isArray(points[2]) ? { x: points[2][0], y: points[2][1] } : points[2]
      const p3 = Array.isArray(points[3]) ? { x: points[3][0], y: points[3][1] } : points[3]

      const topX = p0.x * (1 - u) + p1.x * u
      const topY = p0.y * (1 - u) + p1.y * u

      const bottomX = p3.x * (1 - u) + p2.x * u
      const bottomY = p3.y * (1 - u) + p2.y * u

      const x = topX * (1 - v) + bottomX * v
      const y = topY * (1 - v) + bottomY * v

      return { x: mapX(x), y: mapY(y) }
    }

    // 1. Print Area (Dashed Rectangle relative to Quad)
    if (config.transform && config.transform.printArea && config.mask && config.mask.points) {
      const pa = config.transform.printArea
      const points = config.mask.points

      const pTL = getPointAtUV(pa.x, pa.y, points)
      const pTR = getPointAtUV(pa.x + pa.w, pa.y, points)
      const pBR = getPointAtUV(pa.x + pa.w, pa.y + pa.h, points)
      const pBL = getPointAtUV(pa.x, pa.y + pa.h, points)

      ctx.save()
      ctx.strokeStyle = '#9CA3AF' // Gray 400
      ctx.lineWidth = 2
      ctx.setLineDash([5, 5])

      ctx.beginPath()
      ctx.moveTo(pTL.x, pTL.y)
      ctx.lineTo(pTR.x, pTR.y)
      ctx.lineTo(pBR.x, pBR.y)
      ctx.lineTo(pBL.x, pBL.y)
      ctx.closePath()
      ctx.stroke()

      ctx.restore()
    } else if (config.transform && config.transform.printArea) {
      // Fallback if no quad points (shouldn't happen usually if print area exists)
      const pa = config.transform.printArea
      ctx.save()
      ctx.strokeStyle = '#9CA3AF'
      ctx.lineWidth = 2
      ctx.setLineDash([5, 5])
      ctx.strokeRect(mapX(pa.x), mapY(pa.y), pa.w * renderWidth, pa.h * renderHeight)
      ctx.restore()
    }

    // 2. Warp Vectors (Arrows)
    if (config.transform && config.transform.warpVectors) {
      const vectors = config.transform.warpVectors
      ctx.save()
      ctx.strokeStyle = '#10B981' // Green
      ctx.lineWidth = 2
      ctx.fillStyle = '#10B981'

      vectors.forEach(v => {
        // Warp vectors are in UV space of the image (0-1), not quad space
        const sx = mapX(v.start.x)
        const sy = mapY(v.start.y)
        const ex = mapX(v.end.x)
        const ey = mapY(v.end.y)

        // Draw Line
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(ex, ey)
        ctx.stroke()

        // Draw Arrowhead
        const angle = Math.atan2(ey - sy, ex - sx)
        const headLen = 8
        ctx.beginPath()
        ctx.moveTo(ex, ey)
        ctx.lineTo(ex - headLen * Math.cos(angle - Math.PI / 6), ey - headLen * Math.sin(angle - Math.PI / 6))
        ctx.lineTo(ex - headLen * Math.cos(angle + Math.PI / 6), ey - headLen * Math.sin(angle + Math.PI / 6))
        ctx.fill()
      })
      ctx.restore()
    }

    // 3. Perspective Quad
    if (config.mask && config.mask.points) {
      const points = config.mask.points
      const controlPoints = config.mask.controlPoints || [null, null, null, null]
      ctx.fillStyle = 'rgba(139, 92, 246, 0.3)'
      ctx.strokeStyle = '#8B5CF6'
      ctx.lineWidth = 2
      ctx.beginPath()

      ctx.moveTo(mapX(points[0].x), mapY(points[0].y))
      for (let i = 0; i < points.length; i++) {
        const p2 = points[(i + 1) % points.length]
        const cp = controlPoints[i]
        if (cp) ctx.quadraticCurveTo(mapX(cp.x), mapY(cp.y), mapX(p2.x), mapY(p2.y))
        else ctx.lineTo(mapX(p2.x), mapY(p2.y))
      }
      ctx.closePath()
      ctx.stroke()
      points.forEach(p => {
        ctx.fillStyle = '#F59E0B'
        ctx.beginPath()
        ctx.arc(mapX(p.x), mapY(p.y), 4, 0, Math.PI * 2)
        ctx.fill()
      })
    }

    // 4. Warp Box Splits (internal bendable edges)
    if (config.transform && config.transform.warpBoxSplits && config.transform.warpBoxSplits.length > 0) {
      const splits = config.transform.warpBoxSplits
      const wb = config.transform.warpBox || { x: 0, y: 0, w: 1, h: 1 }
      const maskPoints = config.mask?.points

      ctx.save()
      ctx.strokeStyle = '#06B6D4' // Cyan
      ctx.lineWidth = 1.5
      ctx.setLineDash([4, 4])

      splits.forEach(split => {
        if (split.axis === 'h') {
          // Horizontal split at split.position (0-1 within warp box)
          const lineY = wb.y + split.position * wb.h
          const startX = wb.x + (split.extentStart || 0) * wb.w
          const endX = wb.x + (split.extentEnd || 1) * wb.w

          const p0 = getPointAtUV(startX, lineY, maskPoints)
          const p1 = getPointAtUV(endX, lineY, maskPoints)

          ctx.beginPath()
          if (split.controlPoint) {
            // Draw curved split
            const cpX = mapX(split.controlPoint.x)
            const cpY = mapY(split.controlPoint.y)
            ctx.moveTo(p0.x, p0.y)
            ctx.quadraticCurveTo(cpX, cpY, p1.x, p1.y)
          } else {
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
          }
          ctx.stroke()

          // Draw control point if curved
          if (split.controlPoint) {
            ctx.fillStyle = '#F59E0B'
            ctx.beginPath()
            ctx.arc(mapX(split.controlPoint.x), mapY(split.controlPoint.y), 3, 0, Math.PI * 2)
            ctx.fill()
          }
        } else if (split.axis === 'v') {
          // Vertical split at split.position (0-1 within warp box)
          const lineX = wb.x + split.position * wb.w
          const startY = wb.y + (split.extentStart || 0) * wb.h
          const endY = wb.y + (split.extentEnd || 1) * wb.h

          const p0 = getPointAtUV(lineX, startY, maskPoints)
          const p1 = getPointAtUV(lineX, endY, maskPoints)

          ctx.beginPath()
          if (split.controlPoint) {
            const cpX = mapX(split.controlPoint.x)
            const cpY = mapY(split.controlPoint.y)
            ctx.moveTo(p0.x, p0.y)
            ctx.quadraticCurveTo(cpX, cpY, p1.x, p1.y)
          } else {
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
          }
          ctx.stroke()

          if (split.controlPoint) {
            ctx.fillStyle = '#F59E0B'
            ctx.beginPath()
            ctx.arc(mapX(split.controlPoint.x), mapY(split.controlPoint.y), 3, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      })

      ctx.restore()
    }
  }
  // Auto-trigger AI if requested
  if (searchParams && searchParams.get('action') === 'generate-ai') {
    if (generateAiBtn) {
      // Short delay to ensure transition overlay is gone (if any) and UI is stable
      setTimeout(() => generateAiBtn.click(), 500)
    }
  }
}

// --- UTILS ---

function resizeImage(file, maxWidth, maxHeight, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      let width = img.width
      let height = img.height

      if (width > height) {
        if (width > maxWidth) {
          height *= maxWidth / width
          width = maxWidth
        }
      } else {
        if (height > maxHeight) {
          width *= maxHeight / height
          height = maxHeight
        }
      }

      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, width, height)

      canvas.toBlob((blob) => {
        resolve(blob)
      }, 'image/webp', quality)
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}



