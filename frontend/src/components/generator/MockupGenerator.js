/*
 * Mockup Generator - Bulk Generation Version
 * Features:
 * - Product-First Workflow
 * - Split-Pane Layout
 * - Tag Filtering
 * - Batch Processing
 */
import { getPublicMockups, getAllMockups, getMockupDetail } from '../../services/mockupApi.js'
import { BatchProcessor } from '../../services/BatchProcessor.js'
import { renderMockup } from '../../services/mockupRenderer.js'
import { transformEngine } from '../../services/transformEngine.js'
import { generationHistory } from '../../services/GenerationHistoryService.js'
import JSZip from 'jszip'

export const MockupGenerator = () => {
  // Main Container
  const container = document.createElement('div')
  container.className = 'flex flex-col lg:flex-row h-full w-full bg-gray-50 overflow-y-auto lg:overflow-hidden'

  // State
  let state = {
    productFiles: [],
    productUrls: [],
    mockups: [],
    nextPage: null,
    isLoading: false,
    searchQuery: '',
    generatedCount: 0,
    generatedCount: 0,
    generatedMockups: new Set(),
    cardStates: {} // Map<cardId, editorState>
  }

  const batchProcessor = new BatchProcessor()

  // --- SIDEBAR (Controls) ---
  const sidebar = document.createElement('div')
  sidebar.className = 'w-full lg:w-80 bg-white border-b lg:border-b-0 lg:border-r border-gray-200 flex flex-col h-auto lg:h-full z-10 shadow-sm flex-shrink-0 overflow-visible lg:overflow-hidden'
  sidebar.innerHTML = `
    <div class="p-6 border-b border-gray-100">
      <h2 class="text-lg font-bold text-gray-900 mb-1">Generator</h2>
      <p class="text-xs text-gray-500">Bulk create mockups</p>
    </div>

    <div class="flex-1 lg:overflow-y-auto p-6 space-y-6">
      <!-- 1. Upload Product -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">1. Upload Graphic</label>
        <div class="relative group">
            <input type="file" id="product-upload" accept="image/*" multiple
                class="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" />
            <div class="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center hover:border-primary-500 transition-colors" id="drop-zone">
                <div id="upload-placeholder">
                    <svg class="mx-auto h-8 w-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <p class="mt-1 text-xs text-gray-500">Click or drag image</p>
                </div>
                <img id="product-preview" class="hidden max-h-32 mx-auto rounded shadow-sm object-contain" />
            </div>
        </div>
      </div>

      <!-- 2. Filter Mockups -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">2. Filter Templates</label>
        <div class="relative">
            <input type="text" id="tag-search" placeholder="Search tags (e.g. mug, shirt)..." 
                class="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500" />
            <svg class="absolute left-3 top-2.5 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
        </div>
      </div>

      <!-- 3. Generation Options -->
      <div>
        <h3 class="text-sm font-medium text-gray-700 mb-3">3. Generation Options</h3>
        
        <!-- Product Color Override (Always Visible) -->
        <div class="mb-4 bg-gray-50 p-3 rounded-md border border-gray-200">
            <div class="flex items-center justify-between mb-1">
                <label class="text-xs font-medium text-gray-600">Product Color</label>
                <div class="flex items-center hidden">
                    <input type="checkbox" id="override-color-check" checked class="h-3 w-3 text-primary-600 rounded border-gray-300 focus:ring-primary-500 accent-primary-600">
                    <label for="override-color-check" class="ml-1 text-xs text-gray-500">Override</label>
                </div>
            </div>
            <div class="flex items-center space-x-2" id="color-input-container" class="transition-opacity">
                <input type="color" id="override-color-picker" value="#FACC15" class="h-8 w-8 p-0 border border-gray-300 rounded cursor-pointer">
                <input type="text" id="override-color-text" value="#FACC15" class="flex-1 text-xs border border-gray-300 rounded px-2 py-1.5">
            </div>
        </div>

        <button id="gen-options-toggle" class="w-full flex items-center justify-between text-xs text-gray-500 mb-2 focus:outline-none group hover:text-gray-700">
            <span>More Options</span>
            <svg id="gen-options-icon" class="h-4 w-4 text-gray-400 transform transition-transform group-hover:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
        </button>

        <div id="gen-options-content" class="hidden space-y-4 bg-gray-50 p-3 rounded-md border border-gray-200">
            <!-- Placement Override -->
            <div>
                <label class="block text-xs font-medium text-gray-600 mb-1">Image Placement</label>
                <select id="override-placement" class="w-full text-xs border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500">
                    <option value="default">Default (Template Defined)</option>
                    <option value="fit">Fit</option>
                    <option value="cover">Cover</option>
                </select>
                <p class="text-[10px] text-gray-400 mt-1 italic">"Default" uses settings defined in each template.</p>
            </div>

            <!-- Alignment Overrides -->
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="block text-xs font-medium text-gray-600 mb-1">Vertical</label>
                    <select id="override-vertical" class="w-full text-xs border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500">
                        <option value="default">Default</option>
                        <option value="top">Top</option>
                        <option value="center">Center</option>
                        <option value="bottom">Bottom</option>
                    </select>
                </div>
                <div>
                    <label class="block text-xs font-medium text-gray-600 mb-1">Horizontal</label>
                    <select id="override-horizontal" class="w-full text-xs border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500">
                        <option value="default">Default</option>
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                    </select>
                </div>
            </div>
        </div>
      </div>

      <!-- 4. Actions -->
      <div class="pt-4 border-t border-gray-100">
        <div class="flex space-x-2">
            <button id="generate-all-btn" disabled
                class="flex-1 btn-primary flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed bg-primary-600 text-white py-2 px-4 rounded hover:bg-primary-700 transition-colors">
                <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                </svg>
                <span>Generate All</span>
            </button>
            <button id="stop-btn" class="hidden px-4 py-2 bg-red-100 text-red-700 rounded hover:bg-red-200 transition-colors font-medium flex items-center justify-center" title="Stop Generation">
                <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
        </div>
        
        <button id="download-zip-btn" class="w-full mt-2 btn-secondary flex items-center justify-center space-x-2 hidden bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded hover:bg-gray-50 transition-colors">
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span>Download ZIP</span>
        </button>

        <div id="progress-container" class="hidden mt-4">
            <div class="flex justify-between text-xs text-gray-600 mb-1">
                <span id="progress-text">Generating...</span>
                <span id="progress-percent">0%</span>
            </div>
            <div class="w-full bg-gray-200 rounded-full h-2">
                <div id="progress-bar" class="bg-primary-600 h-2 rounded-full transition-all duration-300" style="width: 0%"></div>
            </div>
        </div>
      </div>
    </div>
  `

  // --- MAIN CONTENT (Grid) ---
  const main = document.createElement('div')
  main.className = 'flex-1 flex flex-col h-auto lg:h-full overflow-visible lg:overflow-hidden'

  const header = document.createElement('div')
  header.className = 'bg-white border-b border-gray-200 px-8 py-4 flex justify-between items-center flex-shrink-0'
  header.innerHTML = `
    <h1 class="text-xl font-semibold text-gray-800">Templates</h1>
    <div class="text-sm text-gray-500" id="results-count">Showing 0 templates</div>
  `

  const gridContainer = document.createElement('div')
  gridContainer.className = 'flex-1 p-8 overflow-visible lg:overflow-y-auto'
  gridContainer.id = 'mockup-grid'

  const grid = document.createElement('div')
  grid.className = 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 pb-8'
  gridContainer.appendChild(grid)

  const loadMoreBtn = document.createElement('div')
  loadMoreBtn.className = 'text-center py-8 hidden'
  loadMoreBtn.innerHTML = `<button class="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50">Load More Templates</button>`
  gridContainer.appendChild(loadMoreBtn)

  // Back to Top Button (Mobile Only)
  const backToTopBtn = document.createElement('div')
  backToTopBtn.className = 'text-center pb-8 lg:hidden'
  backToTopBtn.innerHTML = `
    <button class="px-4 py-2 bg-gray-800 text-white rounded-full shadow-lg text-sm font-medium hover:bg-gray-700 flex items-center justify-center mx-auto space-x-2">
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
        <span>Back to Options</span>
    </button>
  `
  backToTopBtn.querySelector('button').onclick = () => {
    container.scrollTo({ top: 0, behavior: 'smooth' })
  }
  gridContainer.appendChild(backToTopBtn)

  main.appendChild(header)
  main.appendChild(gridContainer)

  container.appendChild(sidebar)
  container.appendChild(main)

  // --- LOGIC ---

  // 1. Product Upload
  const fileInput = sidebar.querySelector('#product-upload')
  const dropZone = sidebar.querySelector('#drop-zone')
  const previewImg = sidebar.querySelector('#product-preview')
  const placeholder = sidebar.querySelector('#upload-placeholder')
  const generateBtn = sidebar.querySelector('#generate-all-btn')
  const stopBtn = sidebar.querySelector('#stop-btn')
  const downloadZipBtn = sidebar.querySelector('#download-zip-btn')

  fileInput.addEventListener('change', handleFileSelect)

  function handleFileSelect(e) {
    const files = Array.from(e.target.files)
    if (files.length === 0) return

    if (files.length > 10) {
      alert('Maximum 10 files allowed')
      return
    }

    // Validate sizes
    const validFiles = files.filter(f => f.size <= 10 * 1024 * 1024)
    if (validFiles.length < files.length) {
      alert('Some files were skipped (max 10MB each)')
    }

    if (validFiles.length === 0) return

    state.productFiles = validFiles
    state.productUrls = validFiles.map(f => URL.createObjectURL(f))

    // Reset batch processor
    batchProcessor.stop()
    batchProcessor.reset()
    stopBtn.classList.add('hidden')
    progressContainer.classList.add('hidden')
    generateBtn.disabled = false

    // Reset generation history
    state.generatedMockups.clear()
    downloadZipBtn.classList.add('hidden')

    // Update Preview
    if (validFiles.length === 1) {
      previewImg.src = state.productUrls[0]
      previewImg.classList.remove('hidden')
      placeholder.classList.add('hidden')
    } else {
      // Show count for multiple
      previewImg.classList.add('hidden')
      placeholder.classList.remove('hidden')
      placeholder.innerHTML = `
            <div class="text-primary-600 font-bold text-xl">${validFiles.length}</div>
            <p class="text-xs text-gray-500">Graphics Selected</p>
        `
    }
    dropZone.classList.add('border-primary-500', 'bg-primary-50')

    // Re-render grid to show new cards
    renderMockups(state.mockups)
  }

  // 2. Search & Filter
  const searchInput = sidebar.querySelector('#tag-search')
  let searchTimeout

  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout)
    searchTimeout = setTimeout(() => {
      state.searchQuery = e.target.value
      loadMockups(true) // Reset and reload
    }, 500)
  })

  // 3. Generation Options Logic
  const overrideColorCheck = sidebar.querySelector('#override-color-check')
  const overrideColorPicker = sidebar.querySelector('#override-color-picker')
  const overrideColorText = sidebar.querySelector('#override-color-text')
  const colorInputContainer = sidebar.querySelector('#color-input-container')
  const overridePlacement = sidebar.querySelector('#override-placement')
  const overrideVertical = sidebar.querySelector('#override-vertical')
  const overrideHorizontal = sidebar.querySelector('#override-horizontal')
  const genOptionsToggle = sidebar.querySelector('#gen-options-toggle')
  const genOptionsContent = sidebar.querySelector('#gen-options-content')
  const genOptionsIcon = sidebar.querySelector('#gen-options-icon')

  // Initialize visual state
  if (!overrideColorCheck.checked) {
    colorInputContainer.classList.add('opacity-50')
  }

  // Toggle Logic
  genOptionsToggle.addEventListener('click', () => {
    const isHidden = genOptionsContent.classList.contains('hidden')
    if (isHidden) {
      genOptionsContent.classList.remove('hidden')
      genOptionsIcon.style.transform = 'rotate(180deg)'
    } else {
      genOptionsContent.classList.add('hidden')
      genOptionsIcon.style.transform = 'rotate(0deg)'
    }
  })

  // Reset Logic
  function resetGenerationState() {
    if (state.generatedMockups.size === 0) return

    state.generatedMockups.clear()
    downloadZipBtn.classList.add('hidden')

    // Re-render to reset UI state
    renderMockups(state.mockups)
  }

  // Attach Reset to Options
  overrideColorCheck.addEventListener('change', (e) => {
    // Update visual state
    if (e.target.checked) {
      colorInputContainer.classList.remove('opacity-50')
    } else {
      colorInputContainer.classList.add('opacity-50')
    }
    resetGenerationState()
  })

  // Auto-enable on interaction
  function autoEnableColor() {
    if (!overrideColorCheck.checked) {
      overrideColorCheck.checked = true
      colorInputContainer.classList.remove('opacity-50')
      resetGenerationState()
    }
  }

  overrideColorPicker.addEventListener('click', autoEnableColor)
  overrideColorText.addEventListener('focus', autoEnableColor)

  overrideColorPicker.addEventListener('input', (e) => {
    overrideColorText.value = e.target.value
    // Debounce reset for color picker dragging? 
    // For now, reset on change (mouse up) might be better, but 'input' is live.
    // Let's use 'change' for reset to avoid flickering re-renders if we were auto-generating.
    // But since we require manual generation, 'input' is fine for UI, but maybe 'change' for reset.
  })

  overrideColorPicker.addEventListener('change', resetGenerationState)

  overrideColorText.addEventListener('change', (e) => {
    overrideColorPicker.value = e.target.value
    resetGenerationState()
  })

  overridePlacement.addEventListener('change', resetGenerationState)
  overrideVertical.addEventListener('change', resetGenerationState)
  overrideHorizontal.addEventListener('change', resetGenerationState)

  function getOverrides() {
    const overrides = {}
    if (overrideColorCheck.checked) {
      overrides.productColor = overrideColorPicker.value
    }
    if (overridePlacement.value !== 'default') {
      overrides.placement = overridePlacement.value
    }
    if (overrideVertical.value !== 'default') {
      overrides.verticalAlign = overrideVertical.value
    }
    if (overrideHorizontal.value !== 'default') {
      overrides.horizontalAlign = overrideHorizontal.value
    }
    return overrides
  }

  // 4. Load Mockups
  async function loadMockups(reset = false) {
    if (reset) {
      state.mockups = []
      state.nextPage = null
      grid.innerHTML = ''
      state.isLoading = true
      loadMoreBtn.classList.add('hidden')

      // Reset generated state on filter
      state.generatedMockups.clear()
      if (downloadZipBtn) downloadZipBtn.classList.add('hidden')
    }

    try {
      // Fetch both public and user's own templates
      // Note: This simple implementation fetches the first page of both. 
      // For a more robust solution with pagination, we'd need more complex state management.
      // For now, we'll fetch public ones (paginated) and ALL user ones (assuming reasonable count)

      const [publicData, userData] = await Promise.all([
        getPublicMockups({ search: state.searchQuery }),
        getAllMockups({ search: state.searchQuery })
      ])

      let newMockups = [...(publicData.results || []), ...(userData.results || [])]

      // Deduplicate by ID
      newMockups = Array.from(new Map(newMockups.map(m => [m.id, m])).values())

      // Filter out drafts (incomplete mockups)
      newMockups = newMockups.filter(m => m.base_image_url && m.mask_image)

      if (reset) {
        state.mockups = newMockups
      } else {
        // If not reset, we need to be careful not to duplicate existing ones
        // This logic is a bit simplified for the "Load More" case which currently only supports public pagination
        // Ideally we'd disable "Load More" or handle it better, but for now let's just append unique ones
        const existingIds = new Set(state.mockups.map(m => m.id))
        const uniqueNew = newMockups.filter(m => !existingIds.has(m.id))
        state.mockups = [...state.mockups, ...uniqueNew]
      }

      state.nextPage = publicData.next // Only paginate public ones for now

      renderMockups(state.mockups) // Re-render all to ensure order/dedup

      // Update counts
      header.querySelector('#results-count').textContent = `Showing ${state.mockups.length} templates`

      // Handle Load More
      if (state.nextPage) {
        loadMoreBtn.classList.remove('hidden')
        state.nextPage = state.nextPage.replace('http://localhost:8000', '')
      } else {
        loadMoreBtn.classList.add('hidden')
      }

    } catch (error) {
      console.error('Error loading mockups:', error)
    } finally {
      state.isLoading = false
    }
  }

  loadMoreBtn.querySelector('button').addEventListener('click', () => loadMockups(false))

  // 4. Render Mockups
  function renderMockups(mockups) {
    grid.innerHTML = '' // Clear existing

    mockups.forEach(mockup => {
      // Determine how many cards to render for this template
      // If no files selected, render 1 placeholder.
      // If N files selected, render N cards.
      const filesToRender = state.productFiles.length > 0 ? state.productFiles : [null]

      filesToRender.forEach((file, index) => {
        const cardId = file ? `${mockup.id}-${index}` : mockup.id
        const isGenerated = state.generatedMockups.has(cardId)

        const card = document.createElement('div')
        card.className = 'bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col animate-fade-in'
        card.dataset.id = cardId

        // If multiple files, maybe show which one?
        // For now, just the mockup.

        card.innerHTML = `
                <div class="relative bg-gray-100 overflow-hidden group w-full pt-[100%]">
                    <div class="absolute inset-0 flex items-center justify-center z-0">
                        <div class="animate-spin rounded-full h-8 w-8 border-4 border-gray-200 border-t-primary-600"></div>
                    </div>
                    <!-- Base Image / Result Image -->
                    <img src="${mockup.thumbnail || mockup.base_image_url}" 
                        class="absolute inset-0 w-full h-full object-contain z-10 opacity-0 transition-opacity duration-300" 
                        id="preview-${cardId}"
                        onload="this.classList.remove('opacity-0'); this.previousElementSibling.classList.add('hidden')"
                        onerror="this.previousElementSibling.classList.add('hidden')" />
                    
                    <!-- Preview Thumbnail (Hover) -->
                    <img src="${mockup.preview_thumbnail || '/images/placeholder.webp'}" class="placeholder-overlay absolute inset-0 w-full h-full object-contain opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none z-10" />

                    <!-- Overlay Actions -->
                    <div class="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center space-x-2 z-20">
                        <button class="p-2 bg-primary-600 rounded-full hover:bg-primary-700 text-white shadow-lg generate-single-btn transform hover:scale-110 transition-transform ${isGenerated ? 'hidden' : ''}" title="Generate Mockup">
                            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                            </svg>
                        </button>
                        <button class="p-2 bg-white rounded-full hover:bg-gray-100 text-gray-900 shadow-lg download-btn ${isGenerated ? '' : 'hidden'} transform hover:scale-110 transition-transform" title="Download">
                            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                            </svg>
                        </button>
                        <button class="p-2 bg-white rounded-full hover:bg-gray-100 text-gray-900 shadow-lg config-btn ${isGenerated ? '' : 'hidden'} transform hover:scale-110 transition-transform" title="Configure">
                            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.96-.584 1.724-1.065 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>
                            </svg>
                        </button>
                    </div>

                    <!-- Status Badge -->
                    <div class="absolute top-2 right-2 status-badge ${isGenerated ? '' : 'hidden'} z-30">
                        ${isGenerated ? `<span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">Done</span>` : ''}
                    </div>
                    
                    <!-- File Index Badge (if multiple) -->
                    ${state.productFiles.length > 1 ? `<div class="absolute top-2 left-2 z-30"><span class="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-600">Img ${index + 1}</span></div>` : ''}
                </div>
                <div class="p-4 border-t border-gray-100 relative z-30 bg-white">
                    <div class="flex flex-wrap gap-1 mt-2">
                        ${(mockup.tags || []).slice(0, 5).map(tag => `<span class="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded">${tag}</span>`).join('')}
                    </div>
                </div>
            `

        // Single Generation
        const generateSingleBtn = card.querySelector('.generate-single-btn')
        generateSingleBtn.addEventListener('click', async (e) => {
          e.stopPropagation()
          if (!file) {
            alert('Please upload a graphic first (Step 1)')
            return
          }

          const badge = card.querySelector('.status-badge')
          badge.classList.remove('hidden')
          badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-primary-100 text-primary-800">Processing</span>`

          try {
            const overrides = getOverrides()
            const result = await generateMockup(mockup, file, overrides)
            const img = card.querySelector(`#preview-${cardId}`)
            img.src = result.url

            // Remove placeholder so result is visible on hover
            const placeholder = card.querySelector('.placeholder-overlay')
            if (placeholder) placeholder.remove()

            const downloadBtn = card.querySelector('.download-btn')
            downloadBtn.classList.remove('hidden')

            badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">Done</span>`

            // Save to history
            const signature = `${file.name}-${file.size}-${file.lastModified}`
            await generationHistory.save(mockup, result.blob, signature)

            // Mark as generated
            state.generatedMockups.add(cardId)
            generateSingleBtn.classList.add('hidden')

            const configBtn = card.querySelector('.config-btn')
            if (configBtn) configBtn.classList.remove('hidden')

          } catch (err) {
            console.error(err)
            badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800">Error</span>`
          }
        })

        // Individual Download
        const downloadBtn = card.querySelector('.download-btn')
        downloadBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          const img = card.querySelector(`#preview-${cardId}`)
          const link = document.createElement('a')
          link.download = `mockup_${mockup.id}_${index + 1}.png`
          link.href = img.src
          link.click()
          link.click()
        })

        // Config Button
        const configBtn = card.querySelector('.config-btn')
        configBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          if (!file) return
          openSimplifiedEditor(mockup, file, cardId)
        })

        grid.appendChild(card)
      })
    })
  }

  // 5. Batch Generation
  const progressBar = sidebar.querySelector('#progress-bar')
  const progressText = sidebar.querySelector('#progress-text')
  const progressPercent = sidebar.querySelector('#progress-percent')
  const progressContainer = sidebar.querySelector('#progress-container')

  generateBtn.addEventListener('click', startBatchGeneration)
  stopBtn.addEventListener('click', () => {
    batchProcessor.stop()
    stopBtn.classList.add('hidden')
    generateBtn.disabled = false
    progressText.textContent = 'Stopped'
  })

  async function startBatchGeneration() {
    if (state.productFiles.length === 0 || state.mockups.length === 0) return

    generateBtn.disabled = true
    stopBtn.classList.remove('hidden')
    progressContainer.classList.remove('hidden')

    // Build Queue: All combinations of (Mockup x File) that haven't been generated
    const queue = []
    state.mockups.forEach(m => {
      state.productFiles.forEach((f, i) => {
        const id = `${m.id}-${i}`
        if (!state.generatedMockups.has(id)) {
          queue.push({ mockup: m, file: f, id: id, fileIndex: i })
        }
      })
    })

    if (queue.length === 0) {
      alert('All visible templates have already been generated for these images.')
      generateBtn.disabled = false
      stopBtn.classList.add('hidden')
      progressContainer.classList.add('hidden')
      return
    }

    batchProcessor.addToQueue(queue)

    batchProcessor.onProgress = (progress) => {
      progressBar.style.width = `${progress.percent}%`
      progressPercent.textContent = `${progress.percent}%`
      progressText.textContent = `Generating ${progress.current}/${progress.total}`
    }

    batchProcessor.onItemComplete = async (item, result) => {
      // item is { mockup, file, id, fileIndex }
      const card = grid.querySelector(`[data-id="${item.id}"]`)
      if (card) {
        const img = card.querySelector(`#preview-${item.id}`)
        img.src = result.url

        const downloadBtn = card.querySelector('.download-btn')
        downloadBtn.classList.remove('hidden')

        // Remove placeholder so result is visible on hover
        const placeholder = card.querySelector('.placeholder-overlay')
        if (placeholder) placeholder.remove()

        const badge = card.querySelector('.status-badge')
        badge.classList.remove('hidden')
        badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">Done</span>`

        // Save to history
        const signature = `${item.file.name}-${item.file.size}-${item.file.lastModified}`
        await generationHistory.save(item.mockup, result.blob, signature)

        // Mark as generated
        state.generatedMockups.add(item.id)

        const generateSingleBtn = card.querySelector('.generate-single-btn')
        if (generateSingleBtn) generateSingleBtn.classList.add('hidden')

        const configBtn = card.querySelector('.config-btn')
        if (configBtn) configBtn.classList.remove('hidden')

        // Auto-Scroll
        card.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }

    batchProcessor.onError = (error, index) => {
      console.error(`Error generating item ${index}:`, error)
      // Note: index here is queue index, but we need the item from the queue
      // BatchProcessor doesn't pass item to onError currently? 
      // Assuming BatchProcessor logic: onError(error, index)
      // We can't easily map back to card without modifying BatchProcessor or tracking queue.
      // But we can try to find the card if we knew the ID.
      // For now, let's skip visual error update or improve BatchProcessor later.
    }

    batchProcessor.onComplete = () => {
      generateBtn.disabled = false
      stopBtn.classList.add('hidden')
      progressText.textContent = 'Completed!'
      setTimeout(() => {
        progressContainer.classList.add('hidden')
        progressBar.style.width = '0%'
      }, 3000)

      if (state.generatedMockups.size > 0) {
        downloadZipBtn.classList.remove('hidden')
      }
    }

    downloadZipBtn.addEventListener('click', async () => {
      const generatedIds = Array.from(state.generatedMockups)
      if (generatedIds.length === 0) return

      // Show Progress Overlay
      const overlay = document.createElement('div')
      overlay.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50'
      overlay.innerHTML = `
            <div class="bg-white p-6 rounded-lg shadow-xl text-center">
                <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600 mx-auto mb-4"></div>
                <h3 class="text-lg font-medium text-gray-900">Creating ZIP...</h3>
                <p class="text-sm text-gray-500 mt-2" id="zip-progress">Processing 0/${generatedIds.length}</p>
            </div>
        `
      document.body.appendChild(overlay)

      try {
        const zip = new JSZip()
        const progressText = overlay.querySelector('#zip-progress')

        // Collect blobs from DOM images
        // Note: We can't easily get blobs from DOM img src if it's a blob URL unless we fetch it back
        // But blob URLs are internal. fetch(blobUrl) works.

        let processed = 0
        for (const id of generatedIds) {
          const img = grid.querySelector(`#preview-${id}`)
          if (img && img.src) {
            try {
              const response = await fetch(img.src)
              const blob = await response.blob()
              // Construct filename: mockup_{id}.png
              // If we have file info, maybe better name?
              // id is composite: mockupId-fileIndex
              const name = `mockup_${id}.png`
              zip.file(name, blob)
            } catch (e) {
              console.error(`Failed to fetch blob for ${id}`, e)
            }
          }
          processed++
          if (processed % 5 === 0) {
            progressText.textContent = `Processing ${processed}/${generatedIds.length}`
          }
        }

        progressText.textContent = 'Compressing...'
        const content = await zip.generateAsync({ type: 'blob' })

        const link = document.createElement('a')
        link.href = URL.createObjectURL(content)
        link.download = `generated_mockups_${new Date().toISOString().slice(0, 10)}.zip`
        link.click()

      } catch (error) {
        console.error('ZIP Error:', error)
        alert('Failed to create ZIP file.')
      } finally {
        document.body.removeChild(overlay)
      }
    })

    await batchProcessor.start(async (item) => {
      const card = grid.querySelector(`[data-id="${item.id}"]`)
      if (card) {
        const badge = card.querySelector('.status-badge')
        badge.classList.remove('hidden')
        badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-primary-100 text-primary-800">Processing</span>`
      }
      return await generateMockup(item.mockup, item.file, getOverrides())
    })
  }

  // --- UNIVERSAL GENERATOR LOGIC (Reused) ---
  async function generateMockup(mockup, productFile, overrides = {}) {
    // Fetch full details if mask_image is missing (likely due to list view optimization)
    if (!mockup.mask_image) {
      try {
        const fullMockup = await getMockupDetail(mockup.id)
        if (fullMockup.mask_image) {
          mockup = fullMockup
        }
      } catch (e) {
        console.error("Failed to fetch full mockup details", e)
      }
    }

    const productImg = await loadImageFromFile(productFile)

    // Use shared renderer
    const result = await renderMockup(mockup, productImg, { overrides })
    return result
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = URL.createObjectURL(file)
    })
  }

  // --- SIMPLIFIED EDITOR ---
  async function openSimplifiedEditor(mockup, file, cardId) {
    console.log('Open Editor for', mockup.id, file.name)


    // Parse Config
    const rawConfig = typeof mockup.config_json === 'string' ? JSON.parse(mockup.config_json) : (mockup.config_json || {})

    // 1. Setup State
    // Determine initial placement from overrides or config
    let initialPlacement = 'fit'
    if (overridePlacement.value !== 'default') {
      initialPlacement = overridePlacement.value
    } else if (rawConfig.transform?.placement) {
      initialPlacement = rawConfig.transform.placement
    }

    // Determine initial color from overrides or config
    let initialColor = '#ffffff'
    if (overrideColorCheck.checked) {
      initialColor = overrideColorPicker.value
    } else if (rawConfig.transform?.productColor) {
      initialColor = rawConfig.transform.productColor
    }

    let editorState = {
      offsets: { x: 0, y: 0 },
      placement: initialPlacement,
      color: initialColor,
      scaleFactors: { x: 1, y: 1 }
    }

    // Check if we have a saved state for this card
    if (state.cardStates && state.cardStates[cardId]) {
      // Restore saved state
      const saved = state.cardStates[cardId]
      editorState = { ...editorState, ...saved }
      // Ensure scaleFactors are recalculated later or just trust saved?
      // Better to recalculate scaleFactors based on current container size just in case window resized.
      // So we keep offsets, placement, color.
    }

    // Load Image to get dimensions
    const img = await loadImageFromFile(file)
    const imageAspect = img.width / img.height


    // Helper to get Quad Aspect
    const getQuadAspect = (config) => {
      let points = []
      if (config.transform?.type === 'bend' && config.transform.bendConfig) {
        points = config.transform.bendConfig.points
      } else if (config.mask?.points) {
        const raw = config.mask.points
        if (Array.isArray(raw[0])) { points = raw.map(p => ({ x: p[0], y: p[1] })) }
        else if (typeof raw[0] === 'number') { for (let i = 0; i < raw.length; i += 2) points.push({ x: raw[i], y: raw[i + 1] }) }
        else { points = raw }
      }
      if (points.length < 4) return 1
      const dist = (a, b) => Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2))
      return ((dist(points[0], points[1]) + dist(points[3], points[2])) / 2) / ((dist(points[0], points[3]) + dist(points[1], points[2])) / 2)
    }
    const quadAspect = getQuadAspect(rawConfig)

    // Set Initial State from Config/Defaults
    // Resolve 'auto' placement
    if (editorState.placement === 'auto') {
      const hasTransparency = transformEngine.detectTransparency(img)
      editorState.placement = hasTransparency ? 'fit' : 'cover'
    }

    // Create Modal
    const modal = document.createElement('div')
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-90'
    modal.innerHTML = `
        <div class="bg-white w-full h-full md:w-[90%] md:h-[90%] md:rounded-lg overflow-hidden flex flex-col relative">
            <!-- Header -->
            <div class="px-4 py-3 border-b border-gray-200 flex justify-between items-center bg-white z-10">
                <h3 class="font-medium text-gray-900">Configure Mockup</h3>
                <button id="close-editor-btn" class="p-2 hover:bg-gray-100 rounded-full">
                    <svg class="h-6 w-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
            </div>
            
            <!-- Content -->
            <div class="flex-1 flex flex-col md:flex-row overflow-hidden">
                <!-- Canvas Area -->
                <div class="flex-1 bg-gray-100 relative overflow-hidden flex items-center justify-center" id="editor-canvas-container">
                    <div id="editor-spinner" class="hidden absolute inset-0 z-50 flex items-center justify-center bg-white bg-opacity-50">
                        <div class="animate-spin rounded-full h-10 w-10 border-4 border-gray-300 border-t-primary-600"></div>
                    </div>
                    <img id="editor-preview" class="max-w-full max-h-full object-contain pointer-events-none select-none z-10 shadow-lg" />
                    
                    <!-- Interaction Layer -->
                    <div id="interaction-layer" class="absolute inset-0 cursor-move touch-none z-20">
                        <!-- Vector Arrow (Visual Indicator) -->
                        <svg id="drag-vector" class="absolute inset-0 pointer-events-none hidden" style="overflow: visible;">
                            <defs>
                                <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">
                                    <polygon points="0 0, 10 3.5, 0 7" fill="#ef4444" />
                                </marker>
                            </defs>
                            <line x1="0" y1="0" x2="0" y2="0" stroke="#ef4444" stroke-width="2" marker-end="url(#arrowhead)" />
                        </svg>
                    </div>
                </div>

                <!-- Controls -->
                <div class="w-full md:w-80 bg-white border-t md:border-t-0 md:border-r border-gray-200 p-6 flex flex-col space-y-6 z-30 overflow-y-auto">
                    
                    <!-- Placement -->
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-2">Placement</label>
                        <div class="flex bg-gray-100 p-1 rounded-lg">
                            <button class="flex-1 py-2 text-sm font-medium rounded-md transition-colors ${editorState.placement === 'fit' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-900'}" id="mode-fit">Fit</button>
                            <button class="flex-1 py-2 text-sm font-medium rounded-md transition-colors ${editorState.placement === 'cover' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-900'}" id="mode-cover">Cover</button>
                        </div>
                    </div>

                    <!-- Color -->
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-2">Product Color</label>
                        <div class="flex items-center space-x-3">
                            <input type="color" id="editor-color" class="h-10 w-10 p-0 border border-gray-300 rounded cursor-pointer" value="${editorState.color}">
                            <button id="reset-color" class="text-xs text-gray-500 underline">Reset</button>
                        </div>
                    </div>

                    <!-- Reset Position -->
                    <div>
                         <button id="reset-pos-btn" class="w-full py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50">
                            Reset Position
                         </button>
                    </div>

                    <div class="flex-1"></div>

                    <!-- Actions -->
                    <div class="flex space-x-3 pt-4 border-t border-gray-100">
                        <button id="download-editor-btn" class="flex-1 py-2 border border-gray-300 text-gray-700 rounded-md font-medium hover:bg-gray-50">
                            Download
                        </button>
                        <button id="save-editor-btn" class="flex-1 py-2 bg-primary-600 text-white rounded-md font-medium hover:bg-primary-700">
                            Update Card
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `
    document.body.appendChild(modal)

    // Elements
    const preview = modal.querySelector('#editor-preview')
    const spinner = modal.querySelector('#editor-spinner')
    const dragVector = modal.querySelector('#drag-vector')
    const dragLine = dragVector.querySelector('line')
    const interactionLayer = modal.querySelector('#interaction-layer')
    const container = modal.querySelector('#editor-canvas-container')

    // --- RENDER FUNCTION ---
    const updatePreview = async () => {
      spinner.classList.remove('hidden')
      try {
        const result = await renderMockup(mockup, img, {
          overrides: {
            placement: editorState.placement,
            productColor: editorState.color,
            offsets: editorState.offsets
          },
          force512: true // Faster preview
        })
        preview.src = result.url
      } catch (e) {
        console.error("Preview render failed", e)
      } finally {
        spinner.classList.add('hidden')
      }
    }

    // Initial Render
    await updatePreview()

    // --- DRAG LOGIC ---
    let isDragging = false
    let startX, startY
    let startOffsets = { x: 0, y: 0 }

    const updateScaleFactors = () => {
      const w = container.offsetWidth
      const h = container.offsetHeight

      // Calculate the actual displayed image dimensions
      const containerAspect = w / h
      let displayedW, displayedH

      if (imageAspect > containerAspect) {
        // Image is wider than container (constrained by width)
        displayedW = w
        displayedH = w / imageAspect
      } else {
        // Image is taller than container (constrained by height)
        displayedH = h
        displayedW = h * imageAspect
      }

      if (editorState.placement === 'fit') {
        editorState.scaleFactors = { x: 1 / w, y: 1 / h }
      } else {
        // Cover mode: Estimate UV window size
        let uv_w = 1, uv_h = 1
        if (imageAspect > quadAspect) {
          uv_w = quadAspect / imageAspect
        } else {
          uv_h = imageAspect / quadAspect
        }
        editorState.scaleFactors = { x: uv_w / w, y: uv_h / h }
      }

      return { displayedW, displayedH }
    }

    const updateDragVector = (currentX, currentY) => {
      // Draw arrow from startX, startY to currentX, currentY
      // Coordinates need to be relative to the SVG/Container
      const rect = container.getBoundingClientRect()
      const x1 = startX - rect.left
      const y1 = startY - rect.top
      const x2 = currentX - rect.left
      const y2 = currentY - rect.top

      dragLine.setAttribute('x1', x1)
      dragLine.setAttribute('y1', y1)
      dragLine.setAttribute('x2', x2)
      dragLine.setAttribute('y2', y2)
    }

    const onPointerDown = (e) => {
      isDragging = true
      startX = e.clientX || e.touches[0].clientX
      startY = e.clientY || e.touches[0].clientY
      startOffsets = { ...editorState.offsets }

      updateScaleFactors()
      // Initialize vector
      updateDragVector(startX, startY)
      dragVector.classList.remove('hidden')
    }

    const onPointerMove = (e) => {
      if (!isDragging) return
      e.preventDefault()

      const clientX = e.clientX || e.touches[0].clientX
      const clientY = e.clientY || e.touches[0].clientY

      const deltaX = clientX - startX
      const deltaY = clientY - startY

      if (editorState.placement === 'fit') {
        editorState.offsets.x = startOffsets.x + deltaX / container.offsetWidth
        editorState.offsets.y = startOffsets.y + deltaY / container.offsetHeight
      } else {
        editorState.offsets.x = startOffsets.x + deltaX * editorState.scaleFactors.x
        editorState.offsets.y = startOffsets.y + deltaY * editorState.scaleFactors.y
      }

      updateDragVector(clientX, clientY)
    }

    const onPointerUp = async () => {
      if (!isDragging) return
      isDragging = false
      dragVector.classList.add('hidden')

      await updatePreview()
    }


    interactionLayer.addEventListener('mousedown', onPointerDown)
    interactionLayer.addEventListener('touchstart', onPointerDown)

    window.addEventListener('mousemove', onPointerMove)
    window.addEventListener('touchmove', onPointerMove, { passive: false })

    window.addEventListener('mouseup', onPointerUp)
    window.addEventListener('touchend', onPointerUp)

    // --- CONTROLS ---
    const modeFitBtn = modal.querySelector('#mode-fit')
    const modeCoverBtn = modal.querySelector('#mode-cover')

    const setPlacement = (mode) => {
      editorState.placement = mode
      // Update UI
      if (mode === 'fit') {
        modeFitBtn.className = 'flex-1 py-2 text-sm font-medium rounded-md transition-colors bg-white shadow-sm text-gray-900'
        modeCoverBtn.className = 'flex-1 py-2 text-sm font-medium rounded-md transition-colors text-gray-500 hover:text-gray-900'
      } else {
        modeFitBtn.className = 'flex-1 py-2 text-sm font-medium rounded-md transition-colors text-gray-500 hover:text-gray-900'
        modeCoverBtn.className = 'flex-1 py-2 text-sm font-medium rounded-md transition-colors bg-white shadow-sm text-gray-900'
      }
      updatePreview()
    }

    modeFitBtn.onclick = () => {
      editorState.offsets = { x: 0, y: 0 }
      setPlacement('fit')
    }
    modeCoverBtn.onclick = () => {
      editorState.offsets = { x: 0, y: 0 }
      setPlacement('cover')
    }

    // Initialize Buttons
    setPlacement(editorState.placement)

    const colorInput = modal.querySelector('#editor-color')
    const resetColorBtn = modal.querySelector('#reset-color')

    colorInput.onchange = (e) => {
      editorState.color = e.target.value
      updatePreview()
    }

    resetColorBtn.onclick = () => {
      editorState.color = '#ffffff' // Default white? Or original?
      colorInput.value = '#ffffff'
      updatePreview()
    }

    modal.querySelector('#reset-pos-btn').onclick = () => {
      editorState.offsets = { x: 0, y: 0 }
      updatePreview()
    }

    // --- SAVE & CLOSE ---
    // --- SAVE & CLOSE ---
    modal.querySelector('#save-editor-btn').onclick = async () => {
      // Render High Quality
      spinner.classList.remove('hidden')
      try {
        const result = await renderMockup(mockup, img, {
          overrides: {
            placement: editorState.placement,
            productColor: editorState.color,
            offsets: editorState.offsets
          }
        })

        // Save State
        if (!state.cardStates) state.cardStates = {}
        state.cardStates[cardId] = {
          placement: editorState.placement,
          color: editorState.color,
          offsets: { ...editorState.offsets }
        }

        // Update Card Image
        const cardImg = document.querySelector(`[data-id="${cardId}"] img`)
        if (cardImg) cardImg.src = result.url

        // Close
        cleanup()
      } catch (e) {
        console.error(e)
      } finally {
        spinner.classList.add('hidden')
      }
    }

    modal.querySelector('#download-editor-btn').onclick = async () => {
      spinner.classList.remove('hidden')
      try {
        const result = await renderMockup(mockup, img, {
          overrides: {
            placement: editorState.placement,
            productColor: editorState.color,
            offsets: editorState.offsets
          }
        })

        // Save State (also for download?) - Maybe not strictly necessary for download but good for consistency
        if (!state.cardStates) state.cardStates = {}
        state.cardStates[cardId] = {
          placement: editorState.placement,
          color: editorState.color,
          offsets: { ...editorState.offsets }
        }

        const link = document.createElement('a')
        link.download = `mockup_${mockup.id}_edited.png`
        link.href = result.url
        link.click()
      } catch (e) {
        console.error(e)
      } finally {
        spinner.classList.add('hidden')
      }
    }

    const cleanup = () => {
      window.removeEventListener('mousemove', onPointerMove)
      window.removeEventListener('touchmove', onPointerMove)
      window.removeEventListener('mouseup', onPointerUp)
      window.removeEventListener('touchend', onPointerUp)
      document.body.removeChild(modal)
    }

    modal.querySelector('#close-editor-btn').onclick = cleanup
  }

  // Initial Load
  loadMockups()

  return container
}