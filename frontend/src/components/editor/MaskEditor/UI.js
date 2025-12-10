
import { createTab, createOpBtn, createToolBtn, createSectionHeader, createWarpToolBtn, createPlacementRadio, createVAlignRadio, createHAlignRadio } from './Shared.js'

export function createEditorUI(callbacks) {
  const { onSave, onCancel, onUndo, onRedo, onZoomIn, onZoomOut } = callbacks

  const container = document.createElement('div')
  container.className = 'flex h-full bg-white'

  // --- Sidebar ---
  const sidebar = document.createElement('div')
  sidebar.className = 'w-80 flex-shrink-0 border-r border-gray-200 bg-white overflow-y-auto flex flex-col'

  // 0. Layers Management
  const layersSection = document.createElement('div')
  layersSection.className = 'p-4 border-b border-gray-200 space-y-3'

  const layersHeader = document.createElement('div')
  layersHeader.className = 'flex justify-between items-center'
  layersHeader.innerHTML = `<h3 class="text-sm font-semibold text-gray-900">Layers</h3>`

  // Layer Buttons
  const layerActions = document.createElement('div')
  layerActions.className = 'flex space-x-2'

  const addLayerBtn = document.createElement('button')
  addLayerBtn.className = 'p-1.5 text-primary-600 hover:bg-primary-50 rounded transition-colors'
  addLayerBtn.title = 'Add Layer'
  addLayerBtn.innerHTML = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>`

  const removeLayerBtn = document.createElement('button')
  removeLayerBtn.className = 'p-1.5 text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
  removeLayerBtn.title = 'Remove Layer'
  removeLayerBtn.innerHTML = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>`

  layerActions.appendChild(addLayerBtn)
  layerActions.appendChild(removeLayerBtn)
  layersHeader.appendChild(layerActions)
  layersSection.appendChild(layersHeader)

  // Layers List (Select)
  // Using a custom list or just a select for simplicity?
  // Let's use a nice styled select or list. Since we only have "Layer 1", "Layer 2", a list of toggle buttons is good.
  const layerList = document.createElement('div')
  layerList.className = 'space-y-1 max-h-32 overflow-y-auto'
  layersSection.appendChild(layerList)

  sidebar.appendChild(layersSection)

  // 1. Tabs
  const tabsContainer = document.createElement('div')
  tabsContainer.className = 'flex border-b border-gray-200'

  const clippingTab = createTab('clipping', 'Clipping Mask', true)
  const transformTab = createTab('transform', 'Transformation')

  tabsContainer.appendChild(clippingTab)
  tabsContainer.appendChild(transformTab)
  sidebar.appendChild(tabsContainer)

  // Content Container
  const contentContainer = document.createElement('div')
  contentContainer.className = 'flex-1 p-6 space-y-6 overflow-y-auto'
  sidebar.appendChild(contentContainer)

  // --- Clipping Controls ---
  const clippingControls = document.createElement('div')
  clippingControls.id = 'clipping-controls'
  clippingControls.className = 'space-y-6'

  // Operation Mode
  const opSection = document.createElement('div')
  opSection.className = 'mb-4'
  opSection.innerHTML = `<h4 class="text-sm font-semibold text-gray-900 mb-2">Operation</h4>`
  const opGrid = document.createElement('div')
  opGrid.className = 'flex space-x-2'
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

  const magicBtn = createToolBtn('magic', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>', 'Magic', true)
  const fillBtn = createToolBtn('fill', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>', 'Fill')
  // Use a bucket icon for fill
  fillBtn.innerHTML = `<div class="flex flex-col items-center"><svg class="w-5 h-5 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" /></svg><span class="text-xs">Fill</span></div>`

  const polyBtn = createToolBtn('poly', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>', 'Polygon')
  const brushBtn = createToolBtn('brush', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>', 'Brush')
  const rectBtn = createToolBtn('rect', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2z" /></svg>', 'Rect')
  const circleBtn = createToolBtn('circle', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>', 'Circle')

  toolsGrid.appendChild(magicBtn)
  toolsGrid.appendChild(fillBtn)
  toolsGrid.appendChild(polyBtn)
  toolsGrid.appendChild(brushBtn)
  toolsGrid.appendChild(rectBtn)
  toolsGrid.appendChild(circleBtn)
  toolsSection.appendChild(toolsGrid)
  clippingControls.appendChild(toolsSection)

  // Brush Size
  const sizeSection = document.createElement('div')
  sizeSection.id = 'brush-size-section'
  sizeSection.className = 'hidden'
  sizeSection.innerHTML = `
    <div class="flex justify-between mb-2">
      <label class="text-sm font-medium text-gray-700">Size</label>
      <span class="text-sm text-gray-500" id="brush-size-val">20px</span>
    </div>
    <input type="range" id="brush-size" min="1" max="100" value="20" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-primary-600">
  `
  clippingControls.appendChild(sizeSection)

  // Threshold
  const thresholdSection = document.createElement('div')
  thresholdSection.id = 'threshold-section'
  thresholdSection.innerHTML = `
    <div class="flex justify-between mb-2">
      <label class="text-sm font-medium text-gray-700">Threshold</label>
      <span class="text-sm text-gray-500" id="threshold-val">50</span>
    </div>
    <input type="range" id="threshold" min="0" max="100" value="50" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-primary-600">
  `
  clippingControls.appendChild(thresholdSection)

  // Edge Softness
  const softnessSection = document.createElement('div')
  softnessSection.id = 'softness-section'
  softnessSection.className = 'hidden'
  softnessSection.innerHTML = `
    <div class="flex justify-between mb-2">
      <label class="text-sm font-medium text-gray-700">Edge Softness</label>
      <span class="text-sm text-gray-500" id="softness-val">2px</span>
    </div>
    <input type="range" id="edge-softness" min="0" max="10" value="2" step="0.5" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-primary-600">
  `
  clippingControls.appendChild(softnessSection)

  // Clear Action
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

  // Perspective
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

  // Warping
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
  warpToolGrid.className = 'flex space-x-2 hidden' // Hidden as requested
  const warpAddBtn = createWarpToolBtn('add', 'Add warp vector', false)
  const warpRemoveBtn = createWarpToolBtn('remove', 'Remove Warp')
  warpToolGrid.appendChild(warpAddBtn)
  warpToolGrid.appendChild(warpRemoveBtn)
  warpingTools.appendChild(warpToolGrid)

  // Fold Eraser Tools
  const foldToolsGrid = document.createElement('div')
  foldToolsGrid.className = 'flex space-x-2'
  const foldEraserBtn = createWarpToolBtn('eraser', 'Fold Eraser')
  const resetFoldBtn = createWarpToolBtn('reset_fold', 'Reset Fold')
  foldToolsGrid.appendChild(foldEraserBtn)
  foldToolsGrid.appendChild(resetFoldBtn)
  warpingTools.appendChild(foldToolsGrid)

  // Eraser Size
  const eraserSizeSection = document.createElement('div')
  eraserSizeSection.id = 'fold-eraser-size-section'
  eraserSizeSection.className = 'hidden mt-2'
  eraserSizeSection.innerHTML = `
    <div class="flex justify-between mb-1">
      <label class="text-xs font-medium text-gray-700">Folding Eraser Size</label>
      <span class="text-xs text-gray-500" id="fold-eraser-size-val">20px</span>
    </div>
    <input type="range" id="fold-eraser-size" min="1" max="100" value="20" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-primary-600">
  `
  warpingTools.appendChild(eraserSizeSection)

  const displacementSection = document.createElement('div')
  displacementSection.className = 'mt-3 pt-3 border-t border-gray-100'
  displacementSection.innerHTML = `
    <div class="flex justify-between mb-1">
      <label class="text-xs font-medium text-gray-700">Fold Strength</label>
      <span class="text-xs text-gray-500" id="displacement-val">0</span>
    </div>
    <input type="range" id="displacement-strength" min="0" max="100" value="0" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-primary-600">
  `
  warpingTools.appendChild(displacementSection)

  const resetEdgesBtn = document.createElement('button')
  resetEdgesBtn.id = 'reset-edges-bending'
  resetEdgesBtn.className = 'w-full py-1.5 text-xs text-gray-600 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200 mt-2'
  resetEdgesBtn.textContent = 'Reset Edges Bending'
  warpingTools.appendChild(resetEdgesBtn)

  warpingSection.appendChild(warpingTools)
  transformControls.appendChild(warpingSection)

  // Product Color
  const colorSection = document.createElement('div')
  colorSection.className = 'pb-4 border-b border-gray-200'
  colorSection.appendChild(createSectionHeader('Product Color'))

  const colorControlDiv = document.createElement('div')
  colorControlDiv.className = 'flex items-center space-x-3'

  const colorInput = document.createElement('input')
  colorInput.type = 'color'
  colorInput.id = 'product-color'
  colorInput.className = 'h-8 w-14 p-0 border-0 rounded cursor-pointer'
  colorInput.value = '#c36dbe' // Default, though we'll handle null logic in index.js

  const resetColorBtn = document.createElement('button')
  resetColorBtn.id = 'reset-color'
  resetColorBtn.className = 'text-xs text-gray-600 hover:text-gray-900 underline'
  resetColorBtn.textContent = 'Reset to Original'

  colorControlDiv.appendChild(colorInput)
  colorControlDiv.appendChild(resetColorBtn)
  colorSection.appendChild(colorControlDiv)
  transformControls.appendChild(colorSection)

  // Placement Mode
  const placementSection = document.createElement('div')
  placementSection.className = 'pb-4 border-b border-gray-200'
  placementSection.appendChild(createSectionHeader('Image placement mode'))
  const placementModeDiv = document.createElement('div')
  placementModeDiv.className = 'flex space-x-4 items-center'
  const autoRadio = createPlacementRadio('auto', 'Auto', true)
  const coverRadio = createPlacementRadio('cover', 'Cover')
  const fitRadio = createPlacementRadio('fit', 'Fit')

  // Info tooltip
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

  // Vertical Alignment
  const vAlignSection = document.createElement('div')
  vAlignSection.className = 'pb-4 border-b border-gray-200'
  vAlignSection.appendChild(createSectionHeader('Vertical alignment'))
  const vAlignModeDiv = document.createElement('div')
  vAlignModeDiv.className = 'flex flex-wrap gap-3'
  const vAlignOptions = ['top', 'center', 'bottom']
  vAlignOptions.forEach(opt => {
    vAlignModeDiv.appendChild(createVAlignRadio(opt, opt, opt === 'center'))
  })
  vAlignSection.appendChild(vAlignModeDiv)
  transformControls.appendChild(vAlignSection)

  // Horizontal Alignment
  const hAlignSection = document.createElement('div')
  hAlignSection.className = 'pb-4 border-b border-gray-200'
  hAlignSection.appendChild(createSectionHeader('Horizontal alignment'))
  const hAlignModeDiv = document.createElement('div')
  hAlignModeDiv.className = 'flex flex-wrap gap-3'
  const hAlignOptions = ['left', 'center', 'right']
  hAlignOptions.forEach(opt => {
    hAlignModeDiv.appendChild(createHAlignRadio(opt, opt, opt === 'center'))
  })
  hAlignSection.appendChild(hAlignModeDiv)
  transformControls.appendChild(hAlignSection)

  // Print Area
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

  // Sample Image
  const sampleSection = document.createElement('div')
  sampleSection.className = 'pt-2'
  sampleSection.appendChild(createSectionHeader('Sample image (display only)'))
  const sampleToggleLabel = document.createElement('label')
  sampleToggleLabel.className = 'flex items-center cursor-pointer mb-3'
  sampleToggleLabel.innerHTML = `
    <input type="checkbox" id="enable_sample_image" class="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded accent-primary-600" />
    <span class="ml-2 text-sm text-gray-700">Preview with sample image</span>
  `
  sampleSection.appendChild(sampleToggleLabel)

  const sampleControls = document.createElement('div')
  sampleControls.id = 'sample-controls'
  sampleControls.className = 'hidden space-y-3 pl-6 border-l-2 border-gray-100'
  sampleControls.innerHTML = `
    <div>
      <input type="file" id="sample_image" accept="image/*"
        class="block w-full text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3
        file:rounded-full file:border-0 file:text-xs file:font-semibold
        file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100" />
    </div>
    <div>
      <div class="text-xs text-gray-500 italic">
        Preview uses "Image placement mode" setting above.
      </div>
    </div>
  `
  sampleSection.appendChild(sampleControls)
  transformControls.appendChild(sampleSection)

  const enableSampleCheckbox = sampleSection.querySelector('#enable_sample_image')
  const sampleUploadInput = sampleControls.querySelector('#sample_image')

  contentContainer.appendChild(transformControls)

  // --- Footer ---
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
  zoomControls.querySelector('#zoom-out').onclick = onZoomOut
  zoomControls.querySelector('#zoom-in').onclick = onZoomIn

  // Undo/Redo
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
  historyControls.querySelector('#undo-btn').onclick = onUndo
  historyControls.querySelector('#redo-btn').onclick = onRedo

  // Save/Cancel
  if (onSave || onCancel) {
    const btnGroup = document.createElement('div')
    btnGroup.className = 'flex flex-col space-y-2'
    if (onSave) {
      const saveBtn = document.createElement('button')
      saveBtn.className = 'btn-primary w-full justify-center'
      saveBtn.textContent = 'Save Configuration'
      saveBtn.onclick = onSave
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
  container.appendChild(sidebar)

  // --- Main Area (Canvas) ---
  const mainArea = document.createElement('div')
  mainArea.className = 'flex-1 relative bg-gray-100 overflow-hidden flex items-center justify-center'
  const canvas = document.createElement('canvas')
  canvas.className = 'shadow-lg bg-white'
  mainArea.appendChild(canvas)
  container.appendChild(mainArea)

  // Loading Overlay
  const loadingOverlay = document.createElement('div')
  loadingOverlay.className = 'absolute inset-0 bg-white/80 backdrop-blur-sm z-50 flex flex-col items-center justify-center hidden'
  loadingOverlay.innerHTML = `
    <div class="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent mb-4"></div>
    <div class="text-lg font-semibold text-gray-900" id="loading-text">Processing...</div>
    <div class="text-sm text-gray-500" id="loading-subtext">Please wait</div>
  `
  container.appendChild(loadingOverlay)

  // Constraint Warning Toast
  const toast = document.createElement('div')
  toast.className = 'absolute top-4 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-4 py-2 rounded-lg shadow-lg text-sm font-medium transition-opacity duration-300 opacity-0 pointer-events-none z-50'
  toast.textContent = 'Transformation area cannot be smaller than the clipping mask.'
  container.appendChild(toast)

  return {
    container,
    sidebar,
    mainArea,
    canvas,
    loadingOverlay,
    canvas,
    loadingOverlay,
    toast,
    showToast: (message, type = 'info', duration = 3000, options = {}) => {
      toast.textContent = message
      const baseClass = `px-4 py-2 rounded-lg shadow-lg text-sm font-medium transition-opacity duration-300 z-50 pointer-events-none`
      const typeClass = type === 'error' ? 'bg-red-600 text-white' : 'bg-gray-800 text-white'

      if (options.x !== undefined && options.y !== undefined) {
        toast.className = `fixed ${baseClass} ${typeClass}`
        toast.style.left = `${options.x}px`
        toast.style.top = `${options.y - 20}px` // 20px offset
        toast.style.transform = 'translate(-50%, -100%)'
      } else {
        toast.className = `absolute top-4 left-1/2 transform -translate-x-1/2 ${baseClass} ${typeClass}`
        toast.style.left = ''
        toast.style.top = ''
      }

      toast.classList.remove('opacity-0')
      setTimeout(() => toast.classList.add('opacity-0'), duration)
    },
    elements: {
      clippingTab,
      transformTab,
      clippingControls,
      transformControls,
      magicBtn,
      clearBtn,
      perspectiveBtn,
      perspectiveTools,
      resetTransformBtn,
      warpingBtn,
      warpingTools,
      resetEdgesBtn,
      printAreaBtn,
      printAreaTools,
      resetPrintAreaBtn,
      sampleToggle: enableSampleCheckbox,
      sampleControls,
      sampleInput: sampleUploadInput,
      undoBtn: historyControls.querySelector('#undo-btn'),
      redoBtn: historyControls.querySelector('#redo-btn'),
      zoomLevel: zoomControls.querySelector('#zoom-level'),
      displacementVal: warpingTools.querySelector('#displacement-val'),
      foldEraserBtn,
      resetFoldBtn,
      eraserSizeSection,
      eraserSizeInput: eraserSizeSection.querySelector('#fold-eraser-size'),
      eraserSizeVal: eraserSizeSection.querySelector('#fold-eraser-size-val'),
      softnessInput: softnessSection.querySelector('#edge-softness'),
      softnessVal: softnessSection.querySelector('#softness-val'),
      productColorInput: colorInput,
      resetColorBtn,
      addLayerBtn,
      removeLayerBtn,
      layerList
    }
  }
}
