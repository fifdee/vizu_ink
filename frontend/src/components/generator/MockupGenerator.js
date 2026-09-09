import { loadImage } from '../../utils/images.js'

/*
 * Mockup Generator - Bulk Generation Version
 */
import { getPublicMockups, getPublicMockupDetail, toggleFavorite, approveMockup, rejectMockup, createTemplate } from '../../services/mockupApi.js'
import { isAuthenticated, getUserRole } from '../../services/auth.js'
import { BatchProcessor } from '../../services/BatchProcessor.js'
import { renderMockup } from '../../services/mockupRenderer.js'
import { createTemplatePreviewLoader } from '../../services/templatePreview.js'
import { transformEngine } from '../../services/transformEngine.js'
import { generationHistory } from '../../services/GenerationHistoryService.js'
import { ensureResolution } from '../../services/ResolutionHelper.js'
import { showToast } from '../../utils/toast.js'
import { getSubscriptionStatus } from '../../services/subscription.js'
import JSZip from 'jszip'

export const MockupGenerator = () => {
  const attachTemplatePreview = createTemplatePreviewLoader()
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
    cardStates: {}, // Map<cardId, editorState>
    filterMode: 'all', // 'all' or 'favorites'
    hasWatermark: true // Free tier by default, updated from subscription check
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
      <div class="flex items-center justify-between mb-2">
        <label class="text-sm font-medium text-gray-700">1. Upload Graphic</label>
        <button id="load-samples-btn" class="text-xs text-primary-600 hover:text-primary-700 hover:underline transition-colors">
          sample images
        </button>
      </div>
      <div class="relative group">
        <label for="product-upload" class="sr-only">Upload graphic files</label>
        <input type="file" id="product-upload" accept="image/*" multiple
          class="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" />
        <div class="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center hover:border-primary-500 transition-colors" id="drop-zone">
          <div id="upload-placeholder">
            <svg class="mx-auto h-8 w-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <p class="mt-1 text-xs text-gray-500">Click or drag image</p>
          </div>
          <img id="product-preview" class="hidden max-h-32 mx-auto rounded shadow-sm object-contain" alt="Uploaded graphic preview" />
        </div>
      </div>
    </div>

    <!-- 2. Filter Mockups -->
    <!-- 2. Filter Mockups -->
    <div id="filter-section">
      <label class="block text-sm font-medium text-gray-700 mb-2">2. Filter Templates</label>

      <div class="flex space-x-2 mb-2">
        <button id="filter-all-btn" class="flex-1 py-1.5 text-xs font-medium rounded-md bg-primary-600 text-white shadow-sm transition-colors">All Templates</button>
        <button id="filter-fav-btn" class="flex-1 py-1.5 text-xs font-medium rounded-md bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 transition-colors">Favorites</button>
      </div>

      <div class="relative">
        <label for="tag-search" class="sr-only">Search templates by tag</label>
        <input type="text" id="tag-search" placeholder="Search tags (e.g. mug, shirt)..."
          class="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500" />
        <svg class="absolute left-3 top-2.5 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
    </div>

    <!-- 3. Generation Options -->
    <div>
      <div class="flex items-center justify-between mb-3">
        <h3 class="text-sm font-medium text-gray-700" id="gen-options-header">3. Generation Options</h3>
        <button id="reset-defaults-btn" class="text-[10px] text-gray-400 hover:text-primary-600 underline">Defaults</button>
      </div>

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
          <input type="color" id="override-color-picker" value="#c36dbe" class="h-8 w-8 p-0 border border-gray-300 rounded cursor-pointer">
            <input type="text" id="override-color-text" value="#c36dbe" class="flex-1 text-xs border border-gray-300 rounded px-2 py-1.5">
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

          <!-- Output Format -->
          <div>
            <label class="block text-xs font-medium text-gray-600 mb-1">Output Format</label>
            <select id="output-format" class="w-full text-xs border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500">
              <option value="jpeg">JPEG (Default)</option>
              <option value="png">PNG (Lossless)</option>
              <option value="webp">WebP (Efficient)</option>
            </select>
          </div>

          <!-- Output Resolution -->
          <div>
            <div class="flex items-center space-x-1 mb-1">
              <label class="block text-xs font-medium text-gray-600">Output Resolution</label>
              <div class="relative group cursor-help">
                <svg class="h-3 w-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 w-48 bg-gray-900 text-white text-[10px] rounded p-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                  Higher resolution (4K) takes significantly longer to generate. 2K is recommended for most uses.
                  <div class="absolute top-full left-1/2 transform -translate-x-1/2 border-4 border-transparent border-t-gray-900"></div>
                </div>
              </div>
            </div>
            <select id="output-resolution" class="w-full text-xs border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500">
              <option value="2k">2K (Medium) - Default</option>
              <option value="1k">1K (Low)</option>
              <option value="4k" id="resolution-4k-option">4K (High) 🔒 PRO</option>
            </select>
            <a href="#pricing" class="hidden text-[10px] text-primary-600 hover:underline mt-1" id="upgrade-4k-link">
              ✨ Upgrade to PRO for 4K
            </a>
          </div>

          <!-- Multi-Layer Mode -->
          <div>
            <div class="flex items-center space-x-1 mb-1">
              <label class="block text-xs font-medium text-gray-600">Multi-Layer Graphics</label>
              <div class="relative group cursor-help">
                <svg class="h-3 w-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 w-56 bg-gray-900 text-white text-[10px] rounded p-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                  For templates with multiple print areas. "Mix" creates variations using different graphics on each layer.
                  <div class="absolute top-full left-1/2 transform -translate-x-1/2 border-4 border-transparent border-t-gray-900"></div>
                </div>
              </div>
            </div>
            <select id="multi-layer-mode" class="w-full text-xs border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500">
              <option value="same">Same Image on All Layers</option>
              <option value="mix">Mix Different Graphics</option>
            </select>
          </div>

          <!-- Mix Limit (shown only when Mix mode selected) -->
          <div id="mix-limit-section" class="hidden">
            <div class="flex justify-between mb-1">
              <label class="text-xs font-medium text-gray-600">Max Combinations</label>
              <span class="text-xs text-gray-500" id="mix-limit-val">20</span>
            </div>
            <input type="range" id="mix-limit" min="5" max="60" value="20" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-primary-600">
            <p class="text-[10px] text-gray-400 mt-1 italic">Limit permutations per template to avoid too many cards.</p>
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
          <button id="stop-btn" class="hidden px-4 py-2 bg-red-100 text-red-700 rounded hover:bg-red-200 transition-colors font-medium flex items-center justify-center" title="Stop Generation" aria-label="Stop generation">
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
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

  </div>
`

  // --- MAIN CONTENT (Grid) ---
  const main = document.createElement('div')
  main.className = 'flex-1 flex flex-col h-auto lg:h-full overflow-visible lg:overflow-hidden'

  const header = document.createElement('div')
  header.className = 'bg-white border-b border-gray-200 px-8 py-4 flex justify-between items-center flex-shrink-0'
  header.innerHTML = `
  <h1 class="text-xl font-semibold text-gray-800">Templates</h1>
  <div class="flex items-center space-x-4">
    <div class="relative group">
      <button id="home-share-btn" class="text-sm font-medium text-gray-500 hover:text-gray-700 flex items-center transition-colors">
        <span>Share Vizu</span>
        <svg class="w-4 h-4 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg>
      </button>
      
      <!-- Dropdown -->
      <div class="absolute right-0 top-full pt-2 w-48 hidden group-hover:block z-50">
        <div class="bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden text-sm">
          <button id="home-share-copy" class="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center text-gray-700 transition-colors">
             <svg class="w-4 h-4 mr-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
             Copy Link
          </button>
          <div class="h-px bg-gray-100 my-1"></div>
          <button id="home-share-fb" class="w-full text-left px-4 py-2 hover:bg-blue-50 flex items-center text-gray-700 hover:text-blue-600 transition-colors">
             <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.791-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
             Facebook
          </button>
           <button id="home-share-x" class="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center text-gray-700 hover:text-black transition-colors">
             <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
             X (Twitter)
          </button>
          <button id="home-share-li" class="w-full text-left px-4 py-2 hover:bg-blue-50 flex items-center text-gray-700 hover:text-blue-700 transition-colors">
             <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
             LinkedIn
          </button>
          <button id="home-share-pin" class="w-full text-left px-4 py-2 hover:bg-red-50 flex items-center text-gray-700 hover:text-red-600 transition-colors">
             <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.399.165-1.493-.69-2.433-2.852-2.433-4.587 0-3.738 2.724-7.17 7.85-7.17 4.12 0 7.322 2.996 7.322 6.996 0 4.171-2.611 7.53-6.245 7.53-1.219 0-2.365-.635-2.758-1.386 0 0-.602 2.265-.747 2.818-.269 1.045-1.002 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.367 18.62 0 12.017 0z"/></svg>
             Pinterest
          </button>
        </div>
      </div>
    </div>
    <div class="h-6 w-px bg-gray-200"></div>
    <div class="text-sm text-gray-500" id="results-count">Showing 0 templates</div>
  </div>
`

  const gridContainer = document.createElement('div')
  gridContainer.className = 'flex-1 p-8 overflow-visible lg:overflow-y-auto'
  gridContainer.id = 'mockup-grid'

  const grid = document.createElement('div')
  grid.className = 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 pb-8'
  gridContainer.appendChild(grid)

  // Anonymous Prompt
  const anonymousPrompt = document.createElement('div')
  anonymousPrompt.className = 'bg-gradient-to-r from-primary-50 to-indigo-50 border border-primary-100 rounded-xl p-8 text-center mb-8 hidden shadow-sm'
  anonymousPrompt.innerHTML = `
  <div class="max-w-xl mx-auto">
        <h3 class="text-xl font-bold text-gray-900 mb-2">Create unlimited mockups for free!</h3>
        <p class="text-gray-600 mb-6">You are viewing the latest 6 templates. Sign up for a free account to access hundreds of premium templates and save your creations.</p>
        <a href="#register" class="inline-flex items-center justify-center px-6 py-3 border border-transparent text-base font-medium rounded-md text-white bg-primary-600 hover:bg-primary-700 transition-colors shadow-sm bg-gradient-to-r from-primary-600 to-indigo-600 hover:from-primary-700 hover:to-indigo-700">
            Create Free Account
        </a>
        <p class="mt-4 text-xs text-gray-500">Already have an account? <a href="#login" class="text-primary-600 hover:underline">Log in</a></p>
    </div>
  `
  gridContainer.appendChild(anonymousPrompt)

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
  <div class="text-primary-600 font-bold text-xl" > ${validFiles.length}</div >
    <p class="text-xs text-gray-500">Graphics Selected</p>
`
    }
    dropZone.classList.add('border-primary-500', 'bg-primary-50')

    // Re-render grid to show new cards
    renderMockups(state.mockups)
  }

  // --- LOAD SAMPLE IMAGES ---
  const loadSamplesBtn = sidebar.querySelector('#load-samples-btn')

  async function loadSampleImages() {
    try {
      // Fetch both sample images from public folder
      const sampleUrls = ['/images/sample1.webp', '/images/sample2.webp']
      const responses = await Promise.all(sampleUrls.map(url => fetch(url)))

      // Convert to blobs and then to files
      const files = await Promise.all(responses.map(async (response, index) => {
        if (!response.ok) throw new Error(`Failed to load sample${index + 1}.webp`)
        const blob = await response.blob()
        return new File([blob], `sample${index + 1}.webp`, { type: 'image/webp' })
      }))

      // Use the same logic as handleFileSelect
      state.productFiles = files
      state.productUrls = files.map(f => URL.createObjectURL(f))

      // Reset batch processor
      batchProcessor.stop()
      batchProcessor.reset()
      stopBtn.classList.add('hidden')
      progressContainer.classList.add('hidden')
      generateBtn.disabled = false

      // Reset generation history
      state.generatedMockups.clear()
      downloadZipBtn.classList.add('hidden')

      // Update Preview to show count
      previewImg.classList.add('hidden')
      placeholder.classList.remove('hidden')
      placeholder.innerHTML = `
        <div class="text-primary-600 font-bold text-xl">${files.length}</div>
        <p class="text-xs text-gray-500">Sample Graphics</p>
      `
      dropZone.classList.add('border-primary-500', 'bg-primary-50')

      // Re-render grid
      renderMockups(state.mockups)
      showToast('Sample images loaded!', 'success', 2000)
    } catch (err) {
      console.error('Failed to load sample images', err)
      showToast('Failed to load sample images', 'error', 3000)
    }
  }

  // Bind Load Samples button
  if (loadSamplesBtn) {
    loadSamplesBtn.addEventListener('click', loadSampleImages)
  }

  // Custom toast with "Load samples" action
  function showToastWithSamples(message, clientX, clientY) {
    // Create custom toast element
    const toast = document.createElement('div')
    toast.className = 'fixed z-[9999] px-4 py-3 rounded-lg shadow-xl text-sm font-medium flex items-center space-x-3 animate-fade-in bg-amber-500 text-white'
    toast.style.left = `${clientX}px`
    toast.style.top = `${clientY - 60}px`
    toast.style.transform = 'translateX(-50%)'

    toast.innerHTML = `
      <svg class="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
      </svg>
      <span>${message}</span>
      <button class="ml-2 px-2 py-1 bg-white text-amber-600 rounded text-xs font-bold hover:bg-amber-50 transition-colors load-samples-action">
        Load samples
      </button>
    `

    document.body.appendChild(toast)

    // Load samples action
    const loadBtn = toast.querySelector('.load-samples-action')
    loadBtn.addEventListener('click', () => {
      toast.remove()
      loadSampleImages()
    })

    // Auto-remove after 5 seconds
    setTimeout(() => {
      toast.style.opacity = '0'
      toast.style.transition = 'opacity 0.3s ease'
      setTimeout(() => toast.remove(), 300)
    }, 5000)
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

  // 2.5 Filter Buttons
  const filterAllBtn = sidebar.querySelector('#filter-all-btn')
  const filterFavBtn = sidebar.querySelector('#filter-fav-btn')

  if (filterAllBtn && filterFavBtn) {
    const updateFilterBtns = () => {
      if (state.filterMode === 'all') {
        filterAllBtn.className = 'flex-1 py-1.5 text-xs font-medium rounded-md bg-primary-600 text-white shadow-sm transition-colors'
        filterFavBtn.className = 'flex-1 py-1.5 text-xs font-medium rounded-md bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 transition-colors'
      } else {
        filterAllBtn.className = 'flex-1 py-1.5 text-xs font-medium rounded-md bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 transition-colors'
        filterFavBtn.className = 'flex-1 py-1.5 text-xs font-medium rounded-md bg-primary-600 text-white shadow-sm transition-colors'
      }
    }

    filterAllBtn.addEventListener('click', () => {
      state.filterMode = 'all'
      updateFilterBtns()
      loadMockups(true)
    })

    filterFavBtn.addEventListener('click', () => {
      state.filterMode = 'favorites'
      updateFilterBtns()
      loadMockups(true)
    })
  }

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
  const resetDefaultsBtn = sidebar.querySelector('#reset-defaults-btn')
  const outputFormatSelect = sidebar.querySelector('#output-format')
  const outputResolutionSelect = sidebar.querySelector('#output-resolution')
  const multiLayerModeSelect = sidebar.querySelector('#multi-layer-mode')
  const mixLimitSection = sidebar.querySelector('#mix-limit-section')
  const mixLimitSlider = sidebar.querySelector('#mix-limit')
  const mixLimitVal = sidebar.querySelector('#mix-limit-val')


  // -- PERSISTENCE LOGIC --
  const STORAGE_KEY = 'mockup_gen_options'

  function saveOptions() {
    const options = {
      color: overrideColorPicker.value,
      colorChecked: overrideColorCheck.checked,
      placement: overridePlacement.value,
      vertical: overrideVertical.value,
      horizontal: overrideHorizontal.value,
      format: outputFormatSelect.value,
      resolution: outputResolutionSelect.value || '2k',
      multiLayerMode: multiLayerModeSelect.value || 'same',
      mixLimit: parseInt(mixLimitSlider.value) || 20
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(options))
  }

  function loadOptions() {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return
    try {
      const options = JSON.parse(stored)
      if (options.color) {
        overrideColorPicker.value = options.color
        overrideColorText.value = options.color
      }
      if (options.colorChecked !== undefined) {
        overrideColorCheck.checked = options.colorChecked
      }
      if (options.placement) overridePlacement.value = options.placement
      if (options.vertical) overrideVertical.value = options.vertical
      if (options.horizontal) overrideHorizontal.value = options.horizontal
      if (options.format) outputFormatSelect.value = options.format
      if (options.resolution) outputResolutionSelect.value = options.resolution
      if (options.multiLayerMode) {
        multiLayerModeSelect.value = options.multiLayerMode
        // Show/hide limit section based on mode
        mixLimitSection.classList.toggle('hidden', options.multiLayerMode !== 'mix')
      }
      if (options.mixLimit) {
        mixLimitSlider.value = options.mixLimit
        mixLimitVal.textContent = options.mixLimit
      }
    } catch (e) {
      console.warn('Failed to load options', e)
    }
  }

  function resetOptions() {
    localStorage.removeItem(STORAGE_KEY)
    overrideColorCheck.checked = true
    overrideColorPicker.value = '#c36dbe'
    overrideColorText.value = '#c36dbe'
    overridePlacement.value = 'default'
    overrideVertical.value = 'default'
    overrideHorizontal.value = 'default'
    outputFormatSelect.value = 'jpeg'
    outputResolutionSelect.value = '2k'
    multiLayerModeSelect.value = 'same'
    mixLimitSlider.value = 20
    mixLimitVal.textContent = '20'
    mixLimitSection.classList.add('hidden')

    // Update visuals
    colorInputContainer.classList.remove('opacity-50')
    resetGenerationState()
  }

  // Init
  loadOptions()

  // Check for URL params
  const urlParams = new URLSearchParams(window.location.hash.split('?')[1])
  const templateId = urlParams.get('template')

  if (templateId) {
    if (isAuthenticated()) {
      loadTemplateById(templateId)
    } else {
      showAnonymousTemplatePrompt()
      loadMockups(true) // Load default view behind modal
    }
  } else {
    loadMockups(true)
  }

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
  resetDefaultsBtn.addEventListener('click', resetOptions)

  // Save on Change
  const saveOnChange = () => {
    saveOptions()
    resetGenerationState()
  }

  overrideColorCheck.addEventListener('change', (e) => {
    // Update visual state
    if (e.target.checked) {
      colorInputContainer.classList.remove('opacity-50')
    } else {
      colorInputContainer.classList.add('opacity-50')
    }
    saveOnChange()
  })

  outputFormatSelect.addEventListener('change', saveOnChange)
  outputResolutionSelect.addEventListener('change', saveOnChange)
  overridePlacement.addEventListener('change', saveOnChange)
  overrideVertical.addEventListener('change', saveOnChange)
  overrideHorizontal.addEventListener('change', saveOnChange)

  // Multi-layer mode toggle
  multiLayerModeSelect.addEventListener('change', (e) => {
    const isMix = e.target.value === 'mix'
    mixLimitSection.classList.toggle('hidden', !isMix)
    saveOnChange()
  })

  // Mix limit slider
  mixLimitSlider.addEventListener('input', (e) => {
    mixLimitVal.textContent = e.target.value
  })
  mixLimitSlider.addEventListener('change', saveOnChange)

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
  })

  overrideColorPicker.addEventListener('change', saveOnChange)

  overrideColorText.addEventListener('change', (e) => {
    overrideColorPicker.value = e.target.value
    saveOnChange()
  })

  // Removes old listeners if they exist (handled by saveOnChange above)
  // overridePlacement.addEventListener('change', resetGenerationState)
  // overrideVertical.addEventListener('change', resetGenerationState)
  // overrideHorizontal.addEventListener('change', resetGenerationState)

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
    // Add format and quality
    overrides.format = outputFormatSelect.value || 'jpeg'
    overrides.resolution = outputResolutionSelect.value || '2k'
    overrides.quality = 0.95
    // Multi-layer settings
    overrides.multiLayerMode = multiLayerModeSelect.value || 'same'
    overrides.mixLimit = parseInt(mixLimitSlider.value) || 20
    return overrides
  }

  /**
   * Generate permutations of files for multi-layer mix mode
   * @param {File[]} files - Array of uploaded files
   * @param {number} numLayers - Number of layers in template
   * @param {number} limit - Maximum permutations to generate
   * @returns {Array<{files: File[], indices: number[]}>} Array of file combinations with their original indices
   */
  function generateLayerPermutations(files, numLayers, limit = 20) {
    if (files.length < 2 || numLayers < 2) {
      return files.map((f, i) => ({ files: [f], indices: [i] }))
    }

    const result = []

    // Determine the length of the base permutation
    // If we have more files than layers, we pick 'numLayers' unique files.
    // If we have fewer files than layers, we use all 'files.length' files and then cycle.
    const baseLen = Math.min(files.length, numLayers)

    function permute(current, remaining) {
      if (result.length >= limit) return

      if (current.length === baseLen) {
        // We have a base permutation. Now verify if we need to extend it (cycle)
        let finalFiles = current.map(c => c.file)
        let finalIndices = current.map(c => c.index)

        if (numLayers > baseLen) {
          // Cycle strategy: Repeat the sequence until we fill numLayers
          // Example: [A, B] -> [A, B, A] for 3 layers
          for (let k = baseLen; k < numLayers; k++) {
            const srcIdx = k % baseLen
            finalFiles.push(finalFiles[srcIdx])
            finalIndices.push(finalIndices[srcIdx])
          }
        }

        result.push({
          files: finalFiles,
          indices: finalIndices
        })
        return
      }

      for (let i = 0; i < remaining.length; i++) {
        const next = remaining[i]
        const newRemaining = [...remaining.slice(0, i), ...remaining.slice(i + 1)]
        permute([...current, next], newRemaining)
      }
    }

    const indexed = files.map((file, index) => ({ file, index }))
    permute([], indexed)

    return result
  }

  // --- HOME SHARE LOGIC ---
  try {
    // Use frontend URL for home sharing
    const homeShareUrl = window.location.origin

    const homeUrl = encodeURIComponent(homeShareUrl)
    const homeText = encodeURIComponent(`Create professional product mockups in seconds with Vizu!`)

    header.querySelector('#home-share-fb').onclick = (e) => {
      e.preventDefault()
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${homeUrl}`, '_blank')
    }

    header.querySelector('#home-share-x').onclick = (e) => {
      e.preventDefault()
      window.open(`https://twitter.com/intent/tweet?url=${homeUrl}&text=${homeText}`, '_blank')
    }

    header.querySelector('#home-share-li').onclick = (e) => {
      e.preventDefault()
      window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${homeUrl}`, '_blank')
    }

    header.querySelector('#home-share-pin').onclick = (e) => {
      e.preventDefault()
      const mediaUrl = encodeURIComponent(`${window.location.origin}/images/placeholder.webp`)
      window.open(`https://pinterest.com/pin/create/button/?url=${homeUrl}&media=${mediaUrl}&description=${homeText}`, '_blank')
    }

    const copyBtn = header.querySelector('#home-share-copy')
    copyBtn.onclick = async (e) => {
      e.preventDefault()
      try {
        // For copy, we copy the actual frontend URL, not the proxy, for cleaner usage
        await navigator.clipboard.writeText(window.location.origin)

        const originalHtml = copyBtn.innerHTML
        copyBtn.innerHTML = `<span class="text-green-600 font-medium">Copied!</span>`

        setTimeout(() => {
          copyBtn.innerHTML = originalHtml
        }, 2000)
      } catch (err) {
        console.error('Failed to copy', err)
      }
    }
  } catch (e) {
    console.warn('Share setup failed', e)
  }

  // --- HELPER FUNCTIONS ---
  function setProcessingState(card, isProcessing) {
    if (!card) return

    const badge = card.querySelector('.status-badge')
    const wrapper = card.querySelector('.relative.bg-gray-100') // The wrapper with 'group' class

    if (isProcessing) {
      // 1. Disable Hover & Remove Group (to hide buttons)
      wrapper.classList.remove('group')
      card.classList.add('pointer-events-none')

      // 2. Add Spinner
      let spinner = card.querySelector('.processing-spinner')
      if (!spinner) {
        spinner = document.createElement('div')
        spinner.className = 'processing-spinner absolute inset-0 flex items-center justify-center z-50 bg-white bg-opacity-30'
        spinner.innerHTML = '<div class="animate-spin rounded-full h-8 w-8 border-4 border-gray-200 border-t-primary-600"></div>'
        wrapper.appendChild(spinner)
      }
      spinner.classList.remove('hidden')

      // 3. Update Badge
      badge.classList.remove('hidden')
      badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-primary-100 text-primary-800">Processing</span>`

    } else {
      // 1. Restore Hover
      wrapper.classList.add('group')
      card.classList.remove('pointer-events-none')

      // 2. Remove Spinner
      const spinner = card.querySelector('.processing-spinner')
      if (spinner) spinner.remove()

      // Badge is handled by caller (Done/Error) or left as is
    }
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = URL.createObjectURL(file)
    })
  }



  async function generateMockup(mockup, file, overrides) {
    const resolution = overrides.resolution || '2k'

    // Ensure correct base image availability (Target)
    const baseImgUrl = await ensureResolution(mockup, resolution)

    // Use the same high-res base image for Lighting/Shading as well
    const lightingImgUrl = baseImgUrl

    // Load base images
    const [baseImg, lightingImg] = await Promise.all([
      loadImage(baseImgUrl),
      loadImage(lightingImgUrl)
    ])

    // Load graphic image(s)
    // If layerFiles provided (mix mode), load each file for its respective layer
    let img
    if (overrides.layerFiles && overrides.layerFiles.length > 1) {
      // Mix mode: load all layer images
      const layerImages = await Promise.all(
        overrides.layerFiles.map(f => loadImageFromFile(f))
      )
      overrides.layerImages = layerImages
      img = layerImages[0] // Primary image for compatibility
    } else {
      // Normal mode: single file for all layers
      img = await loadImageFromFile(file)
    }

    return await renderMockup(mockup, img, {
      overrides,
      baseImg,
      applyWatermark: state.hasWatermark // Add watermark for free tier
    }, lightingImg)
  }

  // --- SIMPLIFIED EDITOR ---
  async function openSimplifiedEditor(mockup, file, cardId) {
    console.log('Open Editor for', mockup.id, file.name)

    // 0. Get Global Configuration (from Sidebar)
    const globalOverrides = getOverrides()

    // 1. Initialize State for ALL Layers
    let layerConfigs = []

    if (mockup.layers && mockup.layers.length > 0) {
      layerConfigs = mockup.layers.map(l => {
        let cfg = {}
        if (typeof l.config_json === 'string') {
          try { cfg = JSON.parse(l.config_json) } catch (e) { }
        } else {
          cfg = l.config_json || {}
        }

        // Determine Configs (Priority: Global Override -> Config -> Default)
        let placement = cfg.transform?.placement || 'fit'
        if (globalOverrides.placement) placement = globalOverrides.placement

        let color = cfg.transform?.productColor || '#ffffff'
        if (globalOverrides.productColor) color = globalOverrides.productColor

        let vertical = cfg.transform?.verticalAlign || 'center'
        if (globalOverrides.verticalAlign) vertical = globalOverrides.verticalAlign

        let horizontal = cfg.transform?.horizontalAlign || 'center'
        if (globalOverrides.horizontalAlign) horizontal = globalOverrides.horizontalAlign

        return {
          placement,
          color,
          vertical,
          horizontal,
          offsets: cfg.transform?.offsets || { x: 0, y: 0 },
          scaleFactors: { x: 1, y: 1 }
        }
      })
    } else {
      // Fallback for single layer
      let cfg = {}
      const raw = mockup.config_json
      if (typeof raw === 'string') {
        try { cfg = JSON.parse(raw) } catch (e) { }
      } else {
        cfg = raw || {}
      }

      let placement = cfg.transform?.placement || 'fit'
      if (globalOverrides.placement) placement = globalOverrides.placement

      let color = cfg.transform?.productColor || '#ffffff'
      if (globalOverrides.productColor) color = globalOverrides.productColor

      let vertical = cfg.transform?.verticalAlign || 'center'
      if (globalOverrides.verticalAlign) vertical = globalOverrides.verticalAlign

      let horizontal = cfg.transform?.horizontalAlign || 'center'
      if (globalOverrides.horizontalAlign) horizontal = globalOverrides.horizontalAlign

      layerConfigs.push({
        placement,
        color,
        vertical,
        horizontal,
        offsets: cfg.transform?.offsets || { x: 0, y: 0 },
        scaleFactors: { x: 1, y: 1 }
      })
    }

    // Load any saved overrides
    if (state.cardStates && state.cardStates[cardId]) {
      const saved = state.cardStates[cardId]
      if (saved.layers) {
        // Multi-layer save
        saved.layers.forEach((sl, i) => {
          if (layerConfigs[i]) {
            layerConfigs[i] = { ...layerConfigs[i], ...sl }
          }
        })
      } else {
        // Legacy single-layer save
        if (layerConfigs[0]) {
          layerConfigs[0] = { ...layerConfigs[0], ...saved }
        }
      }
    }

    // Active Layer State
    let activeLayerIndex = 0
    let editorState = layerConfigs[0] // Reference to current config object

    // Load Image
    const img = await loadImageFromFile(file)
    const imageAspect = img.width / img.height

    // Helper: Calculate Scale Factors for Dragging
    const updateScaleFactors = (layerIndex, containerW, containerH) => {
      const config = layerConfigs[layerIndex]
      // Get Mask Aspect Ratio for this layer
      let points = []
      // We need the raw original config for points
      const origLayer = mockup.layers ? mockup.layers[layerIndex] : mockup
      let origConfig = {}
      if (origLayer) {
        origConfig = typeof origLayer.config_json === 'string' ? JSON.parse(origLayer.config_json) : (origLayer.config_json || {})
      }

      if (origConfig.transform?.type === 'bend' && origConfig.transform.bendConfig) {
        points = origConfig.transform.bendConfig.points
      } else if (origConfig.mask?.points) {
        const raw = origConfig.mask.points
        if (Array.isArray(raw[0])) { points = raw.map(p => ({ x: p[0], y: p[1] })) }
        else if (typeof raw[0] === 'number') { for (let i = 0; i < raw.length; i += 2) points.push({ x: raw[i], y: raw[i + 1] }) }
        else { points = raw }
      }

      let quadAspect = 1
      if (points.length >= 4) {
        const dist = (a, b) => Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2))
        quadAspect = ((dist(points[0], points[1]) + dist(points[3], points[2])) / 2) / ((dist(points[0], points[3]) + dist(points[1], points[2])) / 2)
      }

      if (config.placement === 'fit') {
        config.scaleFactors = { x: 1 / containerW, y: 1 / containerH }
      } else {
        // Cover mode
        let uv_w = 1, uv_h = 1
        if (imageAspect > quadAspect) {
          uv_w = quadAspect / imageAspect
        } else {
          uv_h = imageAspect / quadAspect
        }
        config.scaleFactors = { x: uv_w / containerW, y: uv_h / containerH }
      }
    }


    // Resolve 'auto' placements
    for (const cfg of layerConfigs) {
      if (cfg.placement === 'auto') {
        const hasTransparency = transformEngine.detectTransparency(img)
        cfg.placement = hasTransparency ? 'fit' : 'cover'
      }
    }


    // Create Modal
    const modal = document.createElement('div')
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-90'
    modal.innerHTML = `
  <div class="bg-white w-full h-full md:w-[90%] md:h-[90%] md:rounded-lg overflow-hidden flex flex-col relative">
            <!--Header -->
            <div class="px-4 py-3 border-b border-gray-200 flex justify-between items-center bg-white z-10">
                <h3 class="font-medium text-gray-900">Configure Mockup</h3>
                <button id="close-editor-btn" class="p-2 hover:bg-gray-100 rounded-full">
                    <svg class="h-6 w-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
            </div>
            
            <!--Content -->
  <div class="flex-1 flex flex-col md:flex-row overflow-hidden">
    <!-- Canvas Area -->
    <div class="flex-1 bg-gray-100 relative overflow-hidden flex items-center justify-center" id="editor-canvas-container">
      <div id="editor-spinner" class="hidden absolute inset-0 z-50 flex items-center justify-center bg-white bg-opacity-50">
        <div class="animate-spin rounded-full h-10 w-10 border-4 border-gray-300 border-t-primary-600"></div>
      </div>
      <img id="editor-preview" crossorigin="anonymous" class="max-w-full max-h-full object-contain pointer-events-none select-none z-10 shadow-lg" />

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

      <!-- Layer Switcher -->
      <div id="layer-switcher-container" class="${layerConfigs.length > 1 ? '' : 'hidden'}">
        <label class="block text-sm font-medium text-gray-700 mb-2">Layer</label>
        <div class="flex items-center justify-between bg-gray-50 p-2 rounded-lg border border-gray-200">
          <button id="prev-layer-btn" class="p-1 text-gray-500 hover:text-gray-900 disabled:opacity-30">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" /></svg>
          </button>
          <span id="layer-label" class="text-sm font-medium text-gray-900">Layer 1</span>
          <button id="next-layer-btn" class="p-1 text-gray-500 hover:text-gray-900 disabled:opacity-30">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
      </div>

      <!-- Placement -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">Placement</label>
        <div class="flex bg-gray-100 p-1 rounded-lg">
          <button class="flex-1 py-2 text-sm font-medium rounded-md transition-colors" id="mode-fit">Fit</button>
          <button class="flex-1 py-2 text-sm font-medium rounded-md transition-colors" id="mode-cover">Cover</button>
        </div>
      </div>

      <!-- Color -->
      <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">Product Color</label>
        <div class="flex items-center space-x-3">
          <input type="color" id="editor-color" class="h-10 w-10 p-0 border border-gray-300 rounded cursor-pointer">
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
        </div >
  `
    document.body.appendChild(modal)

    // Elements
    const preview = modal.querySelector('#editor-preview')
    const spinner = modal.querySelector('#editor-spinner')
    const dragVector = modal.querySelector('#drag-vector')
    const dragLine = dragVector.querySelector('line')
    const interactionLayer = modal.querySelector('#interaction-layer')
    const container = modal.querySelector('#editor-canvas-container')
    const layerLabel = modal.querySelector('#layer-label')
    const prevLayerBtn = modal.querySelector('#prev-layer-btn')
    const nextLayerBtn = modal.querySelector('#next-layer-btn')
    const modeFitBtn = modal.querySelector('#mode-fit')
    const modeCoverBtn = modal.querySelector('#mode-cover')
    const colorInput = modal.querySelector('#editor-color')

    // --- RENDER FUNCTION ---
    const updatePreview = async () => {
      spinner.classList.remove('hidden')
      try {
        // Construct a temporary mockup object with current layer configs baked in
        const tempLayers = (mockup.layers || [mockup]).map((l, i) => {
          // Get base config
          let baseCfg = {}
          if (typeof l.config_json === 'string') {
            try { baseCfg = JSON.parse(l.config_json) } catch (e) { }
          } else {
            baseCfg = l.config_json || {}
          }
          if (!baseCfg.transform) baseCfg.transform = {}

          // Apply our edited state
          const editState = layerConfigs[i]
          baseCfg.transform.placement = editState.placement
          baseCfg.transform.productColor = editState.color
          baseCfg.transform.offsets = editState.offsets
          baseCfg.transform.verticalAlign = editState.vertical
          baseCfg.transform.horizontalAlign = editState.horizontal

          return {
            ...l,
            config_json: baseCfg
          }
        })

        const tempMockup = {
          ...mockup,
          layers: tempLayers
          // If original had no layers array, renderMockup handles single layer from flattened props,
          // but we standardized on passing 'layers'. mockupRenderer checks mockup.layers.
        }

        // Global settings for resolution
        const globalOverrides = getOverrides()
        let renderOverrides = {
          format: globalOverrides.format,
          resolution: globalOverrides.resolution,
          quality: globalOverrides.quality
        }

        const result = await renderMockup(tempMockup, img, {
          force512: false,
          overrides: renderOverrides
        })
        preview.src = result.url
      } catch (e) {
        console.error("Preview render failed", e)
      } finally {
        spinner.classList.add('hidden')
      }
    }


    // --- UI UPDATERS ---
    const updateUI = () => {
      // Layer Switcher
      layerLabel.textContent = `Layer ${activeLayerIndex + 1} `
      prevLayerBtn.disabled = activeLayerIndex === 0
      nextLayerBtn.disabled = activeLayerIndex === layerConfigs.length - 1

      // Controls
      const state = layerConfigs[activeLayerIndex]

      if (state.placement === 'fit') {
        modeFitBtn.className = 'flex-1 py-2 text-sm font-medium rounded-md transition-colors bg-white shadow-sm text-gray-900'
        modeCoverBtn.className = 'flex-1 py-2 text-sm font-medium rounded-md transition-colors text-gray-500 hover:text-gray-900'
      } else {
        modeFitBtn.className = 'flex-1 py-2 text-sm font-medium rounded-md transition-colors text-gray-500 hover:text-gray-900'
        modeCoverBtn.className = 'flex-1 py-2 text-sm font-medium rounded-md transition-colors bg-white shadow-sm text-gray-900'
      }

      colorInput.value = state.color

      // Update Drag Factors for this layer
      updateScaleFactors(activeLayerIndex, container.offsetWidth, container.offsetHeight)
    }

    // --- CONTROLS Handlers ---

    // Switch Layer
    const setLayer = (idx) => {
      if (idx < 0 || idx >= layerConfigs.length) return
      activeLayerIndex = idx
      // Update local editorState reference (though we use layerConfigs[idx] mostly)
      editorState = layerConfigs[activeLayerIndex]
      updateUI()
    }

    prevLayerBtn.onclick = () => setLayer(activeLayerIndex - 1)
    nextLayerBtn.onclick = () => setLayer(activeLayerIndex + 1)

    // Placement
    modeFitBtn.onclick = () => {
      layerConfigs[activeLayerIndex].offsets = { x: 0, y: 0 }
      layerConfigs[activeLayerIndex].placement = 'fit'
      updateUI()
      updatePreview()
    }
    modeCoverBtn.onclick = () => {
      layerConfigs[activeLayerIndex].offsets = { x: 0, y: 0 }
      layerConfigs[activeLayerIndex].placement = 'cover'
      updateUI()
      updatePreview()
    }

    // Color
    colorInput.onchange = (e) => {
      layerConfigs[activeLayerIndex].color = e.target.value
      updatePreview()
    }
    modal.querySelector('#reset-color').onclick = () => {
      const def = '#ffffff'
      layerConfigs[activeLayerIndex].color = def
      updateUI()
      updatePreview()
    }

    // Reset Pos
    modal.querySelector('#reset-pos-btn').onclick = () => {
      layerConfigs[activeLayerIndex].offsets = { x: 0, y: 0 }
      updatePreview()
    }


    // --- DRAG LOGIC ---
    let isDragging = false
    let startX, startY
    let startOffsets = { x: 0, y: 0 }

    const updateDragVector = (currentX, currentY) => {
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
      startOffsets = { ...layerConfigs[activeLayerIndex].offsets }

      // Ensure factors are up to date
      updateScaleFactors(activeLayerIndex, container.offsetWidth, container.offsetHeight)

      updateDragVector(startX, startY)
      dragVector.classList.remove('hidden')
    }

    const onPointerMove = (e) => {
      if (!isDragging) return
      e.preventDefault()

      const clientX = e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 0)
      const clientY = e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : 0)

      const deltaX = clientX - startX
      const deltaY = clientY - startY

      const config = layerConfigs[activeLayerIndex]

      if (config.placement === 'fit') {
        config.offsets.x = startOffsets.x + deltaX / container.offsetWidth
        config.offsets.y = startOffsets.y + deltaY / container.offsetHeight
      } else {
        config.offsets.x = startOffsets.x + deltaX * config.scaleFactors.x
        config.offsets.y = startOffsets.y + deltaY * config.scaleFactors.y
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


    // --- INITIALIZATION ---
    updateUI()
    await updatePreview()


    function buildEditedMockup() {
      const tempLayers = (mockup.layers || [mockup]).map((l, i) => {
        let baseCfg = {}
        if (typeof l.config_json === 'string') { try { baseCfg = JSON.parse(l.config_json) } catch (e) { } } else { baseCfg = l.config_json || {} }
        if (!baseCfg.transform) baseCfg.transform = {}

        const editState = layerConfigs[i]
        baseCfg.transform.placement = editState.placement
        baseCfg.transform.productColor = editState.color
        baseCfg.transform.offsets = editState.offsets

        return { ...l, config_json: baseCfg }
      })
      return { ...mockup, layers: tempLayers }
    }

    // --- SAVE & CLOSE ---
    modal.querySelector('#save-editor-btn').onclick = async () => {
      spinner.classList.remove('hidden')
      try {
        // Render Final
        const tempMockup = buildEditedMockup()

        // Output format & Resolution (reuse from download-btn logic or getOverrides)
        // Since we want the card image to reflect the chosen resolution for direct download
        const globalOverrides = getOverrides()
        let renderOverrides = {
          format: globalOverrides.format,
          resolution: globalOverrides.resolution,
          quality: globalOverrides.quality
        }

        const result = await renderMockup(tempMockup, img, {
          force512: false,
          overrides: renderOverrides
        })

        // Save State
        if (!state.cardStates) state.cardStates = {}
        // Store the layers array directly
        state.cardStates[cardId] = {
          layers: layerConfigs.map(c => ({
            placement: c.placement,
            color: c.color,
            offsets: { ...c.offsets }
          }))
        }

        const cardImg = document.querySelector(`[data - id= "${cardId}"]img`)
        if (cardImg) cardImg.src = result.url

        cleanup()
      } catch (e) {
        console.error(e)
      } finally {
        spinner.classList.add('hidden')
      }
    }

    modal.querySelector('#download-editor-btn').onclick = async () => {
      // Re-use save logic sort of
      spinner.classList.remove('hidden')
      try {
        const tempMockup = buildEditedMockup()
        // Output format & Resolution
        let overrides = {}
        if (outputFormatSelect) overrides.format = outputFormatSelect.value
        if (outputResolutionSelect) overrides.resolution = outputResolutionSelect.value

        const result = await renderMockup(tempMockup, img, {
          force512: false,
          overrides: overrides
        })

        const link = document.createElement('a')
        const ext = (overrides.format === 'jpeg') ? 'jpg' : (overrides.format || 'png')
        link.download = `mockup_${mockup.id}_edited.${ext}`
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

  // 4. Load Mockups
  async function loadMockups(reset = false) {
    if (reset) {
      state.mockups = []
      state.nextPage = null
      grid.innerHTML = '<div class="col-span-full text-center py-12"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto"></div></div>'
      state.isLoading = true
      loadMoreBtn.classList.add('hidden')

      state.generatedMockups.clear()
      if (downloadZipBtn) downloadZipBtn.classList.add('hidden')
    }

    try {
      let publicData

      // When loading more (reset=false), use the pagination URL
      if (!reset && state.nextPage) {
        // Clean URL like MyTemplates does
        let nextUrl = state.nextPage
        if (nextUrl.startsWith('/api/')) {
          nextUrl = nextUrl.substring(4) // Remove '/api'
        }
        publicData = await getPublicMockups({ url: nextUrl })
      } else {
        // Initial load or filter reset
        // Use single API call with include_mine=true to get public + user's own mockups
        const params = { search: state.searchQuery }
        if (state.filterMode === 'favorites') {
          params.favorites_only = 'true'
        }
        // Include user's own mockups in the same request (backend handles dedup)
        if (isAuthenticated() && state.filterMode !== 'favorites') {
          params.include_mine = 'true'
        }
        publicData = await getPublicMockups(params)
      }

      let newMockups = [...(publicData.results || [])]
      newMockups = Array.from(new Map(newMockups.map(m => [m.id, m])).values())
      newMockups = newMockups.filter(m => m.base_image_url && m.layers && m.layers.length > 0 && m.layers[0].mask_image_url)

      if (reset) {
        state.mockups = newMockups
      } else {
        const existingIds = new Set(state.mockups.map(m => m.id))
        const uniqueNew = newMockups.filter(m => !existingIds.has(m.id))
        state.mockups = [...state.mockups, ...uniqueNew]
      }

      state.nextPage = publicData.next

      // Pass appendOnly=true when loading more (reset=false)
      renderMockups(state.mockups, !reset)

      header.querySelector('#results-count').textContent = `Showing ${state.mockups.length} templates`

      if (state.nextPage) {
        loadMoreBtn.classList.remove('hidden')
        // Clean URL: remove host and /api prefix (axios adds baseURL)
        state.nextPage = state.nextPage.replace('http://localhost:8000', '')
        if (state.nextPage.startsWith('/api/')) {
          state.nextPage = state.nextPage.substring(4)
        }
      } else {
        loadMoreBtn.classList.add('hidden')
      }

      // Show/Hide Anonymous Prompt & Filtering
      const filterSection = sidebar.querySelector('#filter-section')
      const genOptionsHeader = sidebar.querySelector('#gen-options-header')

      if (!isAuthenticated()) {
        anonymousPrompt.classList.remove('hidden')
        loadMoreBtn.classList.add('hidden')
        if (filterSection) filterSection.classList.add('hidden')
        if (genOptionsHeader) genOptionsHeader.textContent = '2. Generation Options'
      } else {
        anonymousPrompt.classList.add('hidden')
        if (filterSection) filterSection.classList.remove('hidden')
        if (genOptionsHeader) genOptionsHeader.textContent = '3. Generation Options'
      }

    } catch (error) {
      console.error('Error loading mockups:', error)
    } finally {
      state.isLoading = false
    }
  }

  // 4b. Load Single Template (from URL)
  async function loadTemplateById(id) {
    state.mockups = []
    state.nextPage = null
    grid.innerHTML = '<div class="col-span-full text-center py-12"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto"></div></div>'
    state.isLoading = true
    loadMoreBtn.classList.add('hidden')
    header.querySelector('#results-count').textContent = 'Loading template...'

    try {
      const mockup = await getPublicMockupDetail(id)
      if (mockup.base_image_url && mockup.layers && mockup.layers.length > 0) {
        state.mockups = [mockup]
        renderMockups(state.mockups)
        header.querySelector('#results-count').textContent = `Showing template #${mockup.id}`
      } else {
        // Invalid template for generator
        grid.innerHTML = '<div class="col-span-full text-center py-12 text-gray-500">Template not supported or invalid.</div>'
      }
    } catch (error) {
      console.error('Failed to load template', error)
      grid.innerHTML = '<div class="col-span-full text-center py-12 text-red-500">Failed to load template. It may not exist or is private.</div>'
      // Fallback to loading all
      setTimeout(() => loadMockups(true), 2000)
    } finally {
      state.isLoading = false
    }
  }

  function showAnonymousTemplatePrompt() {
    const modal = document.createElement('div')
    modal.className = 'fixed inset-0 bg-gray-900 bg-opacity-75 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in'
    modal.innerHTML = `
        <div class="bg-white rounded-xl shadow-xl max-w-md w-full p-8 text-center relative">
            <h3 class="text-2xl font-bold text-gray-900 mb-2">Login Required</h3>
            <p class="text-gray-600 mb-6">You need to be signed in to use this specific template. Create a free account to access unlimited templates and features!</p>
            
            <div class="space-y-3">
                 <a href="#login" class="block w-full py-3 px-4 bg-primary-600 hover:bg-primary-700 text-white font-medium rounded-lg transition-colors shadow-lg">
                    Log In
                </a>
                <a href="#register" class="block w-full py-3 px-4 bg-white border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition-colors">
                    Create Free Account
                </a>
            </div>
            <button class="absolute top-4 right-4 text-gray-400 hover:text-gray-600" id="close-anon-modal">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
        </div>
     `

    const dismiss = () => {
      modal.remove()
      // If just closing without login (the X button), remove the param so we don't loop
      if (window.location.hash.includes('?template=')) {
        window.location.hash = '#generator'
      }
    }

    modal.querySelector('#close-anon-modal').addEventListener('click', dismiss)

    // Also dismiss on link click (navigation happens via hash change, but we need to clean up this manual DOM element)
    modal.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', (e) => {
        // Prevent default to ensure we clean up first
        e.preventDefault()
        modal.remove()
        // Manual navigation
        const target = link.getAttribute('href')
        if (target) window.location.hash = target
      })
    })

    document.body.appendChild(modal)
  }

  // Track if we're appending (Load More) vs resetting
  let isLoadingMore = false

  loadMoreBtn.querySelector('button').addEventListener('click', async () => {
    const btn = loadMoreBtn.querySelector('button')
    const originalContent = btn.innerHTML
    btn.disabled = true
    btn.innerHTML = `<div class="flex items-center justify-center"><div class="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-600 mr-2"></div> Loading...</div>`

    isLoadingMore = true
    await loadMockups(false)
    isLoadingMore = false

    btn.disabled = false
    btn.innerHTML = originalContent
  })

  // 4. Render Mockups
  // previousMockupCount tracks how many we've rendered to know what's new
  let previousMockupCount = 0

  function renderMockups(mockups, appendOnly = false) {
    // Determine which mockups are new (need to be added)
    const mockupsToRender = appendOnly ? mockups.slice(previousMockupCount) : mockups

    // Only clear grid if not appending
    if (!appendOnly) {
      grid.innerHTML = ''
      previousMockupCount = 0

      // Add "Create Template" card for logged-in users to encourage custom creation
      if (isAuthenticated()) {
        const createCard = document.createElement('div')
        createCard.className = 'bg-white rounded-lg border-2 border-dashed border-gray-300 hover:border-primary-500 hover:bg-gray-50 flex flex-col items-center justify-center p-8 cursor-pointer transition-all min-h-[300px] group animate-fade-in'
        createCard.innerHTML = `
        <div class="h-16 w-16 bg-primary-100 text-primary-600 rounded-full flex items-center justify-center mb-4 group-hover:bg-primary-600 group-hover:text-white transition-colors duration-300">
          <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
          </svg>
        </div>
        <h3 class="text-lg font-medium text-gray-900 mb-1">Create Custom Template</h3>
        <p class="text-sm text-gray-500 text-center">Quickly design your own mockup template with Vizu assistance.</p>
      `
        createCard.addEventListener('click', async () => {
          // Full screen loading overlay
          const overlay = document.createElement('div')
          overlay.className = 'fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center backdrop-blur-sm transition-opacity'
          overlay.innerHTML = `
          <div class="bg-white p-6 rounded-lg shadow-xl flex flex-col items-center animate-bounce-small">
             <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600 mb-4"></div>
             <p class="text-gray-700 font-medium">Initializing Template Editor...</p>
          </div>
        `
          document.body.appendChild(overlay)

          try {
            const response = await createTemplate({
              tags: [],
              config_json: '{}',
              is_public: true
            })
            // Use window.location directly to ensure redirect works even if router listener is quirky (though hash change should generally work)
            window.location.hash = `#mockup-templates/edit/${response.id}?action=generate-ai`
            overlay.remove()
          } catch (e) {
            console.error(e)
            overlay.remove()
            showToast('Failed to start template creator', 'error')
          }
        })
        grid.appendChild(createCard)
      }
    }

    // Get overrides for card configuration (needed for both reset and append)
    const overrides = getOverrides()
    const multiLayerMode = overrides.multiLayerMode
    const mixLimit = overrides.mixLimit

    // Render only the mockups we need (all on reset, new ones on append)
    mockupsToRender.forEach(mockup => {
      const numLayers = mockup.layers?.length || 1
      const hasFiles = state.productFiles.length > 0
      const canMix = multiLayerMode === 'mix' && numLayers > 1 && state.productFiles.length > 1

      // Build list of card configurations to render
      let cardConfigs = []

      if (canMix) {
        // Mix mode: Generate permutations of files across layers
        const permutations = generateLayerPermutations(state.productFiles, numLayers, mixLimit)
        permutations.forEach((perm, permIndex) => {
          cardConfigs.push({
            cardId: `${mockup.id}-mix-${permIndex}`,
            files: perm.files,  // Array of files, one per layer
            indices: perm.indices,
            isMix: true,
            layerLabels: perm.indices.map((idx, li) => `L${li + 1}:${idx + 1}`).join(' ')
          })
        })
      } else {
        // Same mode: One card per file (all layers use same file)
        const filesToRender = hasFiles ? state.productFiles : [null]
        filesToRender.forEach((file, index) => {
          cardConfigs.push({
            cardId: file ? `${mockup.id}-${index}` : mockup.id,
            files: file ? [file] : [null],  // Single file for all layers
            indices: [index],
            isMix: false,
            layerLabels: hasFiles && state.productFiles.length > 1 ? `Img ${index + 1}` : ''
          })
        })
      }

      // Render each card
      cardConfigs.forEach(cfg => {
        const { cardId, files, indices, isMix, layerLabels } = cfg
        const isGenerated = state.generatedMockups.has(cardId)

        const card = document.createElement('div')
        card.className = 'bg-white rounded-lg border border-gray-200 overflow-visible shadow-sm hover:shadow-md transition-all flex flex-col animate-fade-in relative hover:z-50'
        card.dataset.id = cardId
        card.dataset.isMix = isMix
        card.dataset.fileIndices = JSON.stringify(indices)

        const badgeLabel = isMix ? layerLabels : (layerLabels || '')
        const showBadge = badgeLabel && files[0] !== null

        card.innerHTML = `
  <div class="relative bg-gray-100 overflow-visible group w-full pt-[100%]">
                <div class="absolute inset-0 flex items-center justify-center z-0">
                    <div class="animate-spin rounded-full h-8 w-8 border-4 border-gray-200 border-t-primary-600"></div>
                </div>
                <img src="${mockup.thumbnail_url || mockup.base_image_url}" crossorigin="anonymous" 
                    class="absolute inset-0 w-full h-full object-contain z-10 opacity-0 transition-opacity duration-300" 
                    id="preview-${cardId}"
                    onload="this.classList.remove('opacity-0'); this.previousElementSibling.classList.add('hidden')"
                    onerror="this.previousElementSibling.classList.add('hidden')" />
                
                <img alt="Mockup preview" crossorigin="anonymous" class="hidden placeholder-overlay absolute inset-0 w-full h-full object-contain opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none z-10" />

                <div class="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center space-x-2 z-20">
                    <!-- Share Button (Dropdown) -->
                    <div class="relative group/share">
                        <button class="p-2 bg-white rounded-full hover:bg-gray-100 text-gray-900 shadow-lg share-btn transform hover:scale-110 transition-transform" title="Share Template">
                             <svg class="h-5 w-5 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg>
                        </button>
                        <div class="absolute left-1/2 -translate-x-1/2 top-full pt-2 w-48 hidden group-hover/share:block z-[9999]">
                            <div class="bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden text-sm">
                                <button class="share-copy-btn w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center text-gray-700 transition-colors">
                                    <svg class="w-4 h-4 mr-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                                    Copy Link
                                </button>
                                <div class="h-px bg-gray-100 my-1"></div>
                                <button class="share-fb-btn w-full text-left px-4 py-2 hover:bg-blue-50 flex items-center text-gray-700 hover:text-blue-600 transition-colors">
                                    <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.791-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                                    Facebook
                                </button>
                                <button class="share-x-btn w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center text-gray-700 hover:text-black transition-colors">
                                    <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                                    X
                                </button>
                                <button class="share-li-btn w-full text-left px-4 py-2 hover:bg-blue-50 flex items-center text-gray-700 hover:text-blue-700 transition-colors">
                                    <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
                                    LinkedIn
                                </button>
                                <button class="share-pin-btn w-full text-left px-4 py-2 hover:bg-red-50 flex items-center text-gray-700 hover:text-red-600 transition-colors">
                                     <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24"><path d="M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.399.165-1.493-.69-2.433-2.852-2.433-4.587 0-3.738 2.724-7.17 7.85-7.17 4.12 0 7.322 2.996 7.322 6.996 0 4.171-2.611 7.53-6.245 7.53-1.219 0-2.365-.635-2.758-1.386 0 0-.602 2.265-.747 2.818-.269 1.045-1.002 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.367 18.62 0 12.017 0z"/></svg>
                                     Pinterest
                                </button>
                            </div>
                        </div>
                    </div>

                    <button class="p-2 bg-white rounded-full hover:bg-gray-100 text-gray-900 shadow-lg favorite-btn transform hover:scale-110 transition-transform ${isAuthenticated() ? '' : 'hidden'}" title="${mockup.is_favorited ? 'Remove from Favorites' : 'Add to Favorites'}">
                         <svg class="h-5 w-5 ${mockup.is_favorited ? 'text-red-500 fill-current' : 'text-gray-400'}" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                        </svg>            
                    </button>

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
                    <button class="p-2 bg-white rounded-full hover:bg-gray-100 text-gray-900 shadow-lg config-btn hidden transform hover:scale-110 transition-transform" title="Configure">
                        <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.96-.584 1.724-1.065 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>
                        </svg>
                    </button>
                    <button class="p-2 bg-green-600 rounded-full hover:bg-green-700 text-white shadow-lg approve-btn transform hover:scale-110 transition-transform ${getUserRole() === 'admin' && mockup.status !== 'approved' ? '' : 'hidden'}" title="Approve Template">
                        <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                        </svg>
                    </button>
                    <button class="p-2 bg-red-600 rounded-full hover:bg-red-700 text-white shadow-lg reject-btn transform hover:scale-110 transition-transform ${getUserRole() === 'admin' && mockup.status !== 'approved' ? '' : 'hidden'}" title="Reject Template">
                        <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>

                </div>

                <div class="absolute top-2 right-2 status-badge ${isGenerated ? '' : 'hidden'} z-30">
                    ${isGenerated ? `<span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">Done</span>` : ''}
                </div>
                
                ${showBadge ? `<div class="absolute top-2 left-2 z-30"><span class="px-2 py-1 text-xs font-medium rounded-full ${isMix ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'}">${badgeLabel}</span></div>` : ''}
            </div>
  `

        attachTemplatePreview(card, mockup)

        // Share Logic
        const shareCopyBtn = card.querySelector('.share-copy-btn')
        if (shareCopyBtn) {
          shareCopyBtn.addEventListener('click', async (e) => {
            e.stopPropagation()
            try {
              const shareLink = `${window.location.origin}/#generator?template=${mockup.id}`
              await navigator.clipboard.writeText(shareLink)

              const originalHtml = shareCopyBtn.innerHTML
              shareCopyBtn.innerHTML = `<span class="text-green-600 font-medium">Copied!</span>`
              setTimeout(() => shareCopyBtn.innerHTML = originalHtml, 2000)
            } catch (err) { console.error(err) }
          })
        }

        // URL for copy-to-clipboard (direct frontend link)
        const getShareUrl = () => {
          const identifier = mockup.slug || mockup.id
          return `${window.location.origin}/#templates/${identifier}`
        }

        // URL for social platforms (use SSR frontend URL)
        const getSocialShareUrl = () => {
          const identifier = mockup.slug || mockup.id
          return `${window.location.origin}/templates/${identifier}/`
        }

        const shareFbBtn = card.querySelector('.share-fb-btn')
        if (shareFbBtn) {
          shareFbBtn.addEventListener('click', (e) => {
            e.preventDefault()
            e.stopPropagation()
            const url = encodeURIComponent(getSocialShareUrl())
            window.open(`https://www.facebook.com/sharer/sharer.php?u=${url}`, '_blank')
          })
        }

        const shareXBtn = card.querySelector('.share-x-btn')
        if (shareXBtn) {
          shareXBtn.addEventListener('click', (e) => {
            e.preventDefault()
            e.stopPropagation()
            const url = encodeURIComponent(getSocialShareUrl())
            const text = encodeURIComponent(`Check out this ${mockup.seo_title || 'Mockup'} template!`)
            window.open(`https://twitter.com/intent/tweet?url=${url}&text=${text}`, '_blank')
          })
        }

        const shareLiBtn = card.querySelector('.share-li-btn')
        if (shareLiBtn) {
          shareLiBtn.addEventListener('click', (e) => {
            e.preventDefault()
            e.stopPropagation()
            const url = encodeURIComponent(getSocialShareUrl())
            window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`, '_blank')
          })
        }

        const sharePinBtn = card.querySelector('.share-pin-btn')
        if (sharePinBtn) {
          sharePinBtn.addEventListener('click', (e) => {
            e.preventDefault()
            e.stopPropagation()
            const url = encodeURIComponent(getSocialShareUrl())
            // Use the signed URL from the serializer for the image
            const mediaUrl = encodeURIComponent(mockup.upscaled_base_image_url || mockup.base_image_url || mockup.thumbnail_url || '')
            // Build description: title + description for better Pinterest SEO
            const title = mockup.seo_title || 'Vizu Mockup Template'
            const desc = mockup.seo_description
              ? `${title} - ${mockup.seo_description}`
              : `${title} - Create stunning product mockups with Vizu.ink`
            window.open(`https://pinterest.com/pin/create/button/?url=${url}&media=${mediaUrl}&description=${encodeURIComponent(desc)}`, '_blank')
          })
        }


        const favoriteBtn = card.querySelector('.favorite-btn')
        if (favoriteBtn) {
          favoriteBtn.addEventListener('click', async (e) => {
            e.stopPropagation()
            try {
              const result = await toggleFavorite(mockup.id)
              mockup.is_favorited = result.is_favorited

              // Update UI
              const svg = favoriteBtn.querySelector('svg')
              if (mockup.is_favorited) {
                favoriteBtn.title = 'Remove from Favorites'
                svg.classList.remove('text-gray-400')
                svg.classList.add('text-red-500', 'fill-current')
              } else {
                favoriteBtn.title = 'Add to Favorites'
                svg.classList.remove('text-red-500', 'fill-current')
                svg.classList.add('text-gray-400')
              }
            } catch (err) {
              console.error('Failed to toggle favorite', err)
            }
          })
        }

        const generateSingleBtn = card.querySelector('.generate-single-btn')
        generateSingleBtn.addEventListener('click', async (e) => {
          e.stopPropagation()

          // Get files from card config - files[0] is null if no graphic uploaded
          const primaryFile = files[0]
          if (!primaryFile) {
            showToastWithSamples('Please upload a graphic first (Step 1)', e.clientX, e.clientY)
            return
          }

          setProcessingState(card, true)

          try {
            // Clear any previous manual edits when regenerating
            if (state.cardStates && state.cardStates[cardId]) {
              delete state.cardStates[cardId]
            }

            const overrides = getOverrides()
            // Pass files array - for mix mode this contains different files per layer
            overrides.layerFiles = files
            const result = await generateMockup(mockup, primaryFile, overrides)
            const img = card.querySelector(`#preview-${cardId}`)
            img.src = result.url

            const placeholder = card.querySelector('.placeholder-overlay')
            if (placeholder) placeholder.remove()

            const downloadBtn = card.querySelector('.download-btn')
            downloadBtn.classList.remove('hidden')

            setProcessingState(card, false)
            const badge = card.querySelector('.status-badge')
            badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">Done</span>`

            const signature = `${primaryFile.name}-${primaryFile.size}-${primaryFile.lastModified}`
            await generationHistory.save(mockup, result.blob, signature)

            state.generatedMockups.add(cardId)
            generateSingleBtn.classList.add('hidden')

            // Config button hidden for now - needs polishing

          } catch (err) {
            console.error(err)
            setProcessingState(card, false)
            const badge = card.querySelector('.status-badge')
            badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800">Error</span>`
          }
        })

        const downloadBtn = card.querySelector('.download-btn')
        downloadBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          const img = card.querySelector(`#preview-${cardId}`)
          const link = document.createElement('a')
          const ext = outputFormatSelect.value === 'jpeg' ? 'jpg' : outputFormatSelect.value
          // Use cardId for unique filename
          const filename = isMix
            ? `mockup_${mockup.id}_mix_${indices.map(i => i + 1).join('-')}.${ext}`
            : `mockup_${mockup.id}_${indices[0] + 1}.${ext}`
          link.download = filename
          link.href = img.src
          link.click()
        })

        const configBtn = card.querySelector('.config-btn')
        configBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          const primaryFile = files[0]
          if (!primaryFile) return
          // For now, config editor uses primary file - mix mode support can be added later
          openSimplifiedEditor(mockup, primaryFile, cardId)
        })

        const approveBtn = card.querySelector('.approve-btn')
        if (approveBtn) {
          approveBtn.addEventListener('click', async (e) => {
            e.stopPropagation()
            try {
              await approveMockup(mockup.id)
              mockup.status = 'approved'
              approveBtn.remove()
              // Also remove reject button
              const rejectBtn = card.querySelector('.reject-btn')
              if (rejectBtn) rejectBtn.remove()
              showToast('Template approved!', 'success', 3000, { x: e.clientX, y: e.clientY })
            } catch (err) {
              console.error('Approval failed', err)
              showToast('Failed to approve template', 'error', 3000, { x: e.clientX, y: e.clientY })
            }
          })
        }

        const rejectBtn = card.querySelector('.reject-btn')
        if (rejectBtn) {
          rejectBtn.addEventListener('click', async (e) => {
            e.stopPropagation()
            try {
              await rejectMockup(mockup.id)
              mockup.status = 'rejected'
              // Remove the card from view as rejected templates are hidden from admin
              card.remove()
              showToast('Template rejected', 'warning', 3000, { x: e.clientX, y: e.clientY })
            } catch (err) {
              console.error('Rejection failed', err)
              showToast('Failed to reject template', 'error', 3000, { x: e.clientX, y: e.clientY })
            }
          })
        }


        grid.appendChild(card)
      })
    })

    // Update count of rendered mockups for next append
    previousMockupCount = mockups.length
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

  async function startBatchGeneration(e) {
    if (e) e.preventDefault()
    if (state.productFiles.length === 0 || state.mockups.length === 0) return

    generateBtn.disabled = true
    stopBtn.classList.remove('hidden')
    progressContainer.classList.remove('hidden')

    // --- BATCH OPTIMIZATION START ---
    // Pre-resize graphics to Target Resolution
    const resMap = { '1k': 1024, '2k': 2048, '4k': 4096 }
    const targetRes = resMap[outputResolutionSelect.value] || 2048

    // Helper to resize
    const resizeGraphic = async (file) => {
      try {
        const img = await loadImageFromFile(file) // Returns Image object
        const maxDim = Math.max(img.width, img.height)

        // If graphic is significantly larger than target (>20%), resize it
        if (maxDim > targetRes * 1.2) {
          const scale = targetRes / maxDim
          const newW = Math.floor(img.width * scale)
          const newH = Math.floor(img.height * scale)

          const canvas = document.createElement('canvas')
          canvas.width = newW
          canvas.height = newH
          const ctx = canvas.getContext('2d')
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(img, 0, 0, newW, newH)


          // Convert to Blob
          const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))

          // Cleanup
          URL.revokeObjectURL(img.src)

          return blob
        }

        // Cleanup if no resize needed
        URL.revokeObjectURL(img.src)
        return file // Return original if no resize needed
      } catch (e) {
        console.warn('Failed to optimize graphic, using original', e)
        return file
      }
    }

    progressText.textContent = 'Optimizing input graphics...'

    // Optimize sequentially to avoid memory pressure/crashes
    const optimizedFiles = []
    for (const file of state.productFiles) {
      optimizedFiles.push(await resizeGraphic(file))
    }

    progressText.textContent = 'Starting generation...'

    const queue = []

    // Get Mix Mode settings
    const isMixMode = multiLayerModeSelect.value === 'mix'
    const limit = parseInt(mixLimitSlider.value) || 20

    state.mockups.forEach(m => {
      // Logic from renderMockups to determine functionality
      const numLayers = (m.layers && m.layers.length > 0) ? m.layers.length : 1
      const isMix = isMixMode && numLayers > 1 && state.productFiles.length > 1

      if (isMix) {
        // Mix Mode: Generate permutations
        const perms = generateLayerPermutations(state.productFiles, numLayers, limit)

        perms.forEach((perm, permIndex) => {
          // Use permIndex to match renderMockups execution order
          const id = `${m.id}-mix-${permIndex}`

          if (!state.generatedMockups.has(id)) {
            // Map indices to optimized files
            const layerRenderFiles = perm.indices.map(idx => optimizedFiles[idx])

            queue.push({
              mockup: m,
              file: perm.files[0], // Primary file for metadata
              renderFile: layerRenderFiles[0], // Primary render file
              layerRenderFiles: layerRenderFiles, // All layer files (Optimized)
              id: id,
              indices: perm.indices,
              isMix: true
            })
          }
        })

      } else {
        // Standard Mode: One card per file
        state.productFiles.forEach((f, i) => {
          const id = `${m.id}-${i}`
          if (!state.generatedMockups.has(id)) {
            // Pass the optimized file for rendering
            queue.push({
              mockup: m,
              file: f, // Original file metadata
              renderFile: optimizedFiles[i], // Optimized Content blob
              id: id,
              fileIndex: i,
              isMix: false
            })
          }
        })
      }
    })
    // --- BATCH OPTIMIZATION END ---

    if (queue.length === 0) {
      showToast('All visible templates have already been generated for these images.', 'warning', 3000, { x: e.clientX, y: e.clientY })
      generateBtn.disabled = false
      stopBtn.classList.add('hidden')
      progressContainer.classList.add('hidden')
      return
    }

    batchProcessor.addToQueue(queue)

    batchProcessor.onProgress = (progress) => {
      progressBar.style.width = `${progress.percent}% `
      progressPercent.textContent = `${progress.percent}% `
      progressText.textContent = `Generating ${progress.current}/${progress.total}`
    }

    batchProcessor.onItemComplete = async (item, result) => {
      const card = grid.querySelector(`[data-id="${item.id}"]`)
      if (card) {
        const img = card.querySelector(`#preview-${item.id}`)
        img.src = result.url

        const downloadBtn = card.querySelector('.download-btn')
        downloadBtn.classList.remove('hidden')

        const placeholder = card.querySelector('.placeholder-overlay')
        if (placeholder) placeholder.remove()

        setProcessingState(card, false)
        const badge = card.querySelector('.status-badge')
        badge.innerHTML = `<span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">Done</span>`

        const signature = `${item.file.name}-${item.file.size}-${item.file.lastModified}`
        await generationHistory.save(item.mockup, result.blob, signature)

        state.generatedMockups.add(item.id)

        const generateSingleBtn = card.querySelector('.generate-single-btn')
        if (generateSingleBtn) generateSingleBtn.classList.add('hidden')

        const configBtn = card.querySelector('.config-btn')
        if (configBtn) configBtn.classList.remove('hidden')

        card.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }

    batchProcessor.onError = (error, index) => {
      console.error(`Error generating item ${index}:`, error)
      // We might want to find the card and unset processing state here too if we have the ID,
      // but batchProcessor.onError typically gives us the index/item.
      // Assuming we can't easily find the card without item info in this specific callback structure unless modified.
      // But typically onItemComplete handles success, we might need an onItemError if available or handle it in start.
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

    await batchProcessor.start(async (item) => {
      const card = grid.querySelector(`[data-id="${item.id}"]`)
      if (card) {
        setProcessingState(card, true)
      }

      // Clear previous manual edits
      if (state.cardStates && state.cardStates[item.id]) {
        delete state.cardStates[item.id]
      }

      const overrides = getOverrides()

      // Apply watermark for Free tier users
      overrides.applyWatermark = state.hasWatermark
      console.log('[Generation] Passing applyWatermark:', overrides.applyWatermark, 'to renderer')

      try {
        // Use item.renderFile (optimized) instead of item.file (original)
        // If renderFile is missing (fallback), use item.file
        const fileToUse = item.renderFile || item.file

        // MIX MODE: Pass all layer files if available
        if (item.layerRenderFiles) {
          overrides.layerFiles = item.layerRenderFiles
        }

        const res = await generateMockup(item.mockup, fileToUse, overrides)
        return res
      } catch (e) {
        if (card) setProcessingState(card, false)
        throw e
      }
    }, 1) // Sequential processing to prevent resource contention
  }


  downloadZipBtn.addEventListener('click', async (e) => {
    const generatedIds = Array.from(state.generatedMockups)
    if (generatedIds.length === 0) return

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

      let processed = 0
      for (const id of generatedIds) {
        const img = grid.querySelector(`#preview-${id}`)
        if (img && img.src) {
          try {
            const response = await fetch(img.src)
            const blob = await response.blob()
            const ext = blob.type.split('/')[1] === 'jpeg' ? 'jpg' : blob.type.split('/')[1]
            const name = `mockup_${id}.${ext}`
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
      showToast('Failed to create ZIP file.', 'error', 3000, { x: e.clientX, y: e.clientY })
    } finally {
      document.body.removeChild(overlay)
    }
  })

    // Initial Load handled above by URL check

    // Subscription-based feature locking
    ; (async () => {
      if (isAuthenticated()) {
        try {
          const subStatus = await getSubscriptionStatus()
          const resolution4kOption = sidebar.querySelector('#resolution-4k-option')
          const upgrade4kLink = sidebar.querySelector('#upgrade-4k-link')
          const resolutionSelect = sidebar.querySelector('#output-resolution')

          // Update watermark flag from subscription
          state.hasWatermark = subStatus.has_watermark
          console.log('[Subscription] Status:', subStatus.plan, 'hasWatermark:', subStatus.has_watermark, 'state.hasWatermark:', state.hasWatermark)

          if (!subStatus.can_generate_4k) {
            // User cannot use 4K
            if (resolution4kOption) resolution4kOption.disabled = true
            if (upgrade4kLink) upgrade4kLink.classList.remove('hidden')

            // Block 4K selection
            resolutionSelect?.addEventListener('change', (e) => {
              if (e.target.value === '4k' && !subStatus.can_generate_4k) {
                e.target.value = '2k'
                showToast('4K resolution requires PRO plan', 'warning')
              }
            })
          } else {
            // PRO user: Update 4K option text to remove lock
            if (resolution4kOption) resolution4kOption.textContent = '4K (High)'
          }
        } catch (e) {
          console.warn('Failed to check subscription status', e)
        }
      } else {
        // Anonymous user: Disable 4K
        const resolution4kOption = sidebar.querySelector('#resolution-4k-option')
        const upgrade4kLink = sidebar.querySelector('#upgrade-4k-link')
        const resolutionSelect = sidebar.querySelector('#output-resolution')

        if (resolution4kOption) resolution4kOption.disabled = true
        if (upgrade4kLink) upgrade4kLink.classList.remove('hidden')

        // Block 4K selection for anonymous users
        resolutionSelect?.addEventListener('change', (e) => {
          if (e.target.value === '4k') {
            e.target.value = '2k'
            showToast('4K resolution requires PRO plan', 'warning')
          }
        })
      }
    })()

  return container
}
