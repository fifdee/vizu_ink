/*
Visual Mask Editor component for defining transformation areas.
Allows interactive manipulation of mask corners and generates JSON configuration.
*/
import { transformEngine } from '../../services/transformEngine.js'
import { segmentationService } from '../../services/segmentationService.js'

export const MaskEditor = ({ baseImageUrl, maskImageUrl, configJson, onConfigChange, onSave, onCancel }) => {
  const editorContainer = document.createElement('div')
  editorContainer.className = 'flex h-full bg-white'

  // --- Sidebar ---
  const sidebar = document.createElement('div')
  sidebar.className = 'w-80 flex-shrink-0 border-r border-gray-200 bg-white overflow-y-auto flex flex-col'

  // 1. Tabs
  const tabsContainer = document.createElement('div')
  tabsContainer.className = 'flex border-b border-gray-200'

  const createTab = (id, label, active = false) => {
    const btn = document.createElement('button')
    btn.className = `flex-1 py-3 text-sm font-medium text-center transition-colors ${active ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`
    btn.textContent = label
    btn.dataset.tab = id
    return btn
  }

  const clippingTab = createTab('clipping', 'Clipping Mask', true)
  const transformTab = createTab('transform', 'Transformation')

  tabsContainer.appendChild(clippingTab)
  tabsContainer.appendChild(transformTab)
  sidebar.appendChild(tabsContainer)

  // Loading Overlay
  const loadingOverlay = document.createElement('div')
  loadingOverlay.className = 'absolute inset-0 bg-white/80 backdrop-blur-sm z-50 flex flex-col items-center justify-center hidden'
  loadingOverlay.innerHTML = `
    <div class="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent mb-4"></div>
    <div class="text-lg font-semibold text-gray-900">Analyzing Image...</div>
    <div class="text-sm text-gray-500">This only happens once per image</div>
  `
  editorContainer.appendChild(loadingOverlay)

  // Constraint Warning Toast
  const toast = document.createElement('div')
  toast.className = 'absolute top-4 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-4 py-2 rounded-lg shadow-lg text-sm font-medium transition-opacity duration-300 opacity-0 pointer-events-none z-50'
  toast.textContent = 'Transformation area cannot be smaller than the clipping mask.'
  editorContainer.appendChild(toast)

  let isCollisionActive = false

  function showConstraintWarning(show) {
    if (show) {
      toast.classList.remove('opacity-0')
    } else {
      toast.classList.add('opacity-0')
    }
  }

  // Content Container
  const contentContainer = document.createElement('div')
  contentContainer.className = 'flex-1 p-6 space-y-6 overflow-y-auto'
  sidebar.appendChild(contentContainer)

  // --- Clipping Controls ---
  const clippingControls = document.createElement('div')
  clippingControls.id = 'clipping-controls'
  clippingControls.className = 'space-y-6'

  // Operation Mode (Draw/Erase)
  const opSection = document.createElement('div')
  opSection.className = 'mb-4'
  opSection.innerHTML = `<h4 class="text-sm font-semibold text-gray-900 mb-2">Operation</h4>`

  const opGrid = document.createElement('div')
  opGrid.className = 'flex space-x-2'

  const createOpBtn = (id, icon, label, active = false) => {
    const btn = document.createElement('button')
    btn.className = `flex-1 flex items-center justify-center py-2 px-3 rounded-lg border transition-all ${active ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300 text-gray-600'}`
    btn.dataset.op = id
    btn.innerHTML = `
      ${icon}
      <span class="text-sm ml-2 font-medium">${label}</span>
    `
    return btn
  }

  const drawOpBtn = createOpBtn('draw', '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" /></svg>', 'Draw', true)
  const eraseOpBtn = createOpBtn('erase', '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 12H4" /></svg>', 'Erase')

  opGrid.appendChild(drawOpBtn)
  opGrid.appendChild(eraseOpBtn)
  opSection.appendChild(opGrid)
  clippingControls.appendChild(opSection)

  // Tools
  const toolsSection = document.createElement('div')
  toolsSection.innerHTML = `<h4 class="text-sm font-semibold text-gray-900 mb-2">Shape Tool</h4>`

  const toolsGrid = document.createElement('div')
  toolsGrid.className = 'grid grid-cols-3 gap-2'

  const createToolBtn = (id, icon, label, active = false) => {
    const btn = document.createElement('button')
    btn.className = `flex flex-col items-center justify-center p-2 rounded-lg border transition-all ${active ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300 text-gray-600'}`
    btn.dataset.tool = id
    btn.innerHTML = `
      ${icon}
      <span class="text-xs mt-1">${label}</span>
    `
    return btn
  }

  const polyBtn = createToolBtn('poly', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>', 'Polygon')
  const curveBtn = createToolBtn('curve', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 12c0-4.418-3.582-8-8-8m0 0v4m0-4h4m4 4c0 4.418 3.582 8 8 8m0 0v-4m0 4h-4" /></svg>', 'Curve')
  const brushBtn = createToolBtn('brush', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>', 'Brush')
  const rectBtn = createToolBtn('rect', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2z" /></svg>', 'Rect')
  const circleBtn = createToolBtn('circle', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>', 'Circle')
  const magicBtn = createToolBtn('magic', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>', 'Magic', true)

  toolsGrid.appendChild(magicBtn)
  toolsGrid.appendChild(polyBtn)
  toolsGrid.appendChild(curveBtn)
  toolsGrid.appendChild(brushBtn)
  toolsGrid.appendChild(rectBtn)
  toolsGrid.appendChild(circleBtn)
  toolsSection.appendChild(toolsGrid)
  clippingControls.appendChild(toolsSection)

  // Brush Size
  const sizeSection = document.createElement('div')
  sizeSection.id = 'brush-size-section'
  // Default hidden, only shown for brush
  sizeSection.className = 'hidden'
  sizeSection.innerHTML = `
    <div class="flex justify-between mb-2">
      <label class="text-sm font-medium text-gray-700">Size</label>
      <span class="text-sm text-gray-500" id="brush-size-val">20px</span>
    </div>
    <input type="range" id="brush-size" min="1" max="100" value="20" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer">
  `
  clippingControls.appendChild(sizeSection)

  // Threshold (Magic Wand)
  const thresholdSection = document.createElement('div')
  thresholdSection.id = 'threshold-section'
  thresholdSection.className = ''
  thresholdSection.innerHTML = `
    <div class="flex justify-between mb-2">
      <label class="text-sm font-medium text-gray-700">Threshold</label>
      <span class="text-sm text-gray-500" id="threshold-val">50</span>
    </div>
    <input type="range" id="threshold" min="0" max="100" value="50" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer">
  `
  clippingControls.appendChild(thresholdSection)

  // Actions
  const clipActions = document.createElement('div')
  clipActions.className = 'pt-4 border-t border-gray-100'
  const clearBtn = document.createElement('button')
  clearBtn.className = 'btn-secondary w-full justify-center text-red-600 hover:bg-red-50 hover:border-red-200'
  clearBtn.textContent = 'Clear Mask'
  clipActions.appendChild(clearBtn)
  clippingControls.appendChild(clipActions)

  contentContainer.appendChild(clippingControls)

  // --- Transformation Controls ---
  const transformControls = document.createElement('div')
  transformControls.id = 'transform-controls'
  transformControls.className = 'space-y-6 hidden'

  // Helper to create section header
  const createSectionHeader = (title) => {
    const h = document.createElement('h4')
    h.className = 'text-sm font-semibold text-gray-900 mb-2'
    h.textContent = title
    return h
  }

  // 1. Perspective Section
  const perspectiveSection = document.createElement('div')
  perspectiveSection.className = 'pb-4 border-b border-gray-200'
  perspectiveSection.appendChild(createSectionHeader('Perspective'))

  const perspectiveBtn = document.createElement('button')
  perspectiveBtn.id = 'toggle-perspective'
  perspectiveBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 transition-colors'
  perspectiveBtn.textContent = 'Edit Perspective'
  perspectiveSection.appendChild(perspectiveBtn)

  const perspectiveTools = document.createElement('div')
  perspectiveTools.id = 'perspective-tools'
  perspectiveTools.className = 'hidden space-y-2'

  const resetTransformBtn = document.createElement('button')
  resetTransformBtn.className = 'w-full py-1.5 text-xs text-gray-600 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200'
  resetTransformBtn.textContent = 'Fit to Mask'
  perspectiveTools.appendChild(resetTransformBtn)
  perspectiveSection.appendChild(perspectiveTools)

  transformControls.appendChild(perspectiveSection)

  // 2. Warping (Bending) Section
  const warpingSection = document.createElement('div')
  warpingSection.className = 'pb-4 border-b border-gray-200'
  warpingSection.appendChild(createSectionHeader('Warping'))

  const warpingBtn = document.createElement('button')
  warpingBtn.id = 'toggle-warping'
  warpingBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 transition-colors'
  warpingBtn.textContent = 'Edit Warping'
  warpingSection.appendChild(warpingBtn)

  const warpingTools = document.createElement('div')
  warpingTools.id = 'warping-tools'
  warpingTools.className = 'hidden space-y-2'

  const warpToolGrid = document.createElement('div')
  warpToolGrid.className = 'flex space-x-2'

  const createWarpToolBtn = (id, label, active = false) => {
    const btn = document.createElement('button')
    btn.className = `flex-1 py-1.5 px-2 text-xs font-medium rounded border transition-colors ${active ? 'bg-primary-50 border-primary-500 text-primary-700' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`
    btn.textContent = label
    btn.dataset.warpTool = id
    return btn
  }

  const warpAddBtn = createWarpToolBtn('add', 'Add warp vector', false)
  const warpRemoveBtn = createWarpToolBtn('remove', 'Remove Warp')

  warpToolGrid.appendChild(warpAddBtn)
  warpToolGrid.appendChild(warpRemoveBtn)
  warpingTools.appendChild(warpToolGrid)

  const resetEdgesBtn = document.createElement('button')
  resetEdgesBtn.id = 'reset-edges-bending'
  resetEdgesBtn.className = 'w-full py-1.5 text-xs text-gray-600 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200 mt-2'
  resetEdgesBtn.textContent = 'Reset Edges Bending'
  warpingTools.appendChild(resetEdgesBtn)

  // Displacement Strength Slider
  const displacementSection = document.createElement('div')
  displacementSection.className = 'mt-3 pt-3 border-t border-gray-100'
  displacementSection.innerHTML = `
    <div class="flex justify-between mb-1">
      <label class="text-xs font-medium text-gray-700">Displacement Strength</label>
      <span class="text-xs text-gray-500" id="displacement-val">0</span>
    </div>
    <input type="range" id="displacement-strength" min="0" max="100" value="0" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer">
  `
  warpingTools.appendChild(displacementSection)

  warpingSection.appendChild(warpingTools)

  transformControls.appendChild(warpingSection)

  // 2.5 Image Placement Mode Section
  const placementSection = document.createElement('div')
  placementSection.className = 'pb-4 border-b border-gray-200'
  placementSection.appendChild(createSectionHeader('Image placement mode'))

  const placementModeDiv = document.createElement('div')
  placementModeDiv.className = 'flex space-x-4 items-center'

  const createPlacementRadio = (value, label, checked = false) => {
    const wrapper = document.createElement('label')
    wrapper.className = 'flex items-center cursor-pointer'
    wrapper.innerHTML = `
      <input type="radio" name="image_placement_mode" value="${value}" ${checked ? 'checked' : ''} class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300">
      <span class="ml-2 text-sm text-gray-700">${label}</span>
    `
    return wrapper
  }

  const autoRadio = createPlacementRadio('auto', 'Auto', true)
  const coverRadio = createPlacementRadio('cover', 'Cover')
  const fitRadio = createPlacementRadio('fit', 'Fit')

  // Info tooltip for Auto
  const infoIcon = document.createElement('span')
  infoIcon.className = 'ml-1 text-gray-400 hover:text-gray-600 cursor-help relative group'
  infoIcon.innerHTML = `
    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
    <div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 w-48 p-2 bg-gray-800 text-white text-xs rounded shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 text-center">
      Opaque images (<5% transparency) use 'cover', others use 'fit'.
    </div>
  `
  autoRadio.querySelector('span').appendChild(infoIcon)

  placementModeDiv.appendChild(autoRadio)
  placementModeDiv.appendChild(coverRadio)
  placementModeDiv.appendChild(fitRadio)
  placementSection.appendChild(placementModeDiv)

  transformControls.appendChild(placementSection)

  // 2.6 Vertical Alignment Section (NEW)
  const vAlignSection = document.createElement('div')
  vAlignSection.className = 'pb-4 border-b border-gray-200'
  vAlignSection.appendChild(createSectionHeader('Vertical alignment'))

  const vAlignModeDiv = document.createElement('div')
  vAlignModeDiv.className = 'flex flex-wrap gap-3'

  const createVAlignRadio = (value, label, checked = false) => {
    const wrapper = document.createElement('label')
    wrapper.className = 'flex items-center cursor-pointer'
    wrapper.innerHTML = `
      <input type="radio" name="vertical_alignment" value="${value}" ${checked ? 'checked' : ''} class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300">
      <span class="ml-1.5 text-xs text-gray-700 capitalize">${label}</span>
    `
    return wrapper
  }

  const vAlignOptions = ['top', 'center', 'bottom']
  vAlignOptions.forEach(opt => {
    vAlignModeDiv.appendChild(createVAlignRadio(opt, opt, opt === 'center'))
  })
  vAlignSection.appendChild(vAlignModeDiv)
  transformControls.appendChild(vAlignSection)

  // 2.7 Horizontal Alignment Section (NEW)
  const hAlignSection = document.createElement('div')
  hAlignSection.className = 'pb-4 border-b border-gray-200'
  hAlignSection.appendChild(createSectionHeader('Horizontal alignment'))

  const hAlignModeDiv = document.createElement('div')
  hAlignModeDiv.className = 'flex flex-wrap gap-3'

  const createHAlignRadio = (value, label, checked = false) => {
    const wrapper = document.createElement('label')
    wrapper.className = 'flex items-center cursor-pointer'
    wrapper.innerHTML = `
      <input type="radio" name="horizontal_alignment" value="${value}" ${checked ? 'checked' : ''} class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300">
      <span class="ml-1.5 text-xs text-gray-700 capitalize">${label}</span>
    `
    return wrapper
  }

  const hAlignOptions = ['left', 'center', 'right']
  hAlignOptions.forEach(opt => {
    hAlignModeDiv.appendChild(createHAlignRadio(opt, opt, opt === 'center'))
  })
  hAlignSection.appendChild(hAlignModeDiv)
  transformControls.appendChild(hAlignSection)

  // 3. Print Area Section
  const printAreaSection = document.createElement('div')
  printAreaSection.className = 'pb-4 border-b border-gray-200'
  printAreaSection.appendChild(createSectionHeader("Area for 'fit' placement"))

  const printAreaBtn = document.createElement('button')
  printAreaBtn.id = 'toggle-print-area'
  printAreaBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 transition-colors'
  printAreaBtn.textContent = 'Define Area'
  printAreaSection.appendChild(printAreaBtn)

  const printAreaTools = document.createElement('div')
  printAreaTools.id = 'print-area-tools'
  printAreaTools.className = 'hidden space-y-2'

  const resetPrintAreaBtn = document.createElement('button')
  resetPrintAreaBtn.id = 'reset-print-area'
  resetPrintAreaBtn.className = 'w-full py-1.5 text-xs text-gray-600 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200'
  resetPrintAreaBtn.textContent = 'Reset to Full Area'
  printAreaTools.appendChild(resetPrintAreaBtn)
  printAreaSection.appendChild(printAreaTools)

  transformControls.appendChild(printAreaSection)

  // 4. Sample Image Section
  const sampleSection = document.createElement('div')
  sampleSection.className = 'pt-2'
  sampleSection.appendChild(createSectionHeader('Sample image (display only)'))

  const sampleToggleLabel = document.createElement('label')
  sampleToggleLabel.className = 'flex items-center cursor-pointer mb-3'
  sampleToggleLabel.innerHTML = `
    <input type="checkbox" id="enable_sample_image" class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded" />
    <span class="ml-2 text-sm text-gray-700">Preview with sample image</span>
  `
  sampleSection.appendChild(sampleToggleLabel)

  const sampleControls = document.createElement('div')
  sampleControls.id = 'sample-controls'
  sampleControls.className = 'hidden space-y-3 pl-6 border-l-2 border-gray-100'

  // File Input
  const fileInputDiv = document.createElement('div')
  fileInputDiv.innerHTML = `
    <input type="file" id="sample_image" accept="image/*"
      class="block w-full text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3
      file:rounded-full file:border-0 file:text-xs file:font-semibold
      file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100" />
  `
  sampleControls.appendChild(fileInputDiv)

  // Placement Mode (Removed redundant fit_mode, using main image_placement_mode)
  const placementDiv = document.createElement('div')
  placementDiv.innerHTML = `
    <div class="text-xs text-gray-500 italic">
      Preview uses "Image placement mode" setting above.
    </div>
  `
  sampleControls.appendChild(placementDiv)

  // Removed Position Selector as requested

  sampleSection.appendChild(sampleControls)
  transformControls.appendChild(sampleSection)

  contentContainer.appendChild(transformControls)

  // References for Event Listeners
  // We need to re-select these later or assign them to variables now.
  // Let's rely on querySelector in the event listener section or assign IDs.


  // --- Shared Controls (Zoom & Actions) ---
  const footer = document.createElement('div')
  footer.className = 'p-6 border-t border-gray-200 bg-gray-50 space-y-4'

  // Zoom
  const zoomControls = document.createElement('div')
  zoomControls.className = 'flex items-center space-x-2 bg-white p-2 rounded-lg border border-gray-200'
  zoomControls.innerHTML = `
    <button type="button" id="zoom-out" class="p-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded" title="Zoom Out">
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 12H4" /></svg>
    </button>
    <span id="zoom-level" class="text-sm font-medium text-gray-700 flex-1 text-center">100%</span>
    <button type="button" id="zoom-in" class="p-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded" title="Zoom In">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
    </button>
  `
  footer.appendChild(zoomControls)

  // Undo/Redo Controls
  const historyControls = document.createElement('div')
  historyControls.className = 'flex items-center space-x-2 bg-white p-2 rounded-lg border border-gray-200'
  historyControls.innerHTML = `
    <button type="button" id="undo-btn" class="p-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded disabled:opacity-50 disabled:cursor-not-allowed" title="Undo (Ctrl+Z)">
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
    </button>
    <button type="button" id="redo-btn" class="p-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded disabled:opacity-50 disabled:cursor-not-allowed" title="Redo (Ctrl+Y)">
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 10h-10a8 8 0 00-8 8v2M21 10l-6 6m6-6l-6-6" /></svg>
    </button>
  `
  footer.appendChild(historyControls)

  const undoBtn = historyControls.querySelector('#undo-btn')
  const redoBtn = historyControls.querySelector('#redo-btn')

  undoBtn.onclick = () => undo()
  redoBtn.onclick = () => redo()

  // Save/Cancel
  if (onSave || onCancel) {
    const btnGroup = document.createElement('div')
    btnGroup.className = 'flex flex-col space-y-2'

    if (onSave) {
      const saveBtn = document.createElement('button')
      saveBtn.className = 'btn-primary w-full justify-center'
      saveBtn.textContent = 'Save Configuration'
      saveBtn.onclick = async () => {
        const configStr = generateConfig()
        if (!configStr) {
          alert('Please define a clipping mask and transformation mask before saving.')
          return
        }

        if (isMaskEmpty()) {
          alert('The clipping mask is empty. Please draw a mask before saving.')
          return
        }

        const blob = await new Promise(resolve => maskCanvas.toBlob(resolve, 'image/png'))
        onSave(configStr, blob)
      }
      btnGroup.appendChild(saveBtn)
    }

    if (onCancel) {
      const cancelBtn = document.createElement('button')
      cancelBtn.className = 'btn-secondary w-full justify-center'
      cancelBtn.textContent = 'Cancel'
      cancelBtn.onclick = onCancel
      btnGroup.appendChild(cancelBtn)
    }
    footer.appendChild(btnGroup)
  }

  sidebar.appendChild(footer)

  editorContainer.appendChild(sidebar)
  // --- Main Area (Canvas) ---
  const mainArea = document.createElement('div')
  mainArea.className = 'flex-1 relative bg-gray-100 overflow-hidden flex items-center justify-center'

  const canvas = document.createElement('canvas')
  canvas.className = 'shadow-lg bg-white'
  mainArea.appendChild(canvas)
  const ctx = canvas.getContext('2d')

  editorContainer.appendChild(mainArea)

  // Mask state
  let mode = 'clipping' // 'clipping' | 'transform'
  let drawMode = 'draw' // 'draw' | 'erase'
  let drawingTool = 'magic' // Default to magic wand
  let brushSize = 20
  let threshold = 50
  let isDrawing = false
  let lastDrawPos = null
  let shapeStartPos = null // For drag-to-create shapes
  let polyPoints = [] // For polygon tool

  // Mask Canvas (Offscreen)
  const maskCanvas = document.createElement('canvas')
  const maskCtx = maskCanvas.getContext('2d')

  // Transform State
  let maskQuadrilateral = []
  let maskControlPoints = []
  let selectedPoint = null
  let hoveredEdge = null
  let boundaryPoints = []
  let cachedMaskBB = null

  // Print Area State
  let printArea = null // {x, y, w, h} in UV coordinates (0-1)
  let isEditingPrintArea = false
  let selectedPrintAreaHandle = null

  // Refactored Transformation State
  let activeTransformMode = 'none' // 'none', 'perspective', 'warping', 'printArea'
  let warpVectors = [] // Array of { start: {x, y}, end: {x, y} } in UV/Image space
  let activeWarpTool = 'add' // 'add', 'remove'
  let isWarping = false // Dragging state for warp tool

  let mouseMoveTimeout = null // Debounce for config updates

  // Helper to get point at UV coordinate within the quad
  function getPointAtUV(u, v) {
    // Bilinear interpolation of the quad
    const p0 = maskQuadrilateral[0]
    const p1 = maskQuadrilateral[1]
    const p2 = maskQuadrilateral[2]
    const p3 = maskQuadrilateral[3]

    const topX = p0.x * (1 - u) + p1.x * u
    const topY = p0.y * (1 - u) + p1.y * u

    const bottomX = p3.x * (1 - u) + p2.x * u
    const bottomY = p3.y * (1 - u) + p2.y * u

    const x = topX * (1 - v) + bottomX * v
    const y = topY * (1 - v) + bottomY * v

    return { x, y }
  }

  function fitTransformToMask(forceReset = false) {
    // Find bounding box of non-transparent pixels in maskCanvas
    const w = maskCanvas.width
    const h = maskCanvas.height
    const imgData = maskCtx.getImageData(0, 0, w, h).data
    let minX = w, minY = h, maxX = 0, maxY = 0
    let found = false

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const alpha = imgData[(y * w + x) * 4 + 3]
        if (alpha > 0) { // Non-transparent
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
          found = true
        }
      }
    }

    if (!found) return

    // Ensure we don't collapse if single pixel
    if (maxX <= minX) maxX = minX + 10
    if (maxY <= minY) maxY = minY + 10

    const maskBB = { minX, maxX, minY, maxY }

    // If empty or reset requested (we can pass a flag, but for now assume if empty)
    if (maskQuadrilateral.length === 0 || forceReset) {
      maskQuadrilateral = [
        { x: minX, y: minY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
        { x: minX, y: maxY }
      ]
      maskControlPoints = [null, null, null, null]
    } else {
      // Smart Expand: Ensure current shape covers maskBB
      const shapeBB = getShapeBoundingBox()

      const diffLeft = maskBB.minX - shapeBB.minX
      const diffRight = maskBB.maxX - shapeBB.maxX
      const diffTop = maskBB.minY - shapeBB.minY
      const diffBottom = maskBB.maxY - shapeBB.maxY

      // Apply expansion if needed (only expand, never shrink)
      if (diffLeft < 0) {
        // Move left side (p0, p3) and cp3 (left edge) left
        maskQuadrilateral[0].x += diffLeft
        maskQuadrilateral[3].x += diffLeft
        if (maskControlPoints[3]) maskControlPoints[3].x += diffLeft
      }
      if (diffRight > 0) {
        // Move right side (p1, p2) and cp1 (right edge) right
        maskQuadrilateral[1].x += diffRight
        maskQuadrilateral[2].x += diffRight
        if (maskControlPoints[1]) maskControlPoints[1].x += diffRight
      }
      if (diffTop < 0) {
        // Move top side (p0, p1) and cp0 (top edge) up
        maskQuadrilateral[0].y += diffTop
        maskQuadrilateral[1].y += diffTop
        if (maskControlPoints[0]) maskControlPoints[0].y += diffTop
      }
      if (diffBottom > 0) {
        // Move bottom side (p2, p3) and cp2 (bottom edge) down
        maskQuadrilateral[2].y += diffBottom
        maskQuadrilateral[3].y += diffBottom
        if (maskControlPoints[2]) maskControlPoints[2].y += diffBottom
      }
    }
  }

  function getShapeBoundingBox() {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity

    for (let i = 0; i < 4; i++) {
      const p1 = maskQuadrilateral[i]
      const p2 = maskQuadrilateral[(i + 1) % 4]
      const cp = maskControlPoints[i]

      if (cp) {
        // Bezier extrema
        const extrema = getBezierExtrema(p1, p2, cp)
        minX = Math.min(minX, extrema.minX)
        maxX = Math.max(maxX, extrema.maxX)
        minY = Math.min(minY, extrema.minY)
        maxY = Math.max(maxY, extrema.maxY)
      } else {
        // Line segment
        minX = Math.min(minX, p1.x, p2.x)
        maxX = Math.max(maxX, p1.x, p2.x)
        minY = Math.min(minY, p1.y, p2.y)
        maxY = Math.max(maxY, p1.y, p2.y)
      }
    }
    return { minX, maxX, minY, maxY }
  }

  function getBezierExtrema(p0, p2, p1) { // Note: p1 is control point in my helper logic usually, but here passed as arg
    // Quadratic Bezier: B(t) = (1-t)^2 P0 + 2(1-t)t P1 + t^2 P2
    // Derivative roots for extrema
    const tX = (p0.x - p1.x) / (p0.x - 2 * p1.x + p2.x)
    const tY = (p0.y - p1.y) / (p0.y - 2 * p1.y + p2.y)

    const xValues = [p0.x, p2.x]
    const yValues = [p0.y, p2.y]

    if (tX > 0 && tX < 1) {
      const x = (1 - tX) ** 2 * p0.x + 2 * (1 - tX) * tX * p1.x + tX ** 2 * p2.x
      xValues.push(x)
    }
    if (tY > 0 && tY < 1) {
      const y = (1 - tY) ** 2 * p0.y + 2 * (1 - tY) * tY * p1.y + tY ** 2 * p2.y
      yValues.push(y)
    }

    return {
      minX: Math.min(...xValues),
      maxX: Math.max(...xValues),
      minY: Math.min(...yValues),
      maxY: Math.max(...yValues)
    }
  }

  let sampleImage = null
  let hoveredControlPoint = null
  let draggedControlPoint = null

  let imageLoaded = false
  let sampleImageUrl = null
  let blendedImage = null
  let needsPerspectiveUpdate = false
  let perspectiveUpdateInProgress = false

  // Zoom and Pan state
  let scale = 1
  let offset = { x: 0, y: 0 }
  let isPanning = false
  let isSpacePressed = false
  let startPan = { x: 0, y: 0 }

  // History State
  const MAX_HISTORY = 20
  let editorHistory = []
  let historyIndex = -1

  function saveState() {
    // Invalidate cache
    cachedMaskBB = null

    // 1. Capture Mask Data
    const maskData = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height)

    // 2. Capture Transform State
    const transformState = {
      quad: JSON.parse(JSON.stringify(maskQuadrilateral)),
      cps: JSON.parse(JSON.stringify(maskControlPoints)),
      warpVectors: JSON.parse(JSON.stringify(warpVectors)),
      printArea: printArea ? JSON.parse(JSON.stringify(printArea)) : null
    }

    // 3. Capture UI State (Placement & Alignment)
    const placement = sidebar.querySelector('input[name="image_placement_mode"]:checked')?.value || 'auto'
    const vAlign = sidebar.querySelector('input[name="vertical_alignment"]:checked')?.value || 'center'
    const hAlign = sidebar.querySelector('input[name="horizontal_alignment"]:checked')?.value || 'center'
    const displacementScale = parseInt(sidebar.querySelector('#displacement-strength').value, 10) || 0

    const state = {
      mode: mode, // Save current mode to auto-switch back
      activeTransformMode: activeTransformMode, // Save active transform tool
      maskData: maskData,
      transform: transformState,
      ui: {
        placement,
        verticalAlign: vAlign,
        horizontalAlign: hAlign,
      }
    }

    // Remove redo history
    if (historyIndex < editorHistory.length - 1) {
      editorHistory = editorHistory.slice(0, historyIndex + 1)
    }

    editorHistory.push(state)
    if (editorHistory.length > MAX_HISTORY) {
      editorHistory.shift()
    } else {
      historyIndex++
    }
    updateHistoryButtons()
  }


  function restoreState(state) {
    // 1. Restore Mode (Auto-switch if needed)
    if (state.mode !== mode) {
      switchMode(state.mode)
    }

    // 1b. Restore Active Transform Mode
    if (state.mode === 'transform') {
      if (activeTransformMode !== state.activeTransformMode) {
        setActiveTransformMode(state.activeTransformMode)
      }
    }

    // 2. Restore Mask
    maskCtx.putImageData(state.maskData, 0, 0)
    cachedMaskBB = null

    // 3. Restore Transform State
    maskQuadrilateral = JSON.parse(JSON.stringify(state.transform.quad))
    maskControlPoints = JSON.parse(JSON.stringify(state.transform.cps))
    warpVectors = JSON.parse(JSON.stringify(state.transform.warpVectors))
    printArea = state.transform.printArea ? JSON.parse(JSON.stringify(state.transform.printArea)) : null

    // 4. Restore UI State
    if (state.ui) {
      const placementRadio = sidebar.querySelector(`input[name="image_placement_mode"][value="${state.ui.placement}"]`)
      if (placementRadio) placementRadio.checked = true

      const vRadio = sidebar.querySelector(`input[name="vertical_alignment"][value="${state.ui.verticalAlign}"]`)
      if (vRadio) vRadio.checked = true

      const hRadio = sidebar.querySelector(`input[name="horizontal_alignment"][value="${state.ui.horizontalAlign}"]`)
      if (hRadio) hRadio.checked = true

      const dispSlider = sidebar.querySelector('#displacement-strength')
      if (dispSlider) {
        dispSlider.value = state.ui.displacementScale || 0
        const valDisplay = sidebar.querySelector('#displacement-val')
        if (valDisplay) valDisplay.textContent = state.ui.displacementScale || 0
      }
    }

    // Update Visuals
    needsPerspectiveUpdate = true
    requestAnimationFrame(updateTransform)
    draw()
    updateHistoryButtons()
  }

  function undo() {
    if (historyIndex > 0) {
      historyIndex--
      restoreState(editorHistory[historyIndex])
    }
  }

  function redo() {
    if (historyIndex < editorHistory.length - 1) {
      historyIndex++
      restoreState(editorHistory[historyIndex])
    }
  }

  function calculateBoundaryPoints() {
    const w = maskCanvas.width
    const h = maskCanvas.height
    const data = maskCtx.getImageData(0, 0, w, h).data
    boundaryPoints = []

    // Simple edge detection: check if pixel is opaque and has transparent neighbor
    // Optimization: Skip pixels to reduce count
    const step = 4
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const i = (y * w + x) * 4
        if (data[i + 3] > 0) {
          // Check neighbors
          let isEdge = false
          if (x === 0 || x === w - 1 || y === 0 || y === h - 1) isEdge = true
          else {
            const top = ((y - 1) * w + x) * 4 + 3
            const bottom = ((y + 1) * w + x) * 4 + 3
            const left = (y * w + (x - 1)) * 4 + 3
            const right = (y * w + (x + 1)) * 4 + 3
            if (data[top] === 0 || data[bottom] === 0 || data[left] === 0 || data[right] === 0) {
              isEdge = true
            }
          }

          if (isEdge) {
            boundaryPoints.push({ x, y })
          }
        }
      }
    }
  }

  function checkMaskCoverage(quad, cps) {
    // Check if all boundary points are inside the quad
    // We can use the inverse bilinear interpolation (getUVAtPoint)
    // If u,v are within 0-1, then point is inside.
    // However, getUVAtPoint is iterative and slow for many points.
    // Optimization: Check if point is inside the polygon defined by the quad.
    // Ray casting algorithm.

    // Pre-calculate quad polygon
    const poly = quad

    for (const p of boundaryPoints) {
      if (!isPointInPolygon(p, poly)) {
        return false
      }
    }
    return true
  }

  function isPointInPolygon(p, polygon) {
    let inside = false
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x, yi = polygon[i].y
      const xj = polygon[j].x, yj = polygon[j].y

      const intersect = ((yi > p.y) !== (yj > p.y)) &&
        (p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi)
      if (intersect) inside = !inside
    }
    return inside
  }

  function updateHistoryButtons() {
    undoBtn.disabled = historyIndex <= 0
    redoBtn.disabled = historyIndex >= editorHistory.length - 1
  }

  // --- Event Listeners for Controls ---

  // --- Event Listeners for Controls ---

  // Tabs
  clippingTab.onclick = () => switchMode('clipping')
  transformTab.onclick = () => switchMode('transform')

  function switchMode(newMode) {
    mode = newMode
    cachedMaskBB = null // Invalidate cache
    if (mode === 'transform') {
      calculateBoundaryPoints()
    } else if (mode === 'clipping') {
      setActiveTransformMode('none')
    }

    // Update Tabs
    clippingTab.className = `flex-1 py-3 text-sm font-medium text-center transition-colors ${mode === 'clipping' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`
    transformTab.className = `flex-1 py-3 text-sm font-medium text-center transition-colors ${mode === 'transform' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`

    // Show/Hide Controls
    if (mode === 'clipping') {
      sidebar.querySelector('#clipping-controls').classList.remove('hidden')
      sidebar.querySelector('#transform-controls').classList.add('hidden')
    } else {
      sidebar.querySelector('#clipping-controls').classList.add('hidden')
      sidebar.querySelector('#transform-controls').classList.remove('hidden')

      // Initialize transform points to bounding box of mask if needed
      if (maskQuadrilateral.length === 0) {
        fitTransformToMask()
      }
    }
    draw()
  }

  // Helper to set active transform mode
  function setActiveTransformMode(newMode) {
    activeTransformMode = newMode === activeTransformMode ? 'none' : newMode

    // Reset Collision State
    isCollisionActive = false
    showConstraintWarning(false)

    // Reset UI states
    const perspectiveBtn = sidebar.querySelector('#toggle-perspective')
    const perspectiveTools = sidebar.querySelector('#perspective-tools')
    const warpingBtn = sidebar.querySelector('#toggle-warping')
    const warpingTools = sidebar.querySelector('#warping-tools')
    const printAreaBtn = sidebar.querySelector('#toggle-print-area')
    const printAreaTools = sidebar.querySelector('#print-area-tools')

    // Perspective
    if (activeTransformMode === 'perspective') {
      perspectiveBtn.textContent = 'Done'
      perspectiveBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-primary-500 bg-primary-50 text-primary-700 transition-colors'
      perspectiveTools.classList.remove('hidden')
    } else {
      perspectiveBtn.textContent = 'Edit Perspective'
      perspectiveBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 transition-colors'
      perspectiveTools.classList.add('hidden')
    }

    // Warping
    if (activeTransformMode === 'warping') {
      warpingBtn.textContent = 'Done'
      warpingBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-primary-500 bg-primary-50 text-primary-700 transition-colors'
      warpingTools.classList.remove('hidden')

      // Reset tool selection - User request: "Add warp vector" should not be selected by default
      activeWarpTool = null
      sidebar.querySelectorAll('#warping-tools button[data-tool]').forEach(btn => {
        btn.className = 'flex-1 py-1.5 px-2 text-xs font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded shadow-sm'
      })
    } else {
      warpingBtn.textContent = 'Edit Warping'
      warpingBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 transition-colors'
      warpingTools.classList.add('hidden')
    }

    // Print Area
    if (activeTransformMode === 'printArea') {
      isEditingPrintArea = true
      if (!printArea) {
        printArea = { x: 0, y: 0, w: 1, h: 1 }
      }
      printAreaBtn.textContent = 'Done'
      printAreaBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-primary-500 bg-primary-50 text-primary-700 transition-colors'
      printAreaTools.classList.remove('hidden')
    } else {
      isEditingPrintArea = false
      printAreaBtn.textContent = 'Define Area'
      printAreaBtn.className = 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 transition-colors'
      printAreaTools.classList.add('hidden')
    }

    // Trigger update to refresh grid visibility
    needsPerspectiveUpdate = true
    requestAnimationFrame(updateTransform)

    draw()
  }

  // --- Clipping Controls Listeners ---

  // Operation Mode (Draw/Erase)
  const opBtns = sidebar.querySelectorAll('[data-op]')
  opBtns.forEach(btn => {
    btn.onclick = () => {
      drawMode = btn.dataset.op
      // Update UI
      opBtns.forEach(b => {
        const active = b.dataset.op === drawMode
        b.className = `flex-1 flex items-center justify-center py-2 px-3 rounded-lg border transition-all ${active ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300 text-gray-600'}`
      })
    }
  })

  // Tools
  const toolBtns = sidebar.querySelectorAll('[data-tool]')
  toolBtns.forEach(btn => {
    btn.onclick = () => {
      drawingTool = btn.dataset.tool
      // Update UI
      toolBtns.forEach(b => {
        const active = b.dataset.tool === drawingTool
        b.className = `flex flex-col items-center justify-center p-2 rounded-lg border transition-all ${active ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300 text-gray-600'}`
      })

      // Show/Hide specific controls
      const sizeSection = sidebar.querySelector('#brush-size-section')
      const thresholdSection = sidebar.querySelector('#threshold-section')

      if (drawingTool === 'brush' || drawingTool === 'eraser') {
        sizeSection.classList.remove('hidden')
      } else {
        sizeSection.classList.add('hidden')
      }

      if (drawingTool === 'magic') {
        thresholdSection.classList.remove('hidden')
      } else {
        thresholdSection.classList.add('hidden')
      }
    }
  })

  // Brush Size
  const brushSizeInput = sidebar.querySelector('#brush-size')
  brushSizeInput.oninput = (e) => {
    brushSize = parseInt(e.target.value)
    sidebar.querySelector('#brush-size-val').textContent = `${brushSize}px`
  }

  // Threshold
  const thresholdInput = sidebar.querySelector('#threshold')
  thresholdInput.oninput = (e) => {
    threshold = parseInt(e.target.value)
    sidebar.querySelector('#threshold-val').textContent = threshold
  }

  // Clear Mask
  clearBtn.onclick = () => {
    if (confirm('Are you sure you want to clear the mask?')) {
      maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height)
      saveState()
      draw()
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
    }
  }

  // Transform Controls Listeners
  sidebar.querySelector('#toggle-perspective').onclick = () => setActiveTransformMode('perspective')
  sidebar.querySelector('#toggle-warping').onclick = () => setActiveTransformMode('warping')
  sidebar.querySelector('#toggle-print-area').onclick = () => setActiveTransformMode('printArea')

  // Perspective Tools
  sidebar.querySelector('#perspective-tools button').onclick = () => { // Fit to Mask
    fitTransformToMask(true)
    isCollisionActive = false
    showConstraintWarning(false)
    draw()
    needsPerspectiveUpdate = true
    requestAnimationFrame(updateTransform)
  }

  // Warping Tools
  const warpBtns = sidebar.querySelectorAll('[data-warp-tool]')
  warpBtns.forEach(btn => {
    btn.onclick = () => {
      if (activeWarpTool === btn.dataset.warpTool) {
        activeWarpTool = null // Toggle off
      } else {
        activeWarpTool = btn.dataset.warpTool // Toggle on
      }
      // Update UI
      warpBtns.forEach(b => {
        b.className = `flex-1 py-1.5 px-2 text-xs font-medium rounded border transition-colors ${b.dataset.warpTool === activeWarpTool ? 'bg-primary-50 border-primary-500 text-primary-700' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`
      })
    }
  })

  // Print Area Tools
  sidebar.querySelector('#reset-print-area').onclick = () => {
    printArea = { x: 0, y: 0, w: 1, h: 1 }
    draw()
    needsPerspectiveUpdate = true

    requestAnimationFrame(updateTransform)
    saveState()
  }

  // Sample Image Controls
  const sampleToggle = sidebar.querySelector('#enable_sample_image')
  // sampleControls is already defined in the UI creation section, but we need to re-select it or use the variable if it's in scope.
  // The previous declaration was const sampleControls = ... inside the UI creation block.
  // If that block is in the same scope (it is, inside MaskEditor), then we can't redeclare it.
  // However, the UI creation might be in the main function scope.
  // Let's just use the existing variable or re-assign if it was let.
  // Actually, I'll just remove the const declaration and use the selector directly or rename it.
  const sampleControlsDiv = sidebar.querySelector('#sample-controls')

  sampleToggle.onchange = (e) => {
    if (e.target.checked) {
      sampleControlsDiv.classList.remove('hidden')
    } else {
      sampleControlsDiv.classList.add('hidden')
    }
    draw()
    needsPerspectiveUpdate = true
    requestAnimationFrame(updateTransform)
  }

  sidebar.querySelector('#sample_image').onchange = (e) => {
    const file = e.target.files[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (evt) => {
        sampleImage = new Image()
        sampleImage.onload = () => {
          imageLoaded = true // Reuse existing flag or create new? imageLoaded is for base image.
          // We need a separate flag or check for sampleImage
          draw()
          needsPerspectiveUpdate = true
          requestAnimationFrame(updateTransform)
        }
        sampleImage.src = evt.target.result
      }
      reader.readAsDataURL(file)
    }
  }

  sidebar.querySelectorAll('input[name="image_placement_mode"]').forEach(radio => {
    radio.onchange = () => {
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      saveState()
    }
  })

  sidebar.querySelectorAll('input[name="vertical_alignment"]').forEach(radio => {
    radio.onchange = () => {
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      saveState()
    }
  })

  sidebar.querySelectorAll('input[name="horizontal_alignment"]').forEach(radio => {
    radio.onchange = () => {
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      saveState()
    }
  })


  // Helper: Smart Clip Path (for Transform Mode preview)
  function applySmartClipPath(ctx, quadPoints, controlPoints, width, height) {
    if (!quadPoints || quadPoints.length === 0) return
    ctx.beginPath()
    const hasBend = controlPoints.some(cp => cp !== null)

    if (hasBend) {
      ctx.moveTo(quadPoints[0].x, quadPoints[0].y)
      for (let i = 0; i < quadPoints.length; i++) {
        const p2 = quadPoints[(i + 1) % quadPoints.length]
        const cp = controlPoints[i]
        if (cp) {
          ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y)
        } else {
          ctx.lineTo(p2.x, p2.y)
        }
      }
    } else {
      ctx.moveTo(quadPoints[0].x, quadPoints[0].y)
      for (let i = 1; i < quadPoints.length; i++) {
        ctx.lineTo(quadPoints[i].x, quadPoints[i].y)
      }
    }
    ctx.closePath()
    // Note: In new logic, we use maskCanvas for clipping, but this is still useful for the perspective quad
  }

  // Initialize Mask (Default Rectangle)
  function initMask() {
    // Clear mask
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height)

    // Initial history state
    if (editorHistory.length === 0) {
      saveState()
    }

    initTransformPoints()
  }

  function initTransformPoints() {
    // Default: Empty transform
    maskQuadrilateral = []
    maskControlPoints = [null, null, null, null]

    // Initial history state
    if (editorHistory.length === 0) {
      saveState()
    }
  }


  // Reset Edges Bending
  const resetEdgesBending = () => {
    maskControlPoints = [null, null, null, null]
    draw()
    needsPerspectiveUpdate = true
    requestAnimationFrame(updateTransform)
    saveState()
  }

  // --- Event Listeners ---
  sidebar.querySelector('#reset-edges-bending').onclick = resetEdgesBending

  // Update transformed sample image
  let isUpdatingTransform = false

  // -------------------------------------------------------------------------
  // REPLACE the existing updateTransform() function with this fixed version
  // -------------------------------------------------------------------------

  async function updateTransform() {
    // 1. If busy, flag that an update is needed and return (debounce/throttle logic)
    if (isUpdatingTransform) {
      needsPerspectiveUpdate = true
      return
    }

    // 2. If no update needed, stop
    if (!needsPerspectiveUpdate) return

    isUpdatingTransform = true

    // Consume the flag immediately
    needsPerspectiveUpdate = false

    // Note: We removed the blocking check for missing images here. 
    // We let generatePreview decide what to render (empty vs wireframe).

    try {
      await generatePreview()
      draw()
    } catch (error) {
      console.error('Error generating preview:', error)
      if (error.stack) console.error(error.stack)
      blendedImage = null
      draw()
    } finally {
      // 3. Unlock the variable
      isUpdatingTransform = false

      // 4. If a change happened while we were generating, run again immediately
      if (needsPerspectiveUpdate) {
        requestAnimationFrame(updateTransform)
      }
    }
  }

  // -------------------------------------------------------------------------
  // REPLACE the existing generatePreview() function with this fixed version
  // -------------------------------------------------------------------------

  async function generatePreview() {
    if (!imageLoaded) return

    const enableSampleImage = sidebar.querySelector('#enable_sample_image').checked
    const hasSampleImage = !!sampleImage

    // LOGIC FIX: 
    // 1. We use a real image ONLY if enabled AND uploaded.
    const shouldUseRealImage = enableSampleImage && hasSampleImage

    // 2. We show the mesh ONLY if Warping mode is active.
    const isWarpingActive = activeTransformMode === 'warping'

    // Optimization: If there is no real image to show AND we are not warping (no mesh), 
    // then there is nothing to render. Clear the preview and exit.
    if (!shouldUseRealImage && !isWarpingActive) {
      blendedImage = null
      return
    }

    const baseImg = img

    // Prepare Input Image: Use sample if valid, otherwise dummy transparent canvas
    let productImg = shouldUseRealImage ? sampleImage : null
    if (!productImg) {
      const dummy = document.createElement('canvas')
      dummy.width = baseImg.naturalWidth
      dummy.height = baseImg.naturalHeight
      productImg = dummy
    }

    const config = {
      transform: {
        placement: sidebar.querySelector('input[name="image_placement_mode"]:checked').value,
        verticalAlign: sidebar.querySelector('input[name="vertical_alignment"]:checked').value,
        horizontalAlign: sidebar.querySelector('input[name="horizontal_alignment"]:checked').value,
        type: maskControlPoints.some(cp => cp !== null) ? 'bend' : 'perspective'
      }
    }

    const previewCanvas = document.createElement('canvas')
    previewCanvas.width = baseImg.naturalWidth
    previewCanvas.height = baseImg.naturalHeight
    const prevCtx = previewCanvas.getContext('2d')
    prevCtx.imageSmoothingEnabled = true
    prevCtx.imageSmoothingQuality = 'high'

    // Draw Base Image
    prevCtx.drawImage(baseImg, 0, 0, baseImg.naturalWidth, baseImg.naturalHeight)

    // Transform Product
    let transformedCanvas = null

    // Resolve Auto Mode
    let placement = config.transform?.placement || 'cover'
    let fit = placement
    if (placement === 'auto') {
      const hasTransparency = transformEngine.detectTransparency(productImg)
      fit = hasTransparency ? 'fit' : 'cover'
    }

    const verticalAlign = config.transform?.verticalAlign || 'center'
    const horizontalAlign = config.transform?.horizontalAlign || 'center'

    // Handle Print Area for "Fit" mode
    let imageToTransform = productImg
    let transformFit = fit

    // Points are already in image space
    const scaledQuad = maskQuadrilateral
    const scaledCPs = maskControlPoints

    if (fit === 'fit' && printArea) {
      const texWidth = baseImg.naturalWidth
      const texHeight = baseImg.naturalHeight
      const texCanvas = document.createElement('canvas')
      texCanvas.width = texWidth
      texCanvas.height = texHeight
      const texCtx = texCanvas.getContext('2d')

      const paX = printArea.x * texWidth
      const paY = printArea.y * texHeight
      const paW = printArea.w * texWidth
      const paH = printArea.h * texHeight

      const pTL = getPointAtUV(printArea.x, printArea.y)
      const pTR = getPointAtUV(printArea.x + printArea.w, printArea.y)
      const pBL = getPointAtUV(printArea.x, printArea.y + printArea.h)
      const pBR = getPointAtUV(printArea.x + printArea.w, printArea.y + printArea.h)

      const dist = (p1, p2) => Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2))
      const avgWidth = (dist(pTL, pTR) + dist(pBL, pBR)) / 2
      const avgHeight = (dist(pTL, pBL) + dist(pTR, pBR)) / 2

      const screenAspect = (avgHeight > 0) ? avgWidth / avgHeight : 1
      const imgAspect = productImg.width / productImg.height

      let drawW, drawH, drawX, drawY

      if (imgAspect > screenAspect) {
        drawW = paW
        drawH = paH * screenAspect / imgAspect
        drawX = paX
        // Vertical Alignment
        if (verticalAlign === 'top') {
          drawY = paY
        } else if (verticalAlign === 'bottom') {
          drawY = paY + (paH - drawH)
        } else {
          drawY = paY + (paH - drawH) / 2
        }
      } else {
        drawH = paH
        drawW = paW * imgAspect / screenAspect
        drawY = paY
        // Horizontal Alignment
        if (horizontalAlign === 'left') {
          drawX = paX
        } else if (horizontalAlign === 'right') {
          drawX = paX + (paW - drawW)
        } else {
          drawX = paX + (paW - drawW) / 2
        }
      }

      texCtx.clearRect(0, 0, texWidth, texHeight)
      texCtx.drawImage(productImg, drawX, drawY, drawW, drawH)

      imageToTransform = texCanvas
      transformFit = 'fill'
    }

    // Normalize warp vectors
    const normalizedWarpVectors = warpVectors.map(v => ({
      start: { x: v.start.x / baseImg.naturalWidth, y: v.start.y / baseImg.naturalHeight },
      end: { x: v.end.x / baseImg.naturalWidth, y: v.end.y / baseImg.naturalHeight }
    }))

    // Generate Displacement Map
    const displacementScale = parseInt(sidebar.querySelector('#displacement-strength').value, 10) || 0
    let displacementMap = null
    if (displacementScale > 0) {
      const dispCanvas = document.createElement('canvas')
      dispCanvas.width = baseImg.naturalWidth
      dispCanvas.height = baseImg.naturalHeight
      const dispCtx = dispCanvas.getContext('2d')
      dispCtx.drawImage(baseImg, 0, 0)
      displacementMap = dispCtx.getImageData(0, 0, baseImg.naturalWidth, baseImg.naturalHeight)
    }

    if (config.transform.type === 'bend') {
      transformedCanvas = await transformEngine.applyTransform(imageToTransform, {
        type: 'bend',
        bendConfig: { points: scaledQuad, controlPoints: scaledCPs },
        warpVectors: normalizedWarpVectors,
        canvasWidth: baseImg.naturalWidth,
        canvasHeight: baseImg.naturalHeight,
        fit: transformFit,
        verticalAlign,
        horizontalAlign,
        printArea,
        debug: false,
        showGrid: isWarpingActive, // <--- Overlay mesh if Warping is active
        displacementMap,
        displacementScale
      })
    } else {
      const targetPoints = scaledQuad.reduce((acc, p) => [...acc, p.x, p.y], [])
      transformedCanvas = await transformEngine.applyTransform(imageToTransform, {
        type: 'perspective',
        targetPoints: targetPoints,
        warpVectors: normalizedWarpVectors,
        canvasWidth: baseImg.naturalWidth,
        canvasHeight: baseImg.naturalHeight,
        fit: transformFit,
        verticalAlign,
        horizontalAlign,
        printArea,
        debug: false,
        showGrid: isWarpingActive, // <--- Overlay mesh if Warping is active
        displacementMap,
        displacementScale
      })
    }

    if (transformedCanvas) {
      if (shouldUseRealImage) {
        // SCENARIO 1: Real Image. Apply Masking & Shading.
        // Even if mesh is visible (debug=true), we mask it because it's part of the preview.

        // Apply Clipping Mask (Raster)
        const tempCtx = document.createElement('canvas').getContext('2d')
        tempCtx.canvas.width = previewCanvas.width
        tempCtx.canvas.height = previewCanvas.height

        // Draw Mask
        tempCtx.drawImage(maskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

        // Composite Product
        tempCtx.globalCompositeOperation = 'source-in'
        tempCtx.drawImage(transformedCanvas, 0, 0)

        // Draw to Preview
        prevCtx.drawImage(tempCtx.canvas, 0, 0)
      } else {
        // SCENARIO 2: No Real Image (e.g. Unchecked).
        // Draw Raw Output. If debug=true, this is the wireframe on transparent.
        // We do NOT mask this, so the user can see the full wireframe clearly.
        prevCtx.drawImage(transformedCanvas, 0, 0)
      }
    }

    // Apply Shading (ONLY for real images)
    if (shouldUseRealImage) {
      const tempCanvas = document.createElement('canvas')
      tempCanvas.width = previewCanvas.width
      tempCanvas.height = previewCanvas.height
      const tempCtx = tempCanvas.getContext('2d')
      tempCtx.drawImage(baseImg, 0, 0, previewCanvas.width, previewCanvas.height)
      const baseData = tempCtx.getImageData(0, 0, previewCanvas.width, previewCanvas.height).data

      const shadingCanvas = document.createElement('canvas')
      shadingCanvas.width = previewCanvas.width
      shadingCanvas.height = previewCanvas.height
      const shadingCtx = shadingCanvas.getContext('2d')
      const shadingID = shadingCtx.createImageData(previewCanvas.width, previewCanvas.height)
      const sData = shadingID.data

      let totalLum = 0, count = 0
      for (let i = 0; i < baseData.length; i += 16) {
        totalLum += baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
        count++
      }
      const avgLum = count > 0 ? totalLum / count : 128

      for (let i = 0; i < baseData.length; i += 4) {
        const gray = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
        let val = (gray - avgLum) * 1.2 + 128
        val = Math.max(0, Math.min(255, val))
        sData[i] = val; sData[i + 1] = val; sData[i + 2] = val; sData[i + 3] = 255
      }
      shadingCtx.putImageData(shadingID, 0, 0)

      if (transformedCanvas) {
        shadingCtx.globalCompositeOperation = 'destination-in'
        shadingCtx.drawImage(transformedCanvas, 0, 0, previewCanvas.width, previewCanvas.height)
      }

      shadingCtx.globalCompositeOperation = 'destination-in'
      shadingCtx.drawImage(maskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

      prevCtx.save()
      prevCtx.globalCompositeOperation = 'hard-light'
      prevCtx.globalAlpha = 0.8
      prevCtx.drawImage(shadingCanvas, 0, 0)
      prevCtx.restore()
    }

    blendedImage = new Image()
    blendedImage.src = previewCanvas.toDataURL()
    await new Promise(resolve => {
      blendedImage.onload = resolve
    })
  }

  // Load and draw image
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    imageLoaded = true

    // maskCanvas matches image resolution
    maskCanvas.width = img.naturalWidth
    maskCanvas.height = img.naturalHeight

    // Initial fit
    if (canvas.width && canvas.height) {
      const fitScale = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight) * 0.9
      scale = fitScale
      offset.x = (canvas.width - img.naturalWidth * scale) / 2
      offset.y = (canvas.height - img.naturalHeight * scale) / 2
    }

    let configLoaded = false
    if (configJson && configJson.trim()) {
      try {
        const config = JSON.parse(configJson)
        // Load Transform Points
        if (config.mask && config.mask.points) {
          maskQuadrilateral = config.mask.points.map(p => ({ x: p.x * img.naturalWidth, y: p.y * img.naturalHeight }))
          if (config.mask.controlPoints) {
            maskControlPoints = config.mask.controlPoints.map(cp => cp ? { x: cp.x * img.naturalWidth, y: cp.y * img.naturalHeight } : null)
          }

          // Load Print Area
          if (config.transform && config.transform.printArea) {
            printArea = config.transform.printArea
          }

          // Load Warp Vectors
          if (config.transform && config.transform.warpVectors) {
            const denormalizedWarpVectors = config.transform.warpVectors.map(v => ({
              start: { x: v.start.x * img.naturalWidth, y: v.start.y * img.naturalHeight },
              end: { x: v.end.x * img.naturalWidth, y: v.end.y * img.naturalHeight }
            }))
            warpVectors = denormalizedWarpVectors
          }

          // Restore Image Placement Mode
          if (config.transform && config.transform.placement) {
            const placementRadio = sidebar.querySelector(`input[name="image_placement_mode"][value="${config.transform.placement}"]`)
            if (placementRadio) placementRadio.checked = true
          } else if (config.transform) { // Default to auto if not present (backward compatibility)
            const autoRadio = sidebar.querySelector('input[name="image_placement_mode"][value="auto"]')
            if (autoRadio) autoRadio.checked = true
          }

          // Restore Image Alignment (Vertical/Horizontal)
          if (config.transform) {
            let vAlign = 'center'
            let hAlign = 'center'

            if (config.transform.verticalAlign) {
              vAlign = config.transform.verticalAlign
            }
            if (config.transform.horizontalAlign) {
              hAlign = config.transform.horizontalAlign
            }

            // Backward compatibility for 'position'
            if (!config.transform.verticalAlign && !config.transform.horizontalAlign && config.transform.position) {
              const pos = config.transform.position
              if (pos.includes('top')) vAlign = 'top'
              else if (pos.includes('bottom')) vAlign = 'bottom'

              if (pos.includes('left')) hAlign = 'left'
              else if (pos.includes('right')) hAlign = 'right'
            }

            const vRadio = sidebar.querySelector(`input[name="vertical_alignment"][value="${vAlign}"]`)
            if (vRadio) vRadio.checked = true

            const hRadio = sidebar.querySelector(`input[name="horizontal_alignment"][value="${hAlign}"]`)
            if (hRadio) hRadio.checked = true
          }

          configLoaded = true
        }
        // Note: Mask Image loading is handled separately (passed as prop or fetched?
        // Currently we don't have the mask image URL in props.
        // We might need to fetch it if editing an existing mockup.
        // For now, we assume starting fresh or user redraws.)
      } catch (e) { console.error(e) }
    }

    if (!configLoaded) {
      initMask()
    }

    // Load mask image if available
    if (maskImageUrl) {
      const maskImg = new Image()
      maskImg.crossOrigin = 'anonymous'
      maskImg.onload = () => {
        maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height)
        maskCtx.drawImage(maskImg, 0, 0, maskCanvas.width, maskCanvas.height)
        // Clear history and save initial state
        editorHistory = []
        historyIndex = -1
        saveState()
        draw()
      }
      maskImg.src = maskImageUrl
    } else if (configLoaded) {
      // If config loaded but no mask image, we might want to init default or leave empty?
      // For now, let's init default if it seems empty
      // initMask() // Don't overwrite if we want to respect potential empty state, but usually we want something.
      // Actually, if we have points, we might want to reconstruct the mask? 
      // But we don't have a way to reconstruct raster mask from points easily without filling the quad.
      // Let's just initMask if no maskImage to be safe.
      if (!maskImageUrl) initMask()
    }

    draw()
  }
  img.src = baseImageUrl

  // Reusable temp canvas for drawing
  const tempCanvas = document.createElement('canvas')

  // Draw everything
  function draw() {
    // Reset transform to ensure clearRect works on the full canvas and we don't accumulate transforms
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    ctx.save()
    ctx.translate(offset.x, offset.y)
    ctx.scale(scale, scale)

    if (imageLoaded) {
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight)
    }

    // Draw Sample Image (if enabled OR if we have a generated wireframe to show)
    // We rely on blendedImage being null if we shouldn't show anything.
    if (blendedImage) {
      ctx.drawImage(blendedImage, 0, 0, img.naturalWidth, img.naturalHeight)
    }

    // Draw Mask Overlay (Clipping Mode)
    if (mode === 'clipping') {
      ctx.save()

      // We want to show the user what is "masked IN" (visible) vs "masked OUT" (hidden).
      // The maskCanvas has black drawing where the image should be visible.
      // So we want to tint everything RED, EXCEPT where the mask is black.

      // 1. Draw the mask as White with 50% opacity
      // We need to create a white version of the mask
      if (tempCanvas.width !== maskCanvas.width || tempCanvas.height !== maskCanvas.height) {
        tempCanvas.width = maskCanvas.width
        tempCanvas.height = maskCanvas.height
      }
      const tempCtx = tempCanvas.getContext('2d')
      tempCtx.globalCompositeOperation = 'source-over' // Reset GCO
      tempCtx.clearRect(0, 0, tempCanvas.width, tempCanvas.height)

      // Draw the mask (black)
      tempCtx.drawImage(maskCanvas, 0, 0)

      // Composite to make it blue
      tempCtx.globalCompositeOperation = 'source-in'
      tempCtx.fillStyle = '#3B82F6' // Blue
      tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height)

      // Draw to main canvas with opacity
      ctx.globalAlpha = 0.5
      ctx.drawImage(tempCanvas, 0, 0, img.naturalWidth, img.naturalHeight)
      ctx.globalAlpha = 1.0

      ctx.restore()

      // Draw Brush Cursor

    }

    // Draw Controls ON TOP (if sample image is enabled or not)
    ctx.save()

    ctx.globalCompositeOperation = 'source-over'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // --- A. PERSPECTIVE MODE ---
    if (activeTransformMode === 'perspective' && maskQuadrilateral.length > 0) {
      ctx.lineWidth = 2 / scale
      ctx.strokeStyle = '#6366F1' // Indigo

      // Draw Quad Outline
      ctx.beginPath()
      ctx.moveTo(maskQuadrilateral[0].x, maskQuadrilateral[0].y)
      for (let i = 0; i < maskQuadrilateral.length; i++) {
        const p2 = maskQuadrilateral[(i + 1) % 4]
        ctx.lineTo(p2.x, p2.y)
      }
      ctx.closePath()
      ctx.stroke()

      // Draw Corner Handles
      maskQuadrilateral.forEach((p, i) => {
        ctx.fillStyle = selectedPoint === i ? '#F59E0B' : '#6366F1'
        ctx.beginPath()
        ctx.arc(p.x, p.y, 8 / scale, 0, Math.PI * 2)
        ctx.fill()
      })
    }

    // --- B. WARPING MODE ---
    if (activeTransformMode === 'warping') {
      if (maskQuadrilateral.length > 0) {
        // 1. Draw Continuous Outline Path (Solid Green)
        ctx.save()
        ctx.strokeStyle = '#10B981' // Green
        ctx.lineWidth = 2 / scale
        ctx.setLineDash([]) // Solid line

        ctx.beginPath()
        ctx.moveTo(maskQuadrilateral[0].x, maskQuadrilateral[0].y)

        for (let i = 0; i < 4; i++) {
          const p2 = maskQuadrilateral[(i + 1) % 4]
          const cp = maskControlPoints[i]

          if (cp) {
            ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y)
          } else {
            ctx.lineTo(p2.x, p2.y)
          }
        }
        ctx.closePath()
        ctx.stroke()
        ctx.restore()

        // 2. Draw Handles & Scaffolding
        for (let i = 0; i < 4; i++) {
          const cp = maskControlPoints[i]
          const p1 = maskQuadrilateral[i]
          const p2 = maskQuadrilateral[(i + 1) % 4]

          if (cp) {
            // Active Bend: Scaffolding + Handle
            ctx.save()
            ctx.strokeStyle = '#10B981'
            ctx.lineWidth = 1 / scale
            ctx.setLineDash([5 / scale, 5 / scale]) // Dashed lines

            ctx.beginPath()
            ctx.moveTo(p1.x, p1.y)
            ctx.lineTo(cp.x, cp.y)
            ctx.lineTo(p2.x, p2.y)
            ctx.stroke()
            ctx.restore()

            // Handle Dot
            ctx.beginPath()
            ctx.fillStyle = '#10B981'
            ctx.arc(cp.x, cp.y, 6 / scale, 0, Math.PI * 2)
            ctx.fill()
          } else {
            // No Bend: Midpoint Handle
            const midX = (p1.x + p2.x) / 2
            const midY = (p1.y + p2.y) / 2

            ctx.beginPath()
            ctx.fillStyle = 'rgba(16, 185, 129, 0.5)'
            ctx.arc(midX, midY, 5 / scale, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }

      // 3. Draw Warp Vectors
      warpVectors.forEach(v => {
        const start = v.start
        const end = v.end

        ctx.beginPath()
        ctx.moveTo(start.x, start.y)
        ctx.lineTo(end.x, end.y)
        ctx.strokeStyle = '#EF4444' // Red
        ctx.lineWidth = 2 / scale
        ctx.setLineDash([])
        ctx.stroke()

        // Arrowhead
        const angle = Math.atan2(end.y - start.y, end.x - start.x)
        const headLen = 10 / scale
        ctx.beginPath()
        ctx.moveTo(end.x, end.y)
        ctx.lineTo(end.x - headLen * Math.cos(angle - Math.PI / 6), end.y - headLen * Math.sin(angle - Math.PI / 6))
        ctx.lineTo(end.x - headLen * Math.cos(angle + Math.PI / 6), end.y - headLen * Math.sin(angle + Math.PI / 6))
        ctx.fillStyle = '#EF4444'
        ctx.fill()
      })
    }

    // --- C. PRINT AREA MODE ---
    if (activeTransformMode === 'printArea' && printArea) {
      const pTL = getPointAtUV(printArea.x, printArea.y)
      const pTR = getPointAtUV(printArea.x + printArea.w, printArea.y)
      const pBR = getPointAtUV(printArea.x + printArea.w, printArea.y + printArea.h)
      const pBL = getPointAtUV(printArea.x, printArea.y + printArea.h)

      // Dashed Box
      ctx.save()
      ctx.setLineDash([5 / scale, 5 / scale])
      ctx.strokeStyle = '#F59E0B' // Amber
      ctx.lineWidth = 2 / scale
      ctx.beginPath()
      ctx.moveTo(pTL.x, pTL.y)
      ctx.lineTo(pTR.x, pTR.y)
      ctx.lineTo(pBR.x, pBR.y)
      ctx.lineTo(pBL.x, pBL.y)
      ctx.closePath()
      ctx.stroke()
      ctx.restore()

      // Handles
      const handles = [pTL, pTR, pBR, pBL, { x: (pTL.x + pBR.x) / 2, y: (pTL.y + pBR.y) / 2 }]
      handles.forEach(h => {
        ctx.beginPath()
        ctx.fillStyle = '#F59E0B'
        ctx.arc(h.x, h.y, 6 / scale, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 2 / scale
        ctx.stroke()
      })
    }

    // --- D. COLLISION WARNING ---
    if (isCollisionActive) {
      ctx.save()
      // Create red mask overlay
      const tempC = document.createElement('canvas')
      tempC.width = maskCanvas.width
      tempC.height = maskCanvas.height
      const tCtx = tempC.getContext('2d')

      tCtx.drawImage(maskCanvas, 0, 0)
      tCtx.globalCompositeOperation = 'source-in'
      tCtx.fillStyle = '#EF4444' // Red
      tCtx.fillRect(0, 0, tempC.width, tempC.height)

      ctx.drawImage(tempC, 0, 0, img.naturalWidth, img.naturalHeight)
      ctx.restore()
    }

    ctx.restore() // End of Controls ON TOP

    // Draw Brush Cursor or Shape Preview
    if (mode === 'clipping' && lastDrawPos) {
      ctx.save()

      ctx.strokeStyle = drawMode === 'erase' ? '#EF4444' : 'white'
      ctx.lineWidth = 1 / scale
      ctx.shadowColor = 'black'
      ctx.shadowBlur = 2

      if (isDrawing && shapeStartPos && (drawingTool === 'rect' || drawingTool === 'circle')) {
        // Draw Shape Preview
        const start = shapeStartPos
        const current = { x: lastDrawPos.x, y: lastDrawPos.y } // Use lastDrawPos which is already local? No, lastDrawPos is global?
        // Actually lastDrawPos is updated in mousemove.
        // Let's use the logic from mousemove if possible, or just re-calculate.
        // Wait, shapeStartPos is in canvas coords.
        // We need to draw relative to offset/scale.
        // Actually we are already translated/scaled.
        // So we can just draw using shapeStartPos and lastDrawPos (which are in canvas coords).

        const w = lastDrawPos.x - start.x
        const h = lastDrawPos.y - start.y

        ctx.beginPath()
        if (drawingTool === 'rect') {
          ctx.rect(start.x, start.y, w, h)
        } else {
          const radius = Math.sqrt(w * w + h * h)
          ctx.arc(start.x, start.y, radius, 0, Math.PI * 2)
        }
        ctx.stroke()
      } else if (drawingTool === 'brush') {
        // Brush Cursor
        ctx.beginPath()
        ctx.arc(lastDrawPos.x, lastDrawPos.y, brushSize / 2, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.restore()
    }

    // Draw Polygon/Curve Preview
    if (mode === 'clipping' && (drawingTool === 'poly' || drawingTool === 'curve') && polyPoints.length > 0) {
      ctx.save()

      ctx.strokeStyle = drawMode === 'erase' ? '#EF4444' : '#3B82F6'
      ctx.lineWidth = 2 / scale
      ctx.fillStyle = drawMode === 'erase' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(59, 130, 246, 0.2)'

      ctx.beginPath()

      if (drawingTool === 'curve' && polyPoints.length > 1) {
        // Draw smooth curve
        const pointsToDraw = [...polyPoints]
        if (lastDrawPos) pointsToDraw.push(lastDrawPos)
        drawSmoothPath(ctx, pointsToDraw)
      } else {
        // Draw straight lines
        ctx.moveTo(polyPoints[0].x, polyPoints[0].y)
        for (let i = 1; i < polyPoints.length; i++) {
          ctx.lineTo(polyPoints[i].x, polyPoints[i].y)
        }
        if (lastDrawPos) {
          ctx.lineTo(lastDrawPos.x, lastDrawPos.y)
        }
      }
      ctx.stroke()

      // Draw points
      ctx.fillStyle = '#fff'
      ctx.strokeStyle = drawMode === 'erase' ? '#EF4444' : '#3B82F6'
      polyPoints.forEach(p => {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 4 / scale, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      })

      ctx.restore()
    }
  }

  // Zoom handlers


  const updateZoomDisplay = () => {
    sidebar.querySelector('#zoom-level').textContent = `${Math.round(scale * 100)}% `
  }

  sidebar.querySelector('#zoom-in').onclick = () => {
    scale = Math.min(scale * 1.2, 5)
    updateZoomDisplay()
    draw()
  }

  sidebar.querySelector('#zoom-out').onclick = () => {
    scale = Math.max(scale / 1.2, 0.1)
    updateZoomDisplay()
    draw()
  }

  function getMousePos(e) {
    const rect = canvas.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left - offset.x) / scale,
      y: (e.clientY - rect.top - offset.y) / scale
    }
  }

  // Key handlers
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !isSpacePressed) {
      isSpacePressed = true
      canvas.style.cursor = 'grab'
    }
  })

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      isSpacePressed = false
      isPanning = false
      canvas.style.cursor = 'crosshair'
    }
    if (e.code === 'Escape' && (drawingTool === 'poly' || drawingTool === 'curve')) {
      if (polyPoints.length > 2) {
        drawPoly(polyPoints, drawingTool === 'curve')
      }
      polyPoints = []
      draw()
    }

    // Undo/Redo Shortcuts
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
      e.preventDefault()
      undo()
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
      e.preventDefault()
      redo()
    }
  })

  // Mouse Handlers
  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 1 || isSpacePressed) {
      isPanning = true
      startPan = { x: e.clientX - offset.x, y: e.clientY - offset.y }
      canvas.style.cursor = 'grabbing'
      return
    }

    const { x, y } = getMousePos(e)

    if (mode === 'clipping') {
      isDrawing = true
      lastDrawPos = { x, y }

      if (drawingTool === 'rect' || drawingTool === 'circle') {
        shapeStartPos = { x, y }
      } else if (drawingTool === 'poly' || drawingTool === 'curve') {
        // Check if clicking start point to close
        if (polyPoints.length > 2) {
          const start = polyPoints[0]
          const dist = Math.sqrt(Math.pow(x - start.x, 2) + Math.pow(y - start.y, 2))
          if (dist < 10 / scale) {
            drawPoly(polyPoints, drawingTool === 'curve')
            polyPoints = []
            draw()
            return
          }
        }
        polyPoints.push({ x, y })
        draw()
      } else if (drawingTool === 'magic') {
        handleMagicWand(x, y)
      } else {
        drawOnMask(x, y)
      }
    } else if (mode === 'transform') {
      // Warping Logic
      if (activeTransformMode === 'warping') {
        // Check Control Points (Edges) - Allow dragging in Warping Mode
        draggedControlPoint = null
        for (let i = 0; i < 4; i++) {
          const cp = maskControlPoints[i]
          if (cp) {
            if (Math.sqrt((x - cp.x) ** 2 + (y - cp.y) ** 2) < 10 / scale) {
              draggedControlPoint = i
              canvas.style.cursor = 'grabbing'
              return // Stop propagation (don't create warp vector if clicking handle)
            }
          } else {
            // Check midpoint handle
            const p1 = maskQuadrilateral[i]
            const p2 = maskQuadrilateral[(i + 1) % 4]
            const midX = (p1.x + p2.x) / 2
            const midY = (p1.y + p2.y) / 2
            if (Math.sqrt((x - midX) ** 2 + (y - midY) ** 2) < 10 / scale) {
              // Create new control point at click position (midpoint)
              maskControlPoints[i] = { x: midX, y: midY }
              draggedControlPoint = i
              canvas.style.cursor = 'grabbing'
              draw()
              return
            }
          }
        }

        if (activeWarpTool === 'add') {
          isWarping = true
          // Start a new vector
          // We store the start point. The end point will be updated in mousemove.
          // For now, just store the start point in a temp variable or push a new vector with start=end
          warpVectors.push({ start: { x, y }, end: { x, y } })
          // We need to know which vector we are currently drawing
          // It's the last one
        } else if (activeWarpTool === 'remove') {
          // Find vector near click and remove it
          const hitDist = 10 / scale
          const index = warpVectors.findIndex(v => {
            // Check distance to start or end or midpoint?
            // Let's check distance to the arrow line segment
            // Simple: check start and end points
            const dStart = Math.sqrt((v.start.x - x) ** 2 + (v.start.y - y) ** 2)
            const dEnd = Math.sqrt((v.end.x - x) ** 2 + (v.end.y - y) ** 2)
            return dStart < hitDist || dEnd < hitDist
          })

          if (index !== -1) {
            warpVectors.splice(index, 1)
            draw()
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveState()
          }
        }
        return // Stop propagation
      }

      // Print Area Interaction
      if (activeTransformMode === 'printArea' && printArea) {
        const pa = printArea
        const pTL = getPointAtUV(pa.x, pa.y)
        const pTR = getPointAtUV(pa.x + pa.w, pa.y)
        const pBR = getPointAtUV(pa.x + pa.w, pa.y + pa.h)
        const pBL = getPointAtUV(pa.x, pa.y + pa.h)
        const pCenter = { x: (pTL.x + pBR.x) / 2, y: (pTL.y + pBR.y) / 2 }

        const handles = [
          { x: pTL.x, y: pTL.y, id: 'tl' },
          { x: pTR.x, y: pTR.y, id: 'tr' },
          { x: pBR.x, y: pBR.y, id: 'br' },
          { x: pBL.x, y: pBL.y, id: 'bl' },
          { x: pCenter.x, y: pCenter.y, id: 'center' }
        ]

        const hitDist = 10 / scale
        for (const h of handles) {
          const dx = h.x - x
          const dy = h.y - y
          if (dx * dx + dy * dy < hitDist * hitDist) {
            selectedPrintAreaHandle = h.id
            return // Stop propagation to other handles
          }
        }

        // If editing print area, don't allow selecting other points
        return
      }

      // Perspective Logic (Only if active)
      if (activeTransformMode === 'perspective') {
        selectedPoint = null
        draggedControlPoint = null

        // Check corners
        maskQuadrilateral.forEach((p, index) => {
          if (Math.sqrt((x - p.x) ** 2 + (y - p.y) ** 2) < 15 / scale) {
            selectedPoint = index
            canvas.style.cursor = 'grabbing'
          }
        })
      }
    }

  })

  canvas.addEventListener('mousemove', (e) => {
    if (isPanning) {
      offset.x = e.clientX - startPan.x
      offset.y = e.clientY - startPan.y
      draw()
      return
    }

    let { x, y } = getMousePos(e)
    const enableSampleImage = sidebar.querySelector('#enable_sample_image') ? sidebar.querySelector('#enable_sample_image').checked : false

    if (mode === 'clipping') {
      // FIX: Draw BEFORE updating lastDrawPos to create a connecting line
      if (isDrawing) {
        if (drawingTool === 'brush' || drawingTool === 'erase') { // ensure tool check if needed, or just drawOnMask
          drawOnMask(x, y)
        } else if (drawingTool === 'poly' || drawingTool === 'curve') {
          draw()
        } else {
          draw()
        }
      }

      lastDrawPos = { x, y } // Update position AFTER drawing

      if (!isDrawing) {
        draw() // Just redraw cursor if not drawing
      }
    } else if (mode === 'transform') {
      // Warping Interaction
      if (activeTransformMode === 'warping' && isWarping) {
        // Update the end point of the last vector
        const currentVector = warpVectors[warpVectors.length - 1]
        if (currentVector) {
          currentVector.end = { x, y }
          draw()
          // We don't update transform in real-time for warping creation to avoid lag, 
          // or maybe we do? Let's do it for better feedback.
          // We don't update transform in real-time for warping creation to avoid lag
          // needsPerspectiveUpdate = true
          // requestAnimationFrame(updateTransform)
        }
      } else if (activeTransformMode === 'warping' && draggedControlPoint !== null) {
        // Dragging Edge Control Point
        maskControlPoints[draggedControlPoint] = { x, y }
        draw()
        // Defer update to mouseup
        // needsPerspectiveUpdate = true
        // requestAnimationFrame(updateTransform)
      }

      if (activeTransformMode === 'printArea' && isEditingPrintArea && selectedPrintAreaHandle) {
        // Update Print Area based on handle movement
        // We need to inverse map the mouse position (x,y) to UV space
        // Inverse bilinear interpolation is complex.
        // Approximation: Map x,y relative to the bounding box of the quad? No, that's bad for perspective.
        // Better: Project x,y onto the axes defined by the quad edges?
        // Let's try a simple iterative approach or just relative movement for now?
        // Actually, if we assume the quad is roughly rectangular-ish in UV space...
        // Let's use a simplified inverse mapping:
        // u = distance from left edge / width at that height?
        // This is getting complicated.
        // Let's try a simpler approach:
        // Calculate the UV of the mouse position.
        // How?
        // Inverse Bilinear Interpolation.
        // Given P(u,v) = ... find u,v for P = (x,y).
        // It's a system of quadratic equations.
        // Let's implement a solver.

        function getUVAtPoint(px, py) {
          // Iterative solver (Newton-Raphson)
          let u = 0.5, v = 0.5
          for (let i = 0; i < 5; i++) {
            const p = getPointAtUV(u, v)
            const resX = p.x - px
            const resY = p.y - py

            // Jacobian
            // dP/du = (1-v)(P1-P0) + v(P2-P3)
            // dP/dv = (1-u)(P3-P0) + u(P2-P1)
            const p0 = maskQuadrilateral[0], p1 = maskQuadrilateral[1], p2 = maskQuadrilateral[2], p3 = maskQuadrilateral[3]

            const dPduX = (1 - v) * (p1.x - p0.x) + v * (p2.x - p3.x)
            const dPduY = (1 - v) * (p1.y - p0.y) + v * (p2.y - p3.y)

            const dPdvX = (1 - u) * (p3.x - p0.x) + u * (p2.x - p1.x)
            const dPdvY = (1 - u) * (p3.y - p0.y) + u * (p2.y - p1.y)

            const det = dPduX * dPdvY - dPduY * dPdvX
            if (Math.abs(det) < 0.0001) break // Singularity

            const du = (dPdvY * resX - dPdvX * resY) / det
            const dv = (dPduX * resY - dPduY * resX) / det

            u -= du
            v -= dv
          }
          return { u, v }
        }

        const { u, v } = getUVAtPoint(x, y)
        // Clamp to 0-1
        const cu = Math.max(0, Math.min(1, u))
        const cv = Math.max(0, Math.min(1, v))

        if (selectedPrintAreaHandle === 'tl') {
          const right = printArea.x + printArea.w
          const bottom = printArea.y + printArea.h
          printArea.x = Math.min(cu, right - 0.05)
          printArea.y = Math.min(cv, bottom - 0.05)
          printArea.w = right - printArea.x
          printArea.h = bottom - printArea.y
        } else if (selectedPrintAreaHandle === 'tr') {
          const left = printArea.x
          const bottom = printArea.y + printArea.h
          printArea.w = Math.max(0.05, cu - left)
          printArea.y = Math.min(cv, bottom - 0.05)
          printArea.h = bottom - printArea.y
        } else if (selectedPrintAreaHandle === 'bl') {
          const right = printArea.x + printArea.w
          const top = printArea.y
          printArea.x = Math.min(cu, right - 0.05)
          printArea.h = Math.max(0.05, cv - top)
          printArea.w = right - printArea.x
        } else if (selectedPrintAreaHandle === 'br') {
          const left = printArea.x
          const top = printArea.y
          printArea.w = Math.max(0.05, cu - left)
          printArea.h = Math.max(0.05, cv - top)
        } else if (selectedPrintAreaHandle === 'center') {
          // Move
          const centerU = printArea.x + printArea.w / 2
          const centerV = printArea.y + printArea.h / 2
          const du = cu - centerU
          const dv = cv - centerV

          // Clamp movement
          let newX = printArea.x + du
          let newY = printArea.y + dv

          if (newX < 0) newX = 0
          if (newY < 0) newY = 0
          if (newX + printArea.w > 1) newX = 1 - printArea.w
          if (newY + printArea.h > 1) newY = 1 - printArea.h

          printArea.x = newX
          printArea.y = newY
        }

        draw()
        if (!enableSampleImage) {
          needsPerspectiveUpdate = true
          requestAnimationFrame(updateTransform)
        }
        return // Skip other interactions
      }

      // Apply constraints (Soft constraint with warning)
      if (activeTransformMode === 'perspective' && selectedPoint !== null) {
        maskQuadrilateral[selectedPoint] = { x, y }

        const isCovered = checkMaskCoverage(maskQuadrilateral, maskControlPoints)
        if (!isCovered) {
          isCollisionActive = true
          showConstraintWarning(true)
        } else {
          isCollisionActive = false
          showConstraintWarning(false)
        }

        draw()
        if (!enableSampleImage) {
          needsPerspectiveUpdate = true
          requestAnimationFrame(updateTransform)
        }
      }
    }
  })

  canvas.addEventListener('mouseup', (e) => {
    const { x, y } = getMousePos(e)
    const enableSampleImage = sidebar.querySelector('#enable_sample_image') ? sidebar.querySelector('#enable_sample_image').checked : false

    if (mode === 'clipping' && isDrawing) {
      if (drawingTool === 'rect' || drawingTool === 'circle') {
        // Finalize shape
        drawShape(shapeStartPos, { x, y })
      } else if (drawingTool === 'brush') {
        // For brush/eraser, drawing is continuous, so save state on mouseup
        saveState()
      }
      // Trigger preview update for clipping mode
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
    } else if (mode === 'transform') {
      if (activeTransformMode === 'warping' && isWarping) {
        isWarping = false
        // Finalize vector
        // If vector length is too small, remove it?
        const v = warpVectors[warpVectors.length - 1]
        if (v) {
          const dist = Math.sqrt((v.start.x - v.end.x) ** 2 + (v.start.y - v.end.y) ** 2)
          if (dist < 2) {
            warpVectors.pop()
            draw()
          } else {
            // Valid vector
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveState()
          }
        }
      } else if (activeTransformMode === 'warping' && activeWarpTool === 'remove') {
        // If we just removed a vector (handled in mousedown actually, let's check)
        // Removal is in mousedown. Let's check mousedown.
      } else if (selectedPoint !== null || selectedPrintAreaHandle !== null) {
        // Save state after a transform operation is complete
        saveState()

        // If sample image is enabled, update transform now (deferred from mousemove)
        if (enableSampleImage) {
          needsPerspectiveUpdate = true
          requestAnimationFrame(updateTransform)
        }
      } else if (draggedControlPoint !== null) {
        // Handle Warping Control Point Release
        saveState()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
      }
    }

    isPanning = false
    isDrawing = false
    shapeStartPos = null
    selectedPoint = null
    draggedControlPoint = null
    selectedPrintAreaHandle = null
    canvas.style.cursor = 'crosshair'

    // Keep warning if collision is active
    // showConstraintWarning(false)
  })

  canvas.addEventListener('mouseleave', () => {
    isPanning = false
    if (isDrawing) {
      isDrawing = false
      if (drawingTool === 'brush') {
        saveState()
      }
    }
    if (isWarping) {
      isWarping = false
      // Maybe remove the incomplete vector?
      warpVectors.pop()
      draw()
    }
    if (selectedPoint !== null || hoveredEdge !== null || draggedControlPoint !== null) {
      selectedPoint = null
      draggedControlPoint = null
      canvas.style.cursor = 'crosshair' // Changed from 'default' to 'crosshair' to match other resets
      if (mouseMoveTimeout) {
        clearTimeout(mouseMoveTimeout)
        mouseMoveTimeout = null
      }
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      // No generateConfig() here, as mouseleave might not be a final state
    }
  })

  function drawOnMask(x, y) {
    maskCtx.lineWidth = brushSize
    maskCtx.lineCap = 'round'
    maskCtx.lineJoin = 'round'

    if (drawMode === 'erase') {
      maskCtx.globalCompositeOperation = 'destination-out'
    } else {
      maskCtx.globalCompositeOperation = 'source-over'
      maskCtx.fillStyle = 'black'
      maskCtx.strokeStyle = 'black'
    }

    maskCtx.beginPath()
    if (lastDrawPos) {
      maskCtx.moveTo(lastDrawPos.x, lastDrawPos.y)
      maskCtx.lineTo(x, y)
      maskCtx.stroke()
    }
    // Also draw a dot if no movement or start
    maskCtx.beginPath()
    maskCtx.arc(x, y, brushSize / 2, 0, Math.PI * 2)
    maskCtx.fill()

    draw()
  }

  function drawShape(start, end) {
    const w = end.x - start.x
    const h = end.y - start.y

    if (drawMode === 'erase') {
      maskCtx.globalCompositeOperation = 'destination-out'
    } else {
      maskCtx.globalCompositeOperation = 'source-over'
      maskCtx.fillStyle = 'black'
    }

    maskCtx.beginPath()
    if (drawingTool === 'rect') {
      maskCtx.rect(start.x, start.y, w, h)
    } else if (drawingTool === 'circle') {
      const radius = Math.sqrt(w * w + h * h)
      maskCtx.arc(start.x, start.y, radius, 0, Math.PI * 2)
    }
    maskCtx.fill()
    draw()
    saveState()
  }

  function drawPoly(points, isCurved = false) {
    if (drawMode === 'erase') {
      maskCtx.globalCompositeOperation = 'destination-out'
    } else {
      maskCtx.globalCompositeOperation = 'source-over'
      maskCtx.fillStyle = 'black'
    }

    maskCtx.beginPath()

    if (isCurved) {
      drawSmoothPath(maskCtx, points, true)
    } else {
      maskCtx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i++) {
        maskCtx.lineTo(points[i].x, points[i].y)
      }
    }

    maskCtx.closePath()
    maskCtx.fill()

    saveState()

    // Trigger preview update
    needsPerspectiveUpdate = true
    requestAnimationFrame(updateTransform)
  }

  async function handleMagicWand(x, y) {
    // Check if we need to show the blocking loader
    const isCached = segmentationService.isCached(img)

    // Show loading state
    canvas.style.cursor = 'wait'
    const originalText = magicBtn.innerHTML

    if (!isCached) {
      loadingOverlay.classList.remove('hidden')
    } else {
      magicBtn.innerHTML = `< div class="animate-spin rounded-full h-5 w-5 border-b-2 border-primary-600" ></div > `
    }

    try {
      // Get the mask from the segmentation service
      // x, y are in canvas coordinates (scaled/offset removed)
      // If offset/scale are set to fit the image, then x,y are relative to the image top-left.
      // So they are correct image coordinates.

      const maskCanvasResult = await segmentationService.segment(img, [x, y], threshold)

      // Draw to main mask canvas
      // The service now returns a full-size canvas with the mask
      if (drawMode === 'erase') {
        maskCtx.globalCompositeOperation = 'destination-out'
      } else {
        maskCtx.globalCompositeOperation = 'source-over'
      }
      maskCtx.drawImage(maskCanvasResult, 0, 0, maskCanvas.width, maskCanvas.height)

      saveState()
      draw()

    } catch (error) {
      console.error('Magic Wand error:', error)
      alert('Failed to generate mask. Please try again.')
    } finally {
      canvas.style.cursor = 'crosshair'
      magicBtn.innerHTML = originalText
      loadingOverlay.classList.add('hidden')
    }
  }

  // Helper for smooth curves (Cardinal Spline)
  function drawSmoothPath(ctx, points, closed = false) {
    if (points.length < 2) return

    ctx.moveTo(points[0].x, points[0].y)

    // If closed, we need to wrap around points to calculate control points correctly
    // But for simplicity, we'll just draw open curve or simple closed curve

    const tension = 0.5
    const pts = closed ? [...points, points[0], points[1]] : points

    // If not closed, duplicate start/end for control points
    if (!closed) {
      // Not fully implemented for open preview, standard lineTo is safer for preview?
      // Actually, let's use a simple midpoint quadratic approximation for robustness
      // It's easier and looks "smooth enough"

      // Midpoint approach:
      // Start P0
      // Quad to Mid(P0, P1) using P0? No.
      // Move to P0.
      // Line to Mid(P0, P1).
      // For i=1 to n-2: Quad to Mid(Pi, Pi+1) using Pi.
      // Line to Pn.

      // Let's try the Catmull-Rom spline logic on canvas:
      // Actually, for preview (open), we just want it to look curved.
      // For closed (fill), we want it to close smoothly.
    }

    // Robust implementation of Cardinal Spline
    // Based on standard canvas implementations
    const p = points
    let len = p.length

    if (len < 2) return

    // If closed, push start points to end to wrap
    let drawPoints = [...p]
    if (closed) {
      drawPoints.push(p[0])
      drawPoints.push(p[1])
      drawPoints.unshift(p[len - 1])
    } else {
      drawPoints.unshift(p[0])
      drawPoints.push(p[len - 1])
    }

    for (let i = 1; i < drawPoints.length - 2; i++) {
      const p0 = drawPoints[i - 1]
      const p1 = drawPoints[i]
      const p2 = drawPoints[i + 1]
      const p3 = drawPoints[i + 2]

      const cp1x = p1.x + (p2.x - p0.x) / 6 * tension
      const cp1y = p1.y + (p2.y - p0.y) / 6 * tension

      const cp2x = p2.x - (p3.x - p1.x) / 6 * tension
      const cp2y = p2.y - (p3.y - p1.y) / 6 * tension

      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y)
    }
  }

  if (selectedPoint !== null) {
    maskQuadrilateral[selectedPoint].x = Math.max(0, Math.min(canvas.width, x))
    maskQuadrilateral[selectedPoint].y = Math.max(0, Math.min(canvas.height, y))
    draw()

    if (mouseMoveTimeout) clearTimeout(mouseMoveTimeout)
    mouseMoveTimeout = setTimeout(() => {
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      generateConfig()
    }, 300)
  } else if (draggedControlPoint !== null) {
    maskControlPoints[draggedControlPoint] = {
      x: Math.max(0, Math.min(canvas.width, x)),
      y: Math.max(0, Math.min(canvas.height, y))
    }
    draw()
    if (mouseMoveTimeout) clearTimeout(mouseMoveTimeout)
    mouseMoveTimeout = setTimeout(() => {
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      generateConfig()
    }, 50)
  } else {
    // Hover detection
    let newHoveredEdge = null

    for (let i = 0; i < maskQuadrilateral.length; i++) {
      const p1 = maskQuadrilateral[i]
      const p2 = maskQuadrilateral[(i + 1) % maskQuadrilateral.length]

      const closest = getClosestPointOnLineSegment({ x, y }, p1, p2)
      const dist = getDistance({ x, y }, closest)

      // Use a fixed threshold in screen pixels, converted to image space
      if (dist < 20 / scale) {
        newHoveredEdge = i
        break
      }
    }

    let newHoveredControlPoint = null
    maskControlPoints.forEach((cp, index) => {
      if (cp) {
        const distance = Math.sqrt((x - cp.x) ** 2 + (y - cp.y) ** 2)
        if (distance < 15 / scale) {
          newHoveredControlPoint = index
        }
      } else if (newHoveredEdge === index) {
        // Show ghost control point on edge
        // Calculate midpoint of edge
        const p1 = maskQuadrilateral[index]
        const p2 = maskQuadrilateral[(index + 1) % maskQuadrilateral.length]
        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
        const distance = Math.sqrt((x - mid.x) ** 2 + (y - mid.y) ** 2)
        if (distance < 15 / scale) {
          newHoveredControlPoint = index // Allow creating a control point
        }
      }
    })

    if (newHoveredControlPoint !== hoveredControlPoint) {
      hoveredControlPoint = newHoveredControlPoint
      canvas.style.cursor = hoveredControlPoint !== null ? 'move' : (hoveredEdge !== null ? 'grab' : 'crosshair')
      draw()
    }
  }

  canvas.addEventListener('mouseup', () => {
    if (isPanning) {
      isPanning = false
      canvas.style.cursor = 'crosshair'
      return
    }

    if (selectedPoint !== null || draggedControlPoint !== null) {
      selectedPoint = null
      draggedControlPoint = null
      canvas.style.cursor = 'crosshair'
      if (mouseMoveTimeout) {
        clearTimeout(mouseMoveTimeout)
        mouseMoveTimeout = null
      }
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      generateConfig()
    }
  })

  canvas.addEventListener('mouseleave', () => {
    isPanning = false
    if (isDrawing) {
      isDrawing = false
      if (drawingTool === 'brush' || drawingTool === 'eraser') {
        saveState('clipping')
      }
    }
    if (selectedPoint !== null || hoveredEdge !== null || draggedControlPoint !== null) {
      selectedPoint = null
      draggedControlPoint = null
      canvas.style.cursor = 'crosshair'
      if (mouseMoveTimeout) {
        clearTimeout(mouseMoveTimeout)
        mouseMoveTimeout = null
      }
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      // generateConfig() // Removed as per instruction, mouseleave might not be a final state
    }
  })

  // Zoom with wheel
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    const zoomIntensity = 0.1
    const direction = e.deltaY > 0 ? -1 : 1
    const factor = 1 + (zoomIntensity * direction)

    const rect = canvas.getBoundingClientRect()
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top

    // Zoom towards mouse pointer
    const newScale = Math.min(Math.max(scale * factor, 0.1), 5)

    offset.x = mouseX - (mouseX - offset.x) * (newScale / scale)
    offset.y = mouseY - (mouseY - offset.y) * (newScale / scale)

    scale = newScale
    updateZoomDisplay()
    draw()
  }, { passive: false })

  // Displacement Slider Event
  const dispSlider = sidebar.querySelector('#displacement-strength')
  if (dispSlider) {
    // Input: Update display only
    dispSlider.addEventListener('input', (e) => {
      const val = e.target.value
      const valDisplay = sidebar.querySelector('#displacement-val')
      if (valDisplay) valDisplay.textContent = val
    })

    // Change: Update transform (on release)
    dispSlider.addEventListener('change', (e) => {
      needsPerspectiveUpdate = true
      requestAnimationFrame(updateTransform)
      generateConfig()
      saveState()
    })
  }

  // Generate JSON configuration
  function generateConfig() {
    if (maskQuadrilateral.length !== 4) return

    const normalizedMaskQuadrilateral = maskQuadrilateral.map(point => ({
      x: point.x / img.naturalWidth,
      y: point.y / img.naturalHeight
    }))

    const normalizedControlPoints = maskControlPoints.map(cp =>
      cp ? { x: cp.x / img.naturalWidth, y: cp.y / img.naturalHeight } : null
    )

    const normalizedWarpVectors = warpVectors.map(v => ({
      start: { x: v.start.x / img.naturalWidth, y: v.start.y / img.naturalHeight },
      end: { x: v.end.x / img.naturalWidth, y: v.end.y / img.naturalHeight }
    }))

    const placementMode = sidebar.querySelector('input[name="image_placement_mode"]:checked').value
    const verticalAlign = sidebar.querySelector('input[name="vertical_alignment"]:checked').value
    const horizontalAlign = sidebar.querySelector('input[name="horizontal_alignment"]:checked').value
    const enableSampleImage = sidebar.querySelector('#enable_sample_image').checked
    const sampleImageFile = sidebar.querySelector('#sample_image').files[0]

    let transformConfig

    const hasBend = maskControlPoints.some(cp => cp !== null)
    const currentTransformType = hasBend ? 'bend' : 'perspective'

    if (currentTransformType === 'bend') {
      transformConfig = {
        type: 'bend',
        bendConfig: {
          points: normalizedMaskQuadrilateral,
          controlPoints: normalizedControlPoints,
        },
        placement: placementMode,
        verticalAlign: verticalAlign,
        horizontalAlign: horizontalAlign,
        printArea: printArea,
        warpVectors: normalizedWarpVectors,
        displacementScale: parseInt(sidebar.querySelector('#displacement-strength').value, 10) || 0
      }
    } else {
      const targetPoints = [
        normalizedMaskQuadrilateral[0].x, normalizedMaskQuadrilateral[0].y,
        normalizedMaskQuadrilateral[1].x, normalizedMaskQuadrilateral[1].y,
        normalizedMaskQuadrilateral[2].x, normalizedMaskQuadrilateral[2].y,
        normalizedMaskQuadrilateral[3].x, normalizedMaskQuadrilateral[3].y
      ]
      const displacementScale = parseInt(sidebar.querySelector('#displacement-strength').value, 10) || 0

      transformConfig = {
        type: 'perspective',
        targetPoints: targetPoints,
        placement: placementMode,
        verticalAlign: verticalAlign,
        horizontalAlign: horizontalAlign,
        printArea: printArea,
        warpVectors: normalizedWarpVectors,
        displacementScale
      }
    }

    const config = {
      mask: {
        type: 'polygon',
        points: normalizedMaskQuadrilateral,
        controlPoints: normalizedControlPoints,
      },
      transform: transformConfig,
      sampleImage: enableSampleImage ? {
        enabled: true,
        fileName: sampleImageFile ? sampleImageFile.name : null
      } : {
        enabled: false
      }
    }

    const configJsonString = JSON.stringify(config, null, 2)

    if (onConfigChange) {
      onConfigChange(configJsonString)
    }

    return configJsonString
  }

  function isMaskEmpty() {
    const pixelData = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data
    // Check alpha channel (every 4th byte)
    for (let i = 3; i < pixelData.length; i += 4) {
      if (pixelData[i] > 0) {
        return false // Found a non-transparent pixel
      }
    }
    return true
  }

  // Button event handlers


  // Helper: Get Mask Bounding Box (Cached if possible, but fast enough to recalc)

  function getMaskBoundingBox() {
    if (cachedMaskBB) return cachedMaskBB

    const w = maskCanvas.width
    const h = maskCanvas.height
    const data = maskCtx.getImageData(0, 0, w, h).data

    let minX = w, minY = h, maxX = 0, maxY = 0
    let found = false

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4
        if (data[idx + 3] > 0) { // Alpha > 0
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
          found = true
        }
      }
    }

    if (!found) return null

    cachedMaskBB = { minX, maxX, minY, maxY }
    return cachedMaskBB
  }

  // Reusing a single path object to avoid GC churn if possible, 
  // but Path2D constructor is cheap enough for mousemove.
  /*
  function checkMaskCoverage(quad, cps) {
    if (boundaryPoints.length === 0) return true
   
    const path = new Path2D()
    path.moveTo(quad[0].x, quad[0].y)
   
    for (let i = 0; i < 4; i++) {
      const p2 = quad[(i + 1) % 4]
      const cp = cps[i]
      if (cp) {
        path.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y)
      } else {
        path.lineTo(p2.x, p2.y)
      }
    }
    path.closePath()
   
    // Check if all boundary points are inside
    // We need a context to call isPointInPath
    // We can use maskCtx
    for (const p of boundaryPoints) {
      if (!maskCtx.isPointInPath(path, p.x, p.y)) {
        return false
      }
    }
    return true
  }
  */

  // Load sample image function
  function loadSampleImage(file) {
    if (!file) return

    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      sampleImage = img
      sampleImageUrl = url
      blendedImage = null
      needsPerspectiveUpdate = true
      draw()
      requestAnimationFrame(updateTransform)
      generateConfig()
    }
    img.src = url
  }

  // Event listeners for placement options
  const fitModeRadios = sidebar.querySelectorAll('input[name="fit_mode"]')
  fitModeRadios.forEach(radio => {
    radio.addEventListener('change', () => {
      needsPerspectiveUpdate = true
      draw()
      requestAnimationFrame(updateTransform)
      generateConfig()
    })
  })

  // const positionSelector = sidebar.querySelector('#position_selector') // Removed
  // positionSelector.addEventListener('change', () => {
  //   needsPerspectiveUpdate = true
  //   draw()
  //   requestAnimationFrame(updateTransform)
  //   generateConfig()
  // })

  const enableSampleCheckbox = sidebar.querySelector('#enable_sample_image')
  const sampleUploadInput = sidebar.querySelector('#sample_image')

  enableSampleCheckbox.addEventListener('change', (e) => {
    sidebar.querySelector('#sample-controls').style.display = e.target.checked ? 'block' : 'none'
    needsPerspectiveUpdate = true
    draw()
    requestAnimationFrame(updateTransform)
    generateConfig()
  })

  sampleUploadInput.addEventListener('change', (e) => {
    const file = e.target.files[0]
    if (file) {
      loadSampleImage(file)
    }
  })

  // Resize Observer
  const resizeObserver = new ResizeObserver(() => {
    if (mainArea.clientWidth && mainArea.clientHeight) {
      canvas.width = mainArea.clientWidth
      canvas.height = mainArea.clientHeight
      // Recalculate offset and scale to keep image centered/visible
      if (imageLoaded) {
        const fitScale = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight) * 0.9
        scale = fitScale
        offset.x = (canvas.width - img.naturalWidth * scale) / 2
        offset.y = (canvas.height - img.naturalHeight * scale) / 2
      }
      draw()
      updateZoomDisplay()
    }
  })
  resizeObserver.observe(mainArea)

  return editorContainer
}