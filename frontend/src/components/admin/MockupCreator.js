/*
 * Mockup Creator component for admin users.
 */
import { createMockup } from '../../services/mockupApi.js'
import { MaskEditor } from '../editor/MaskEditor/index.js'

export const MockupCreator = () => {
  const container = document.createElement('div')
  container.className = 'max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 h-full overflow-y-auto'

  // Header
  const header = document.createElement('div')
  header.className = 'mb-8'
  header.innerHTML = `
    <div class="flex items-center space-x-4 mb-4">
        <button id="back-btn" class="text-gray-500 hover:text-gray-700 transition-colors">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
        </button>
        <h1 class="text-2xl font-bold text-gray-900">Create New Template</h1>
    </div>
    <p class="text-gray-500 ml-10">Upload a base image and define the mask area for your product.</p>
  `

  header.querySelector('#back-btn').onclick = () => window.location.hash = '#admin'
  container.appendChild(header)

  const card = document.createElement('div')
  card.className = 'bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mb-8'

  const form = document.createElement('form')
  form.className = 'p-6 space-y-8'

  // 1. Basic Info Section
  const basicInfo = document.createElement('div')
  basicInfo.className = 'space-y-6'
  basicInfo.innerHTML = `
    <h2 class="text-lg font-semibold text-gray-900 border-b border-gray-100 pb-2">1. Basic Information</h2>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">Template Name <span class="text-red-500">*</span></label>
            <input type="text" id="name" required class="input-field" placeholder="e.g. Classic White T-Shirt" />
        </div>
        <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">Visibility</label>
            <div class="flex items-center h-10">
                <input type="checkbox" id="is_public" checked class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded accent-primary-600" />
                <label for="is_public" class="ml-2 block text-sm text-gray-900">Public (visible to everyone)</label>
            </div>
        </div>
        <div class="col-span-full">
            <label class="block text-sm font-medium text-gray-700 mb-2">Tags (comma separated)</label>
            <input type="text" id="tags" class="input-field" placeholder="e.g. t-shirt, summer, cotton" />
        </div>
    </div>
  `
  form.appendChild(basicInfo)

  // 2. Image Upload Section
  const imageSection = document.createElement('div')
  imageSection.className = 'space-y-6'
  imageSection.innerHTML = `
    <h2 class="text-lg font-semibold text-gray-900 border-b border-gray-100 pb-2">2. Base Image & Mask</h2>
    <div>
        <label class="block text-sm font-medium text-gray-700 mb-2">Base Image <span class="text-red-500">*</span></label>
        
        <!-- Upload State -->
        <label for="base_image" class="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-lg hover:border-primary-500 transition-colors cursor-pointer bg-gray-50 w-full block" id="upload-state">
            <div class="space-y-1 text-center">
                <svg class="mx-auto h-12 w-12 text-gray-400" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                    <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <div class="flex text-sm text-gray-600 justify-center">
                    <span class="relative rounded-md font-medium text-primary-600 hover:text-primary-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-primary-500">
                        <span>Upload a file</span>
                    </span>
                    <p class="pl-1">or drag and drop</p>
                </div>
                <p class="text-xs text-gray-500">PNG, JPG, WEBP up to 10MB</p>
            </div>
        </label>

        <!-- Preview State (Hidden initially) -->
        <div id="preview-state" class="hidden relative group max-w-2xl mx-auto">
            <div class="relative rounded-lg overflow-hidden border border-gray-200 bg-gray-50 aspect-video flex items-center justify-center">
                 <img src="" id="preview-img" class="max-h-full max-w-full object-contain object-center w-full h-full absolute inset-0" />
                 <canvas id="preview-mask-overlay" class="absolute inset-0 w-full h-full pointer-events-none"></canvas>
                 
                 <div class="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-40 transition-all duration-200 flex items-center justify-center space-x-4">
                    <label for="base_image" class="cursor-pointer transform translate-y-4 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-200">
                        <div class="bg-white text-gray-900 px-4 py-2 rounded-lg shadow-lg font-medium hover:bg-gray-50 flex items-center space-x-2">
                            <svg class="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                            <span>Change Image</span>
                        </div>
                    </label>
                    <button type="button" id="configure-mask-btn" class="cursor-pointer transform translate-y-4 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-200 delay-75">
                        <div class="bg-primary-600 text-white px-4 py-2 rounded-lg shadow-lg font-medium hover:bg-primary-700 flex items-center space-x-2">
                            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                            <span>Configure Mask</span>
                        </div>
                    </button>
                 </div>
            </div>
             <div id="file-name-preview" class="mt-2 text-sm text-gray-600 text-center font-medium"></div>
        </div>

        <!-- Shared Input -->
        <input id="base_image" name="base_image" type="file" class="sr-only" accept="image/*" required>
    </div>
  `
  form.appendChild(imageSection)

  // Submit Actions
  const actions = document.createElement('div')
  actions.className = 'pt-6 border-t border-gray-100 flex justify-end space-x-3'
  actions.innerHTML = `
    <button type="button" id="cancel-btn" class="btn-secondary">Cancel</button>
    <button type="submit" id="submit-btn" class="btn-primary min-w-[120px]">Create Template</button>
  `
  form.appendChild(actions)

  // Message Area
  const messageDiv = document.createElement('div')
  messageDiv.className = 'text-center text-sm mt-4 hidden'
  form.appendChild(messageDiv)

  // Hidden input
  const hiddenConfigInput = document.createElement('input')
  hiddenConfigInput.type = 'hidden'
  hiddenConfigInput.id = 'generated_config'
  hiddenConfigInput.value = '{}'
  form.appendChild(hiddenConfigInput)

  card.appendChild(form)
  container.appendChild(card)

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

  // --- LOGIC ---

  // File Upload Handling
  const fileInput = form.querySelector('#base_image')
  const uploadState = form.querySelector('#upload-state')
  const previewState = form.querySelector('#preview-state')
  const previewImg = form.querySelector('#preview-img')
  const previewMaskOverlay = form.querySelector('#preview-mask-overlay')
  const fileNamePreview = form.querySelector('#file-name-preview')
  const configureMaskBtn = form.querySelector('#configure-mask-btn')

  // Modal Elements
  const modalEditorContainer = modal.querySelector('#modal-editor-container')

  let currentFile = null
  let currentConfig = {}
  let currentMaskBlob = null

  // Submit Button Reference
  const submitBtn = form.querySelector('#submit-btn')

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0]
    if (file) {
      currentFile = file
      const objectUrl = URL.createObjectURL(file)
      previewImg.src = objectUrl
      fileNamePreview.textContent = file.name

      uploadState.classList.add('hidden')
      previewState.classList.remove('hidden')

      // Initialize with default mask
      // We need image dimensions to create a reasonable default mask
      const img = new Image()
      img.onload = () => {
        const aspect = img.width / img.height
        // Default mask: 50% width, 50% height, centered
        currentConfig = {
          mask: {
            points: [
              { x: 0.25, y: 0.25 },
              { x: 0.75, y: 0.25 },
              { x: 0.75, y: 0.75 },
              { x: 0.25, y: 0.75 }
            ],
            controlPoints: [null, null, null, null]
          }
        }
        hiddenConfigInput.value = JSON.stringify(currentConfig)
        drawPreviewMask()
      }
      img.src = objectUrl
    }
  })

  configureMaskBtn.onclick = () => {
    if (currentFile) {
      openMaskEditor(currentFile)
    }
  }

  function openMaskEditor(file) {
    const objectUrl = URL.createObjectURL(file)
    modalEditorContainer.innerHTML = ''

    const maskEditor = MaskEditor({
      baseImageUrl: objectUrl,
      maskImageUrl: currentMaskBlob ? URL.createObjectURL(currentMaskBlob) : null,
      configJson: JSON.stringify(currentConfig),
      onConfigChange: (config) => {
        // modal.dataset.tempConfig = config // No longer needed
      },
      onSave: (configStr, blob) => {
        hiddenConfigInput.value = configStr
        currentMaskBlob = blob
        try {
          currentConfig = JSON.parse(configStr)
          drawPreviewMask()
        } catch (e) {
          console.error("Invalid config JSON", e)
        }
        modal.classList.add('hidden')
      },
      onCancel: () => {
        modal.classList.add('hidden')
      }
    })

    modalEditorContainer.appendChild(maskEditor)
    modal.classList.remove('hidden')
  }

  function drawPreviewMask() {
    if (!previewImg.src) return

    const ctx = previewMaskOverlay.getContext('2d')
    const width = previewMaskOverlay.offsetWidth
    const height = previewMaskOverlay.offsetHeight

    previewMaskOverlay.width = width
    previewMaskOverlay.height = height

    ctx.clearRect(0, 0, width, height)

    // Calculate rendered image rect (object-contain logic)
    const img = previewImg
    if (!img.naturalWidth) return // Image not loaded yet

    const imgAspect = img.naturalWidth / img.naturalHeight
    const canvasAspect = width / height

    let renderWidth, renderHeight, offsetX, offsetY

    if (canvasAspect > imgAspect) {
      // Canvas is wider than image -> Image fits height
      renderHeight = height
      renderWidth = height * imgAspect
      offsetX = (width - renderWidth) / 2
      offsetY = 0
    } else {
      // Canvas is taller than image -> Image fits width
      renderWidth = width
      renderHeight = width / imgAspect
      offsetX = 0
      offsetY = (height - renderHeight) / 2
    }

    // Draw Raster Mask (Clipping Area) if available
    if (currentMaskBlob) {
      const maskUrl = URL.createObjectURL(currentMaskBlob)
      const maskImg = new Image()
      maskImg.crossOrigin = 'anonymous'
      maskImg.onload = () => {
        ctx.save()
        // Draw mask image (black)
        ctx.drawImage(maskImg, offsetX, offsetY, renderWidth, renderHeight)

        // Tint White
        ctx.globalCompositeOperation = 'source-in'
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
        ctx.fillRect(0, 0, width, height)

        ctx.restore()
        drawQuadOverlay(ctx, offsetX, offsetY, renderWidth, renderHeight)
        URL.revokeObjectURL(maskUrl)
      }
      maskImg.src = maskUrl
    } else {
      drawQuadOverlay(ctx, offsetX, offsetY, renderWidth, renderHeight)
    }
  }

  function drawQuadOverlay(ctx, offsetX, offsetY, renderWidth, renderHeight) {
    if (currentConfig.mask && currentConfig.mask.points) {
      const points = currentConfig.mask.points
      const controlPoints = currentConfig.mask.controlPoints || [null, null, null, null]

      ctx.fillStyle = 'rgba(139, 92, 246, 0.3)'
      ctx.strokeStyle = '#8B5CF6'
      ctx.lineWidth = 2

      ctx.beginPath()
      // Map normalized points (0-1) to rendered image rect
      const mapX = (x) => offsetX + x * renderWidth
      const mapY = (y) => offsetY + y * renderHeight

      ctx.moveTo(mapX(points[0].x), mapY(points[0].y))

      for (let i = 0; i < points.length; i++) {
        const p2 = points[(i + 1) % points.length]
        const cp = controlPoints[i]

        if (cp) {
          ctx.quadraticCurveTo(mapX(cp.x), mapY(cp.y), mapX(p2.x), mapY(p2.y))
        } else {
          ctx.lineTo(mapX(p2.x), mapY(p2.y))
        }
      }

      ctx.closePath()
      ctx.stroke()

      // Draw Corners
      points.forEach(p => {
        ctx.fillStyle = '#F59E0B'
        ctx.beginPath()
        ctx.arc(mapX(p.x), mapY(p.y), 4, 0, Math.PI * 2)
        ctx.fill()
      })
    }
  }


  // Ensure image is loaded before drawing
  previewImg.onload = drawPreviewMask

  // Resize observer to redraw mask when container resizes
  const resizeObserver = new ResizeObserver(() => {
    if (!previewState.classList.contains('hidden')) {
      drawPreviewMask()
    }
  })
  resizeObserver.observe(previewState)


  form.querySelector('#cancel-btn').onclick = () => {
    // Cleanup
    if (modal.parentNode) modal.parentNode.removeChild(modal)
    window.location.hash = '#admin'
  }

  form.onsubmit = async (e) => {
    e.preventDefault()

    const name = form.querySelector('#name').value
    const tagsInput = form.querySelector('#tags').value
    const baseImageFile = fileInput.files[0]
    const isPublic = form.querySelector('#is_public').checked

    const configJsonText = hiddenConfigInput.value

    if (!baseImageFile) {
      showMessage('Please select a base image.', 'error')
      return
    }

    // Allow empty config if user just wants to upload image first? 
    // Or enforce mask? The original code enforced mask.
    // Let's enforce it if it's empty
    if (!configJsonText || configJsonText === '{}') {
      showMessage('Please configure the mask before creating the template.', 'error')
      return
    }

    try {
      submitBtn.disabled = true
      submitBtn.innerHTML = '<div class="animate-spin rounded-full h-4 w-4 border-b-2 border-white inline-block mr-2"></div> Creating...'

      let configJson = {}
      try {
        configJson = JSON.parse(configJsonText || '{}')
      } catch (e) {
        showMessage('Invalid JSON configuration.', 'error')
        submitBtn.disabled = false
        submitBtn.textContent = 'Create Template'
        return
      }

      // Process tags
      const tags = tagsInput.split(',').map(t => t.trim()).filter(t => t)

      const payload = {
        name,
        tags, // JSON.stringify not needed if we pass object and axios handles JSON
        base_image: baseImageFile,
        config_json: JSON.stringify(configJson), // Backend expects JSON string or dict? Serializer handles string parsing. Let's send string to be safe or dict if serializer supports it. Serializer supports both.
        is_public: isPublic
      }

      if (currentMaskBlob) {
        // Convert blob to file for upload logic
        const maskFile = new File([currentMaskBlob], 'mask.png', { type: 'image/png' })
        payload.mask_image = maskFile
      }

      await createMockup(payload)

      showMessage('Template created successfully!', 'success')
      if (modal.parentNode) modal.parentNode.removeChild(modal)
      setTimeout(() => window.location.hash = '#admin', 1500)

    } catch (error) {
      console.error(error)
      showMessage(error.message || 'Failed to create template', 'error')
      submitBtn.disabled = false
      submitBtn.textContent = 'Create Template'
    }
  }

  function showMessage(msg, type) {
    messageDiv.textContent = msg
    messageDiv.className = `text-center text-sm mt-4 p-2 rounded ${type === 'error' ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-600'}`
    messageDiv.classList.remove('hidden')
  }

  return container
}
