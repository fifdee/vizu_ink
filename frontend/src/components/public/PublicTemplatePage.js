/**
 * Public Template Page
 * A dedicated page for a single mockup template.
 * Optimized for SEO and guest viewing.
 */
import api from '../../services/api.js'
import { SEO } from '../../services/seo.js'

export function PublicTemplatePage(identifier) {
  const container = document.createElement('div')
  container.className = 'bg-white min-h-screen pb-12'

  container.innerHTML = `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <!-- Back Link -->
      <a href="/templates/" class="inline-flex items-center text-slate-500 hover:text-primary-600 mb-8 transition-colors">
        <svg class="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        Back to Templates
      </a>

      <!-- Loading State -->
      <div id="loading-state" class="text-center py-20">
        <svg class="w-12 h-12 text-slate-300 animate-spin mx-auto mb-4" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        <p class="text-slate-500 text-lg">Loading template...</p>
      </div>

      <!-- Content (Hidden initially) -->
      <div id="template-content" class="hidden grid grid-cols-1 lg:grid-cols-2 gap-12">
        <!-- Image Column -->
        <div class="space-y-6">
          <div class="aspect-square bg-slate-100 rounded-2xl overflow-hidden shadow-sm border border-slate-200">
            <img id="template-image" class="w-full h-full object-contain" alt="Mockup Template" crossorigin="anonymous" />
          </div>
          
          <!-- Tags -->
          <div class="flex flex-wrap gap-2" id="template-tags">
            <!-- Tags injected here -->
          </div>
        </div>

        <!-- Details Column -->
        <div class="flex flex-col justify-center">
          <h1 id="template-title" class="text-4xl font-bold text-slate-900 mb-4 leading-tight">
            <!-- Title -->
          </h1>
          
          <div class="flex items-center gap-2 mb-6 text-slate-500">
            <span>By <span id="template-author" class="font-medium text-slate-700">Author</span></span>
            <span>•</span>
            <span id="template-date">Date</span>
          </div>

          <p id="template-description" class="text-lg text-slate-600 mb-8 leading-relaxed">
            <!-- Description -->
          </p>

          <div class="flex flex-col sm:flex-row gap-4 mb-12">
            <button id="use-template-btn" class="flex-1 py-4 px-8 bg-gradient-to-r from-primary-600 to-primary-700 text-white rounded-xl font-semibold shadow-lg hover:shadow-xl hover:scale-[1.02] transition-all duration-200 flex items-center justify-center text-lg">
              <svg class="w-6 h-6 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
              Generate with this Template
            </button>
            
            <div class="relative group">
              <button id="share-btn" class="py-4 px-8 bg-white border-2 border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 hover:border-slate-300 transition-colors flex items-center">
                <span>Share</span>
                <svg class="w-4 h-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
              </button>
              
              <!-- Dropdown with Bridge -->
              <div class="absolute right-0 top-full pt-2 w-48 hidden group-hover:block z-50">
                <div class="bg-white rounded-xl shadow-xl border border-slate-100 overflow-hidden">
                  <button id="share-copy" class="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-center text-slate-700 transition-colors">
                     <svg class="w-4 h-4 mr-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                     Copy Link
                  </button>
                  <div class="h-px bg-slate-100 my-1"></div>
                  <button id="share-fb" class="w-full text-left px-4 py-3 hover:bg-blue-50 flex items-center text-slate-700 hover:text-blue-600 transition-colors">
                     <svg class="w-4 h-4 mr-3" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.791-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                     Facebook
                  </button>
                   <button id="share-x" class="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-center text-slate-700 hover:text-black transition-colors">
                     <svg class="w-4 h-4 mr-3" fill="currentColor" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                     X (Twitter)
                  </button>
                  <button id="share-li" class="w-full text-left px-4 py-3 hover:bg-blue-50 flex items-center text-slate-700 hover:text-blue-700 transition-colors">
                     <svg class="w-4 h-4 mr-3" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
                     LinkedIn
                  </button>
                  <button id="share-pin" class="w-full text-left px-4 py-3 hover:bg-red-50 flex items-center text-slate-700 hover:text-red-600 transition-colors">
                     <svg class="w-4 h-4 mr-3" fill="currentColor" viewBox="0 0 24 24"><path d="M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.399.165-1.493-.69-2.433-2.852-2.433-4.587 0-3.738 2.724-7.17 7.85-7.17 4.12 0 7.322 2.996 7.322 6.996 0 4.171-2.611 7.53-6.245 7.53-1.219 0-2.365-.635-2.758-1.386 0 0-.602 2.265-.747 2.818-.269 1.045-1.002 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.367 18.62 0 12.017 0z"/></svg>
                     Pinterest
                  </button>
                </div>
              </div>
            </div>
          </div>
          
          <!-- Features / Trust -->
          <div class="grid grid-cols-2 gap-6 pt-8 border-t border-slate-100">
            <div class="flex items-start">
              <div class="p-2 bg-green-50 text-green-600 rounded-lg mr-3">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <h3 class="font-semibold text-slate-900">High Quality</h3>
                <p class="text-sm text-slate-500">4K resolution output</p>
              </div>
            </div>
            <div class="flex items-start">
              <div class="p-2 bg-blue-50 text-blue-600 rounded-lg mr-3">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <div>
                <h3 class="font-semibold text-slate-900">Instant Generation</h3>
                <p class="text-sm text-slate-500">Ready in seconds</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `

  // Logic to load data
  async function loadTemplate() {
    try {
      const response = await api.get(`/mockups/templates/${identifier}/`)
      const template = response.data

      // Update SEO
      SEO.update(template.title, template.description, template.image_url, `${window.location.origin}/templates/${encodeURIComponent(template.slug || identifier)}/`)

      // Update UI
      container.querySelector('#template-title').textContent = template.title
      container.querySelector('#template-description').textContent = template.description || 'Create stunning product mockups with this high-quality template.'

      const img = container.querySelector('#template-image')
      // Prioritize thumbnails for faster loading and preview effect
      const initialSrc = template.thumbnail_url || template.image_url
      const hoverSrc = template.preview_thumbnail_url

      img.src = initialSrc
      img.alt = template.title

      // Hover Effect
      if (hoverSrc && initialSrc !== hoverSrc) {
        img.addEventListener('mouseenter', () => {
          img.src = hoverSrc
        })
        img.addEventListener('mouseleave', () => {
          img.src = initialSrc
        })

        // Preload hover image
        const preload = new Image()
        preload.src = hoverSrc
      }

      container.querySelector('#template-author').textContent = template.creator.username
      container.querySelector('#template-date').textContent = new Date(template.created_at).toLocaleDateString()

      // Tags
      const tagsContainer = container.querySelector('#template-tags')
      if (template.tags && template.tags.length) {
        tagsContainer.innerHTML = template.tags.map(tag => `
          <span class="px-3 py-1 bg-slate-100 text-slate-600 rounded-full text-sm font-medium">#${tag}</span>
        `).join('')
      }

      // Social Handling
      // Use the current public URL which is now Server-Side Rendered (SSR) via proxy
      // This ensures meta tags (OG, Twitter) are served correctly to crawlers.
      const shareUrl = `${window.location.origin}/templates/${template.slug || template.id}/`
      const url = encodeURIComponent(shareUrl)
      const text = encodeURIComponent(`Check out this ${template.title} mockup template on Vizu!`)

      // Button Action
      const useBtn = container.querySelector('#use-template-btn')
      useBtn.onclick = () => {
        window.location.hash = `#generator?template=${template.id}`
      }

      // Share Logic - Copy Link
      const shareCopy = container.querySelector('#share-copy')
      shareCopy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(window.location.href)

          const originalText = shareCopy.innerHTML
          shareCopy.innerHTML = `<span class="text-green-600 font-medium">Copied!</span>`

          setTimeout(() => {
            shareCopy.innerHTML = originalText
          }, 2000)

        } catch (err) {
          console.error('Failed to copy', err)
        }
      }

      container.querySelector('#share-pin').onclick = () => {
        const pinDesc = template.description
          ? `${template.title} - ${template.description}`
          : template.title

        const pinUrl = encodeURIComponent(`https://pinterest.com/pin/create/button/?url=${encodeURIComponent(shareUrl)}&media=${encodeURIComponent(template.image_url)}&description=${encodeURIComponent(pinDesc)}`)
        window.open(decodeURIComponent(pinUrl), '_blank')
      }



      container.querySelector('#share-fb').onclick = () => {
        window.open(`https://www.facebook.com/sharer/sharer.php?u=${url}`, '_blank')
      }

      container.querySelector('#share-x').onclick = () => {
        window.open(`https://twitter.com/intent/tweet?url=${url}&text=${text}`, '_blank')
      }

      container.querySelector('#share-li').onclick = () => {
        window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`, '_blank')
      }

      // Show content
      container.querySelector('#loading-state').classList.add('hidden')
      container.querySelector('#template-content').classList.remove('hidden')

    } catch (error) {
      console.error('Failed to load template:', error)
      container.querySelector('#loading-state').innerHTML = `
        <div class="text-center py-12 text-red-500">
          <h2 class="text-2xl font-bold mb-2">Template Not Found</h2>
          <p>The template you are looking for does not exist or has been removed.</p>
          <a href="/templates/" class="inline-block mt-4 px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700">Browse Templates</a>
        </div>
      `
    }
  }

  loadTemplate()

  return container
}
