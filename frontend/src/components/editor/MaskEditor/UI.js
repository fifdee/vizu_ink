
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

  // Brush tool with paintbrush icon - default tool
  const brushBtn = createToolBtn('brush', '<svg class="w-5 h-5" viewBox="0 0 70 70" fill="currentColor"><path d="M53.162,31.943c-0.391-0.391-1.023-0.391-1.414,0s-0.391,1.023,0,1.414l2.122,2.122c0.195,0.195,0.451,0.293,0.707,0.293s0.512-0.098,0.707-0.293c0.391-0.391,0.391-1.023,0-1.414L53.162,31.943z"/><path d="M44.678,23.458c-0.391-0.391-1.023-0.391-1.414,0s-0.391,1.023,0,1.414l4.242,4.242c0.195,0.195,0.451,0.293,0.707,0.293s0.512-0.098,0.707-0.293c0.391-0.391,0.391-1.023,0-1.414L44.678,23.458z"/><path d="M66.598,22.751c-0.781-0.781-2.047-0.781-2.828,0l-3.486,3.486L44.02,9.975l3.486-3.487c0.781-0.781,0.781-2.047,0-2.828s-2.047-0.781-2.828,0l-3.528,3.528c-1.496-1.194-3.339-1.847-5.285-1.847c-2.288,0-4.44,0.894-6.062,2.515c-1.611,1.608-2.505,3.748-2.516,6.021c-0.012,2.287,0.871,4.435,2.484,6.048l0.589,0.589c-4.339,1.313-8.606,4.052-11.65,7.576c-3.338,3.864-4.676,8.805-6.093,14.036c-1.752,6.472-3.564,13.164-9.266,19.29c-0.445,0.479-0.629,1.144-0.491,1.782c0.137,0.639,0.577,1.17,1.18,1.424c3.793,1.597,8.087,2.306,12.497,2.305c12.375,0,25.655-5.585,31.29-12.819c2.511-3.224,4.328-7.482,5.068-11.635c1.187,0.609,2.507,0.938,3.881,0.938c2.287,0,4.44-0.893,6.063-2.514c3.255-3.254,3.339-8.481,0.26-11.819l3.498-3.498C67.379,24.798,67.379,23.533,66.598,22.751z M44.672,51.65C38.534,59.53,20.651,65.297,8.239,61.85c4.862-6.205,6.646-12.791,8.24-18.678c1.351-4.986,2.517-9.292,5.259-12.466c3.086-3.574,7.636-6.167,11.956-6.857l15.557,15.557C49.039,43.545,47.247,48.342,44.672,51.65z M60.012,38.067c-0.896,0.895-2.066,1.343-3.234,1.343c-1.152,0-2.302-0.438-3.178-1.313l-21-21c-1.763-1.763-1.749-4.635,0.031-6.413c0.895-0.895,2.065-1.343,3.233-1.343c1.153,0,2.303,0.438,3.179,1.313l21,20.999C61.805,33.417,61.791,36.289,60.012,38.067z"/><path d="M28.73,57.016c0.16,0.385,0.532,0.617,0.924,0.617c0.128,0,0.258-0.024,0.383-0.076c5.465-2.267,10.056-5.483,12.281-8.604c2.341-3.283,3.346-7.339,2.756-11.127c-0.085-0.545-0.584-0.916-1.143-0.834c-0.545,0.085-0.919,0.597-0.834,1.143c0.511,3.276-0.367,6.795-2.408,9.658c-1.987,2.787-6.362,5.821-11.418,7.918C28.761,55.921,28.519,56.506,28.73,57.016z"/><path d="M25.537,57.039c-0.697,0.209-1.413,0.398-2.125,0.563c-0.538,0.125-0.874,0.661-0.75,1.199c0.107,0.463,0.519,0.775,0.974,0.775c0.074,0,0.15-0.008,0.226-0.025c0.754-0.175,1.511-0.375,2.25-0.596c0.528-0.158,0.829-0.716,0.671-1.245C26.624,57.182,26.066,56.882,25.537,57.039z"/></svg>', 'Brush', true)
  // Fill tool with classic paint bucket icon
  const fillBtn = createToolBtn('fill', '<svg class="w-5 h-5" viewBox="0 0 32 32" fill="currentColor"><path d="m22.8134874 9.36880578c4.4910294 4.49102932 6.6764277 9.84225252 4.7238062 11.79487402-.1787611.1787611-.3860068.3228404-.6184694.4336437l-14.5761222 9.8281526-11.30760366-11.3076036 9.72126696-14.82064481c.1052268-.19413453.2349175-.36967331.3898602-.52461599 1.9526215-1.95262145 7.1762326.10516473 11.6672619 4.59619408zm5.1872476 12.83119422 2.6132495 3.9198743c.9621719 1.4432578.5721747 3.3932439-.8710831 4.3554158-.5159208.3439472-1.1221068.5274855-1.7421664.5274855-1.73458 0-3.140735-1.4061549-3.140735-3.140735 0-.6200596.1835384-1.2262456.5274855-1.7421663zm0 3.6057756-.9491489 1.4234991c-.099939.1499085-.1625907.3207994-.1836538.4984668l-.0079323.1342991c0 .6300106.5107245 1.140735 1.140735 1.140735.2252096 0 .4453803-.0666623.632766-.1915861.5242005-.349467.6658499-1.0577144.316383-1.5819148zm-17.2311689-16.87817569-7.16348832 10.93236179 8.97601352 8.9760135 10.8625671-7.3115451c-2.3250236-.7279494-5.1522872-2.5346049-7.7022388-5.0845565-2.50805-2.50805-4.2572322-5.2445739-4.9728535-7.51227369zm1.790873-2.74077464c-.2550497.2550497-.2683428 1.21983152.3283312 2.73446538.7494529 1.90245745 2.2660792 4.10258565 4.2678629 6.10436935 3.8126715 3.8126716 8.1356078 5.5546453 8.9664468 4.7238062.8308391-.8308391-.9111346-5.1537753-4.7238062-8.9664469-2.0017836-2.00178364-4.2019119-3.51840989-6.1043693-4.26786283-1.5146339-.59667394-2.4794157-.58338091-2.7344654-.3283312z" fill-rule="nonzero"/></svg>', 'Fill')

  // Polygon tool with irregular pentagon icon
  const polyBtn = createToolBtn('poly', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 2l8 6-3 10H7L4 8l8-6z" /></svg>', 'Polygon')
  const rectBtn = createToolBtn('rect', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2z" /></svg>', 'Rect')
  const circleBtn = createToolBtn('circle', '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>', 'Circle')

  toolsGrid.appendChild(brushBtn)
  toolsGrid.appendChild(fillBtn)
  toolsGrid.appendChild(polyBtn)
  toolsGrid.appendChild(rectBtn)
  toolsGrid.appendChild(circleBtn)
  toolsSection.appendChild(toolsGrid)
  clippingControls.appendChild(toolsSection)

  // Brush Size
  const sizeSection = document.createElement('div')
  sizeSection.id = 'brush-size-section'
  sizeSection.className = ''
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
  thresholdSection.className = 'hidden'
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

  // Actions
  const clipActions = document.createElement('div')
  clipActions.className = 'pt-4 border-t border-gray-100 space-y-2'

  const restoreDefaultBtn = document.createElement('button')
  restoreDefaultBtn.id = 'restore-default-mask'
  restoreDefaultBtn.className = 'btn-secondary w-full justify-center text-primary-600 hover:bg-primary-50 hover:border-primary-200 hidden'
  restoreDefaultBtn.textContent = 'Restore to Default'
  clipActions.appendChild(restoreDefaultBtn)

  const clearBtn = document.createElement('button')
  clearBtn.className = 'btn-secondary w-full justify-center text-red-600 hover:bg-red-50 hover:border-red-200'
  clearBtn.textContent = 'Clear Mask'
  clipActions.appendChild(clearBtn)
  clippingControls.appendChild(clipActions)

  // --- Split Layers Section ---
  const splitLayersSection = document.createElement('div')
  splitLayersSection.id = 'split-layers-section'
  splitLayersSection.className = 'pt-4 border-t border-gray-100 space-y-3'

  const splitHeader = document.createElement('h4')
  splitHeader.className = 'text-sm font-semibold text-gray-900 mb-2'
  splitHeader.textContent = 'Split Layers'
  splitLayersSection.appendChild(splitHeader)

  // Selection Tool Button
  const splitSelectionBtn = document.createElement('button')
  splitSelectionBtn.id = 'split-selection-tool'
  splitSelectionBtn.className = 'w-full py-2 px-3 text-sm font-medium rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 transition-colors flex items-center justify-center gap-2'
  splitSelectionBtn.innerHTML = `
    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 2l8 6-3 10H7L4 8l8-6z" />
    </svg>
    <span>Select Region</span>
  `
  splitLayersSection.appendChild(splitSelectionBtn)

  // Instructions text (shown when selection mode is active)
  const splitInstructions = document.createElement('div')
  splitInstructions.id = 'split-instructions'
  splitInstructions.className = 'text-xs text-gray-500 italic hidden'
  splitInstructions.textContent = 'Click to add points. Close polygon by clicking near the first point.'
  splitLayersSection.appendChild(splitInstructions)

  // Action Buttons Container (hidden until selection is complete)
  const splitActionsContainer = document.createElement('div')
  splitActionsContainer.id = 'split-actions'
  splitActionsContainer.className = 'space-y-2 hidden'

  const splitToLayerBtn = document.createElement('button')
  splitToLayerBtn.id = 'split-to-layer-btn'
  splitToLayerBtn.className = 'w-full py-2 px-3 text-sm font-medium rounded-lg bg-primary-50 border border-primary-200 hover:bg-primary-100 text-primary-700 transition-colors flex items-center justify-center gap-2'
  splitToLayerBtn.innerHTML = `
    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
    </svg>
    <span>Split to New Layer</span>
  `
  splitActionsContainer.appendChild(splitToLayerBtn)

  const cancelSplitBtn = document.createElement('button')
  cancelSplitBtn.id = 'split-cancel-btn'
  cancelSplitBtn.className = 'w-full py-1.5 px-3 text-xs text-gray-600 hover:text-gray-900 underline'
  cancelSplitBtn.textContent = 'Cancel Selection'
  splitActionsContainer.appendChild(cancelSplitBtn)

  splitLayersSection.appendChild(splitActionsContainer)
  clippingControls.appendChild(splitLayersSection)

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

  // Button container for fit tools
  const fitButtonsRow = document.createElement('div')
  fitButtonsRow.className = 'flex gap-2'

  const resetTransformBtn = document.createElement('button')
  resetTransformBtn.className = 'flex-1 py-1.5 text-xs text-gray-600 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200'
  resetTransformBtn.textContent = 'Fit to Mask'
  resetTransformBtn.title = 'Auto-detect perspective quadrangle'
  fitButtonsRow.appendChild(resetTransformBtn)

  const aabbTransformBtn = document.createElement('button')
  aabbTransformBtn.id = 'aabb-transform-btn'
  aabbTransformBtn.className = 'flex-1 py-1.5 text-xs text-gray-600 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200'
  aabbTransformBtn.textContent = 'Rectangular Box'
  aabbTransformBtn.title = 'Simple non-rotated bounding box'
  fitButtonsRow.appendChild(aabbTransformBtn)

  perspectiveTools.appendChild(fitButtonsRow)

  // Split button for perspective
  const splitPerspectiveBtn = document.createElement('button')
  splitPerspectiveBtn.id = 'split-perspective-btn'
  splitPerspectiveBtn.className = 'w-full py-1.5 text-xs text-gray-700 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200 mt-2'
  splitPerspectiveBtn.innerHTML = '<span class="text-base">✂</span> Split Box'
  perspectiveTools.appendChild(splitPerspectiveBtn)

  // Reset Cells button (clears perspectiveCells and restores original quad)
  const resetCellsBtn = document.createElement('button')
  resetCellsBtn.id = 'reset-cells-btn'
  resetCellsBtn.className = 'w-full py-1.5 text-xs text-gray-700 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200 mt-1'
  resetCellsBtn.innerHTML = '<span class="text-base">↺</span> Reset Cells'
  perspectiveTools.appendChild(resetCellsBtn)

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
  foldToolsGrid.className = 'flex space-x-2 hidden' // Hiding as requested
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
  displacementSection.className = 'mt-3 pt-3 border-t border-gray-100 hidden' // Hiding as requested
  displacementSection.innerHTML = `
    <div class="flex justify-between mb-1">
      <label class="text-xs font-medium text-gray-700">Fold Strength</label>
      <span class="text-xs text-gray-500" id="displacement-val">60</span>
    </div>
    <input type="range" id="displacement-strength" min="0" max="100" value="60" class="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-primary-600">
  `
  warpingTools.appendChild(displacementSection)

  // Split button
  const splitBtn = document.createElement('button')
  splitBtn.id = 'split-box-btn'
  splitBtn.className = 'w-full py-1.5 text-xs text-gray-700 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200 mt-2'
  splitBtn.innerHTML = '<span class="text-base">✂</span> Split Box'
  warpingTools.appendChild(splitBtn)

  const resetEdgesBtn = document.createElement('button')
  resetEdgesBtn.id = 'reset-edges-bending'
  resetEdgesBtn.className = 'w-full py-1.5 text-xs text-gray-600 bg-gray-100 hover:bg-gray-200 rounded border border-gray-200 mt-2'
  resetEdgesBtn.textContent = 'Reset Edges Bending'
  warpingTools.appendChild(resetEdgesBtn)

  warpingSection.appendChild(warpingTools)
  transformControls.appendChild(warpingSection)

  // Print Area
  const printAreaSection = document.createElement('div')
  printAreaSection.className = 'pb-4 border-b border-gray-200'
  printAreaSection.appendChild(createSectionHeader("Fit Area"))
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
  resetPrintAreaBtn.textContent = 'Fit to Mask'
  printAreaTools.appendChild(resetPrintAreaBtn)
  printAreaSection.appendChild(printAreaTools)
  transformControls.appendChild(printAreaSection)

  // More Settings Accordion
  const moreSettingsDetails = document.createElement('details')
  moreSettingsDetails.className = 'mt-2'
  const summary = document.createElement('summary')
  summary.className = 'list-none flex items-center justify-between cursor-pointer py-3 text-sm font-medium text-gray-700 hover:text-gray-900 select-none'
  summary.innerHTML = `
    <span>More settings</span>
    <svg class="w-4 h-4 transition-transform text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
  `
  moreSettingsDetails.appendChild(summary)

  moreSettingsDetails.ontoggle = () => {
    const arrow = summary.querySelector('svg')
    if (arrow) arrow.style.transform = moreSettingsDetails.open ? 'rotate(180deg)' : ''
  }
  const moreSettingsContent = document.createElement('div')
  moreSettingsContent.className = 'space-y-6 pt-2 pb-2'
  moreSettingsDetails.appendChild(moreSettingsContent)
  transformControls.appendChild(moreSettingsDetails)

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
  moreSettingsContent.appendChild(colorSection)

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
  moreSettingsContent.appendChild(placementSection)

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
  moreSettingsContent.appendChild(vAlignSection)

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
  moreSettingsContent.appendChild(hAlignSection)



  // Sample Image (hidden - auto-applied based on active mode)
  const sampleSection = document.createElement('div')
  sampleSection.className = 'pt-2 hidden'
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
  moreSettingsContent.appendChild(sampleSection)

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

  // Help Button
  const helpBtn = document.createElement('button')
  helpBtn.className = 'p-2 bg-white text-gray-500 hover:text-primary-600 rounded-lg border border-gray-200 hover:bg-primary-50 transition-colors'
  helpBtn.title = 'Show Help Tips'
  helpBtn.innerHTML = `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>`
  helpBtn.onclick = () => helpBar.toggle()

  // Container for History + Help
  const toolsRow = document.createElement('div')
  toolsRow.className = 'flex justify-between space-x-2'
  toolsRow.appendChild(historyControls)
  toolsRow.appendChild(helpBtn)

  footer.appendChild(toolsRow)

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

  // Help Tips Bar
  const helpBar = createHelpBar()
  mainArea.appendChild(helpBar.element)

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

      clearBtn,
      restoreDefaultBtn,
      perspectiveBtn,
      perspectiveTools,
      resetTransformBtn,
      aabbTransformBtn,
      warpingBtn,
      warpingTools,
      resetEdgesBtn,
      splitBtn,
      splitPerspectiveBtn,
      resetCellsBtn,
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
      layerList,
      helpBar,
      // Split Layers elements
      splitSelectionBtn,
      splitInstructions,
      splitActionsContainer,
      splitToLayerBtn,
      cancelSplitBtn
    }
  }

}


function createHelpBar() {
  const bar = document.createElement('div')
  bar.className = 'absolute top-0 left-0 right-0 bg-gray-900/90 text-white p-3 z-20 flex items-start justify-between shadow-lg backdrop-blur-sm transition-transform duration-300'
  bar.style.transform = 'translateY(0)'

  const contentDiv = document.createElement('div')
  contentDiv.className = 'flex-1 mr-4'

  const title = document.createElement('h4')
  title.className = 'text-sm font-bold mb-1 text-primary-300'

  const textBody = document.createElement('div')
  textBody.className = 'text-xs text-gray-200 space-y-1 leading-relaxed'

  contentDiv.appendChild(title)
  contentDiv.appendChild(textBody)
  bar.appendChild(contentDiv)

  // Close Button
  const closeBtn = document.createElement('button')
  closeBtn.className = 'p-1 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors'
  closeBtn.innerHTML = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>`

  closeBtn.onclick = () => {
    // Determine which mode we are dismissing for? Or just global dismissal?
    // User asked for "dismissible". Let's use session storage to persist across reloads if desired,
    // or just local state. For now, local state (DOM removal/hiding).
    bar.style.transform = 'translateY(-100%)'
    // Optional: set a flag in sessionStorage
    sessionStorage.setItem('maskEditorHelpDismissed', 'true')
  }

  // Check if previously dismissed
  if (sessionStorage.getItem('maskEditorHelpDismissed') === 'true') {
    bar.style.display = 'none' // Start hidden
  }

  bar.appendChild(closeBtn)

  return {
    element: bar,
    toggle: () => {
      const isHidden = bar.style.transform === 'translateY(-100%)' || bar.style.display === 'none'
      if (isHidden) {
        bar.style.transform = 'translateY(0)'
        bar.style.display = 'flex'
        sessionStorage.removeItem('maskEditorHelpDismissed')
      } else {
        bar.style.transform = 'translateY(-100%)'
        sessionStorage.setItem('maskEditorHelpDismissed', 'true')
      }
    },
    updateContent: (titleText, bodyHtml) => {
      // Always update content in DOM so it's ready if user restores it.
      // Visibility is handled by style.display/transform.
      title.textContent = titleText
      // Allow HTML for bullet points
      textBody.innerHTML = bodyHtml

      // Ensure visible if it was hidden via style but not dismissed permanently
      if (bar.style.transform === 'translateY(-100%)') {
        // Do we bring it back on tab switch? Usually no if dismissed.
      }
    }
  }
}
