
/*
Visual MaskEditor component for defining transformation areas.
Allows interactive manipulation of mask corners and generates JSON configuration.
Refactored into smaller modules.
*/
import { showConfirm } from '../../../utils/confirm.js'
import { createEditorUI } from './UI.js'
import { HistoryManager, captureState, restoreState } from './History.js'
import { drawOnMask, drawPoly, drawShape, handleFloodFill, cutWarpedPolygon, extractWarpedPolygon } from './ClippingMask.js'
import { fitTransformToMask, generatePreview, fitPrintAreaToMask } from './Transformation.js'
import { getPointAtUV, checkMaskCoverage, drawSmoothPath, getUVAtPoint, calculateBoundaryPoints } from './Shared.js'
import { upscaleMockup, getMockupDetail } from '../../../services/mockupApi.js'

const HELP_TIPS = {
    clipping: {
        title: 'Clipping Mask & Layers',
        content: `
      <ul class="list-disc pl-3 text-xs opacity-90">
        <li><strong>Clipping Mask:</strong> Define exactly the area of the product. Use Shape Tools to define the mask.</li>
        <li><strong>Layers:</strong> Separate masks & transformations for different products (e.g. Wall art #1, Wall art #2).</li>
        <li><strong>Auto-Gen:</strong> Review auto-generated layers & masks to ensure no background is included.</li>
        <li><strong>Next step:</strong> Open Transformation tab.</li>
      </ul>`
    },
    transform: {
        title: 'Transformation & Warping',
        content: `
      <ul class="list-disc pl-3 text-xs opacity-90">
        <li><strong>Perspective:</strong> Drag the 4 corners to match the product's surface plane. It shouldn't be smaller than Clipping Mask area.</li>
        <li><strong>Warping (optional):</strong> Drag edge points to curve the design (useful for cylinders like mugs or tumblers).</li>
        <li><strong>Fit Area:</strong> Define the "safe zone" for designs using "Fit" placement mode.</li>
        <li><strong>Next step:</strong> Check other layers (if applicable) or save configuration.</li>
      </ul>`
    }
}

export const MaskEditor = ({ baseImageUrl, maskImageUrl, configJson, layers: initialLayers, onConfigChange, onSave, onCancel, mockup }) => {
    // --- State ---
    const state = {
        mode: 'clipping',
        activeTransformMode: 'none',

        // Layers State
        layers: [], // Array of { id, name, config, maskCanvas, maskCtx, isVisible }
        activeLayerIndex: 0,

        // Active Layer Cache (to avoid deep access, we sync these with active layer)
        // These properties now reflect the CURRENTLY ACTIVE layer's state.
        // When switching layers, we must save these back to state.layers[prev] and load from state.layers[next].

        // Mask State
        drawMode: 'draw',
        drawingTool: 'brush',
        brushSize: 20,
        threshold: 50,
        edgeSoftness: 1.1,
        isDrawing: false,
        lastDrawPos: null,
        shapeStartPos: null,
        polyPoints: [],

        // Transform State
        maskQuadrilateral: [],
        maskControlPoints: [null, null, null, null],
        warpVectors: [],
        printArea: null,
        warpBox: null, // { x, y, w, h } in UV space (0-1), null = same as perspective quad
        warpBoxSplits: [], // Array of { axis: 'h'|'v', position: 0-1, controlPoint: null }
        perspectiveSplits: [], // Legacy - kept for backwards compatibility
        perspectiveCells: null, // Array of cells, each with { corners: [{x,y}x4], uv: {uStart, uEnd, vStart, vEnd} }

        // Interaction State
        selectedPoint: null,
        hoveredEdge: null,
        hoveredControlPoint: null,
        draggedControlPoint: null,
        selectedPrintAreaHandle: null,
        selectedWarpBoxHandle: null, // 'tl', 'tr', 'bl', 'br'
        selectedSplitHandle: null, // index of split being dragged
        splitMode: false, // When true, clicking an edge splits the warp box
        splitPreview: null, // { edge: 'top'|'right'|'bottom'|'left', position: 0-1 }
        perspectiveSplitMode: false, // When true, clicking an edge splits the perspective quad
        perspectiveSplitPreview: null, // { edge, position }
        selectedCellCorner: null, // { cellIndex, cornerIndex } for dragging cell corners
        activeWarpTool: null,
        isWarping: false,

        // View State
        scale: 1,
        offset: { x: 0, y: 0 },
        isPanning: false,
        isSpacePressed: false,
        startPan: { x: 0, y: 0 },

        // Images
        img: new Image(),
        sampleImage: null,
        blendedImage: null,
        imageLoaded: false,

        // Cache
        boundaryPoints: [],
        cachedMaskBB: null,
        isCollisionActive: false,

        // Fold State (Global or Per Layer? Usually Per Layer)
        foldExclusionCanvas: null,
        foldEraserSize: 20,

        // Product Color (Per Layer)
        productColor: '#c36dbe',

        // Split Selection State (for splitting layer regions)
        splitSelectionActive: false,       // Whether selection mode is active
        splitSelectionPoints: [],          // Polygon points for selection
        splitSelectionComplete: false,     // Whether polygon is closed
        splitSelectionWarpCPs: [],         // Bezier control points for each edge (after closing)
        splitSelectedCorner: null,         // Index of corner being dragged
        splitSelectedWarpCP: null          // Index of warp control point being dragged
    }

    state.img.crossOrigin = 'anonymous'

    // Init Fold Exclusion Canvas (This needs to be per layer too, but we can reuse the element and swap content if needed. 
    // For simplicity, let's keep one generic canvas helper and swap data.)
    state.foldExclusionCanvas = document.createElement('canvas')

    // Preload sample images for auto-preview
    const preloadedSampleImages = {
        perspectiveWarping: null, // sample1.webp
        fitArea: null             // sample2.webp
    }

    // Preload sample images
    const preloadSampleImage = (src) => {
        return new Promise((resolve) => {
            const img = new Image()
            img.crossOrigin = 'anonymous'
            img.onload = () => resolve(img)
            img.onerror = () => resolve(null)
            img.src = src
        })
    }

    // Start preloading sample images
    preloadSampleImage('/images/sample1.webp').then(img => { preloadedSampleImages.perspectiveWarping = img })
    preloadSampleImage('/images/sample2.webp').then(img => { preloadedSampleImages.fitArea = img })

    // --- Layer Initialization ---
    // If 'layers' prop provided, use it. Else use configJson/maskImageUrl (legacy).

    if (initialLayers && initialLayers.length > 0) {
        state.layers = initialLayers.map((l, i) => initLayerObject(l, i))
    } else {
        // Fallback or Legacy
        state.layers = [initLayerObject({
            id: 'layer-1',
            config: configJson ? JSON.parse(configJson) : {},
            maskImageUrl: maskImageUrl
        }, 0)]
    }

    // --- Upscaling Logic ---
    // Poll for status if processing or if we need to start it.
    // Passed 'mockup' prop might be stale if we don't refresh it, but we can manage local status.
    // We need to know mockup ID. 'mockup' object is not explicitly passed in args above, let's fix that in arguments.
    // Wait, the function signature is:
    // export const MaskEditor = ({ baseImageUrl, maskImageUrl, configJson, layers: initialLayers, onConfigChange, onSave, onCancel }) => {
    // I need to add 'mockup' to arguments.

    function initLayerObject(l, index) {
        const layer = {
            id: l.id || `layer-${index + 1}`,
            name: `Layer ${index + 1}`,
            config: l.config || {},
            maskImageUrl: l.maskImageUrl,
            originalMaskImageUrl: l.originalMaskImageUrl,
            maskCanvas: document.createElement('canvas'), // Each layer has its own canvas
            maskBlob: null, // To store new blob
            // Saved state properties
            maskQuadrilateral: [],
            maskControlPoints: [null, null, null, null],
            warpVectors: [],
            printArea: null,
            warpBox: null, // { x, y, w, h } in UV space, null = full quad
            foldExclusionData: null,
            productColor: '#c36dbe',
            edgeSoftness: 1.1
        }

        // Initialize canvas context
        layer.maskCtx = layer.maskCanvas.getContext('2d', { willReadFrequently: true })

        // Parse config to populate properties
        if (layer.config) {
            if (layer.config.mask) {
                if (layer.config.mask.points) {
                    layer.maskQuadrilateral = layer.config.mask.points.map(p => {
                        if (Array.isArray(p)) return { x: p[0], y: p[1] }
                        return { ...p }
                    })
                }
                if (layer.config.mask.controlPoints) layer.maskControlPoints = layer.config.mask.controlPoints.map(cp => cp ? { ...cp } : null)
                if (layer.config.mask.edgeSoftness) layer.edgeSoftness = layer.config.mask.edgeSoftness
            }
            if (layer.config.transform) {
                if (layer.config.transform.warpVectors) layer.warpVectors = layer.config.transform.warpVectors.map(v => ({ ...v }))
                if (layer.config.transform.printArea) layer.printArea = { ...layer.config.transform.printArea }
                if (layer.config.transform.warpBox) layer.warpBox = { ...layer.config.transform.warpBox }
                if (layer.config.transform.warpBoxSplits) layer.warpBoxSplits = layer.config.transform.warpBoxSplits.map(s => ({ ...s, controlPoint: s.controlPoint ? { ...s.controlPoint } : null }))
                if (layer.config.transform.perspectiveSplits) layer.perspectiveSplits = layer.config.transform.perspectiveSplits.map(s => ({ ...s }))
                if (layer.config.transform.perspectiveCells) layer.perspectiveCells = layer.config.transform.perspectiveCells.map(cell => ({
                    corners: cell.corners.map(c => ({ ...c })),
                    uv: { ...cell.uv }
                }))
                if (layer.config.transform.displacementScale) layer.displacementScale = layer.config.transform.displacementScale
                if (layer.config.transform.productColor) layer.productColor = layer.config.transform.productColor
            }
        }
        return layer
    }

    // --- UI Setup ---
    let ui // Forward declaration for closure access
    const callbacks = {
        onSave: async () => {
            // Sync current state
            syncStateToLayer(state.activeLayerIndex)

            // Validate all layers?
            // At least one layer should have content?
            // "Layer 1 cannot be deleted" implying at least 1 layer exists.

            const layersData = []

            for (let i = 0; i < state.layers.length; i++) {
                const layer = state.layers[i]

                // Helper to generate config for a layer object
                const configStr = generateConfigForLayer(layer)

                // Get blob if changed
                // We need to know if mask changed.
                // We can always save the blob.
                // Or check a dirty flag.
                // For now, let's getting blob for every layer might be expensive but safe.

                const blob = await new Promise(resolve => layer.maskCanvas.toBlob(resolve, 'image/png'))

                layersData.push({
                    id: layer.id,
                    config: JSON.parse(configStr),
                    maskBlob: blob, // Parent will decide if upload needed (e.g. compare with old maskUrl? or just upload always)
                    maskImageUrl: layer.maskImageUrl
                })
            }

            loadingOverlay.classList.remove('hidden')
            const textEl = loadingOverlay.querySelector('#loading-text')
            const subEl = loadingOverlay.querySelector('#loading-subtext')
            if (textEl) textEl.textContent = 'Saving...'
            if (subEl) subEl.textContent = 'Generating preview...'

            try {
                // Generate Composite Preview
                // We need to composite all layers onto base image using their configs.
                // generatePreview usually takes `maskCanvas` and `config`.
                // We need a `generateCompositePreview` helper.
                // For now, let's just use the ACTIVE layer's preview or skip composite generation here?
                // The requirement says "preview thumbnail that takes all layers into account".
                // I should implement a composite generation logic.

                // For this iteration, I'll pass `null` as preview blob and let parent handle it? 
                // Parent `MockupEditor.js` I modified earlier assumes `blob` (2nd arg) is `previewComposite`.
                // So I MUST return a preview blob here.

                // Composite logic:
                // 1. Draw base image.
                // 2. For each layer with sample/placeholder, apply transform.
                // Since this is complex to do right here without `generatePreview` supporting multi-layers,
                // I will try to use `generatePreview` loop.

                // Note: `generatePreview` currently composites ONE layer result onto a base.
                // If I call it iteratively, using result of previous as base?
                // Yes!

                let currentBase = state.img // Base Image
                let compositeCanvas = document.createElement('canvas')
                compositeCanvas.width = state.img.naturalWidth
                compositeCanvas.height = state.img.naturalHeight
                let cCtx = compositeCanvas.getContext('2d')
                cCtx.drawImage(state.img, 0, 0)

                // Actually `generatePreview` returns an Image or Canvas?
                // It returns an Image (blendedImage).

                for (const layer of state.layers) {
                    // We need to generate preview for this layer using `currentBase` as background?
                    // No, `generatePreview` applies the layer ON TOP of base.
                    // If we have multiple layers, we want: Base + Layer 1 + Layer 2 ...
                    // `generatePreview` output is (Base + Layer).
                    // This implies opaque base.

                    // If `generatePreview` returns the full composited image, then for layer 2 we should use layer 1's output as base?
                    // Yes.

                    // But `generatePreview` takes `img` (Image object).
                    // We need to convert previous result to Image.

                    // This might be slow.
                    // Simplified: Just pass the layers to parent and let parent `renderMockup` handle it?
                    // Parent `MockupEditor.js` uses `renderMockup` which supports `layers` array!
                    // So I don't need to generate preview HERE in MaskEditor?
                    // `MaskEditor`'s `onSave` called `onSave(configStr, blob)`.
                    // My updated `MockupEditor.js` calls `renderMockup(tempMockup...)`.
                    // So `MockupEditor` WILL generate the composite preview using `renderMockup`.
                    // So `MaskEditor` doesn't strictly need to generate the composite blob argument.
                    // But `MockupEditor` expects `blob` as 2nd argument in my code?
                    // Let's check `MockupEditor.js`:
                    // `const previewComposite = blob`
                    // But then it calls `renderMockup`.
                    // `result = await renderMockup(...)` -> `result.blob`.
                    // Then `saveChanges({ preview_thumbnail: result.blob })`.
                    // So `previewComposite` variable (blob from MaskEditor) is UNUSED for saving!
                    // It seems I designed `MockupEditor` to regenerate it.
                    // So I can just pass `null` or the active layer's preview as placeholder.

                }

                await onSave(layersData, null)

            } catch (e) {
                console.error(e)
                if (ui) ui.showToast('Failed to save layer configuration', 'error')
            } finally {
                loadingOverlay.classList.add('hidden')
            }
        },
        onCancel,
        onUndo: () => {
            const s = historyManager.undo()
            if (s) restoreStateFromHistory(s)
        },
        onRedo: () => {
            const s = historyManager.redo()
            if (s) restoreStateFromHistory(s)
        },
        onZoomIn: () => {
            state.scale = Math.min(state.scale * 1.2, 5)
            updateZoomDisplay()
            draw()
        },
        onZoomOut: () => {
            state.scale = Math.max(state.scale / 1.2, 0.1)
            updateZoomDisplay()
            draw()
        }
    }

    ui = createEditorUI(callbacks)
    const { container, sidebar, canvas, loadingOverlay, toast, elements } = ui
    const ctx = canvas.getContext('2d', { willReadFrequently: true })

    // Mask Canvas (Offscreen) - Swapped per layer
    let maskCanvas = state.layers[0].maskCanvas
    let maskCtx = state.layers[0].maskCtx

    // History
    const historyManager = new HistoryManager(20, updateHistoryButtons)

    // --- Perspective / Transform Update Loop ---
    let needsPerspectiveUpdate = false
    let isUpdatingTransform = false
    let mouseMoveTimeout = null

    const updateTransform = async () => {
        if (isUpdatingTransform) {
            needsPerspectiveUpdate = true
            return
        }
        if (!needsPerspectiveUpdate) return

        isUpdatingTransform = true
        needsPerspectiveUpdate = false

        try {
            state.blendedImage = await generatePreview(state.img, state.sampleImage, maskCanvas, {
                ...state,
                ui: {
                    placement: sidebar.querySelector('input[name="image_placement_mode"]:checked')?.value || 'auto',
                    verticalAlign: sidebar.querySelector('input[name="vertical_alignment"]:checked')?.value || 'center',
                    horizontalAlign: sidebar.querySelector('input[name="horizontal_alignment"]:checked')?.value || 'center',
                    displacementScale: parseInt(sidebar.querySelector('#displacement-strength')?.value || 0, 10),
                    enableSampleImage: sidebar.querySelector('#enable_sample_image')?.checked,
                    productColor: state.mode === 'clipping' ? null : state.productColor,
                    edgeSoftness: state.edgeSoftness
                }
            })
            draw()
        } catch (error) {
            console.error('Error generating preview:', error)
            state.blendedImage = null
            draw()
        } finally {
            isUpdatingTransform = false
            if (needsPerspectiveUpdate) requestAnimationFrame(updateTransform)
        }
    }

    function syncStateToLayer(layerIndex) {
        if (layerIndex < 0 || layerIndex >= state.layers.length) return
        const l = state.layers[layerIndex]

        // Save geometry
        l.maskQuadrilateral = [...state.maskQuadrilateral.map(p => ({ ...p }))]
        l.maskControlPoints = [...state.maskControlPoints.map(cp => cp ? { ...cp } : null)]
        l.warpVectors = [...state.warpVectors.map(v => ({ ...v }))]
        l.printArea = state.printArea ? { ...state.printArea } : null
        l.warpBox = state.warpBox ? { ...state.warpBox } : null
        l.warpBoxSplits = state.warpBoxSplits ? state.warpBoxSplits.map(s => ({ ...s, controlPoint: s.controlPoint ? { ...s.controlPoint } : null })) : []
        l.perspectiveSplits = state.perspectiveSplits ? state.perspectiveSplits.map(s => ({ ...s })) : []
        l.perspectiveCells = state.perspectiveCells ? state.perspectiveCells.map(cell => ({
            corners: cell.corners.map(c => ({ ...c })),
            uv: { ...cell.uv }
        })) : null
        l.productColor = state.productColor
        l.edgeSoftness = state.edgeSoftness

        // Save UI State
        if (sidebar) {
            l.placement = sidebar.querySelector('input[name="image_placement_mode"]:checked')?.value || 'auto'
            l.verticalAlign = sidebar.querySelector('input[name="vertical_alignment"]:checked')?.value || 'center'
            l.horizontalAlign = sidebar.querySelector('input[name="horizontal_alignment"]:checked')?.value || 'center'
            l.displacementScale = parseInt(sidebar.querySelector('#displacement-strength')?.value || 0, 10)
            l.enableSampleImage = sidebar.querySelector('#enable_sample_image')?.checked
            l.sampleFileName = l.enableSampleImage ? (state.sampleImage ? 'sample.png' : null) : null
        }

        const fCtx = state.foldExclusionCanvas.getContext('2d')
        if (fCtx) {
            l.foldExclusionData = fCtx.getImageData(0, 0, state.foldExclusionCanvas.width, state.foldExclusionCanvas.height)
        }
    }

    function loadLayerToState(layerIndex) {
        if (layerIndex < 0 || layerIndex >= state.layers.length) return
        const l = state.layers[layerIndex]

        state.maskQuadrilateral = [...l.maskQuadrilateral.map(p => {
            if (Array.isArray(p)) return { x: p[0], y: p[1] }
            return { ...p }
        })]
        state.maskControlPoints = [...l.maskControlPoints.map(cp => cp ? { ...cp } : null)]
        state.warpVectors = [...l.warpVectors.map(v => ({ ...v }))]
        state.printArea = l.printArea ? { ...l.printArea } : null
        state.warpBox = l.warpBox ? { ...l.warpBox } : null
        state.warpBoxSplits = l.warpBoxSplits ? l.warpBoxSplits.map(s => ({ ...s, controlPoint: s.controlPoint ? { ...s.controlPoint } : null })) : []
        state.perspectiveSplits = l.perspectiveSplits ? l.perspectiveSplits.map(s => ({ ...s })) : []

        // Load perspectiveCells with denormalization if needed
        // Config stores normalized coords (0-1), state needs pixels
        if (l.perspectiveCells && l.perspectiveCells.length > 0) {
            const imgW = state.img.naturalWidth || maskCanvas.width || 1000
            const imgH = state.img.naturalHeight || maskCanvas.height || 1000

            // Check if coords are normalized (all values < 2 suggests normalization)
            const firstCorner = l.perspectiveCells[0].corners[0]
            const isNormalized = firstCorner && firstCorner.x <= 1.1 && firstCorner.y <= 1.1

            state.perspectiveCells = l.perspectiveCells.map(cell => ({
                corners: cell.corners.map(c => isNormalized ?
                    { x: c.x * imgW, y: c.y * imgH } :
                    { ...c }
                ),
                uv: { ...cell.uv }
            }))
        } else {
            state.perspectiveCells = null
        }
        state.productColor = l.productColor || '#c36dbe'
        state.edgeSoftness = l.edgeSoftness || 1.1

        // Update maskCtx references
        maskCanvas = l.maskCanvas
        maskCtx = l.maskCtx

        // Restore fold exclusion
        const fCtx = state.foldExclusionCanvas.getContext('2d')
        fCtx.clearRect(0, 0, state.foldExclusionCanvas.width, state.foldExclusionCanvas.height)
        if (l.foldExclusionData) {
            fCtx.putImageData(l.foldExclusionData, 0, 0)
        }

        // Restore UI Controls
        if (sidebar) {
            const setRadio = (name, val) => {
                const r = sidebar.querySelector(`input[name="${name}"][value="${val}"]`)
                if (r) r.checked = true
            }
            setRadio('image_placement_mode', l.placement || 'auto')
            setRadio('vertical_alignment', l.verticalAlign || 'center')
            setRadio('horizontal_alignment', l.horizontalAlign || 'center')

            const dispInput = sidebar.querySelector('#displacement-strength')
            if (dispInput) dispInput.value = l.displacementScale !== undefined ? l.displacementScale : 60

            const sampleInput = sidebar.querySelector('#enable_sample_image')
            if (sampleInput) sampleInput.checked = !!l.enableSampleImage
        }

        // Trigger generic updates for UI visibility
        if (elements.productColorInput) elements.productColorInput.value = state.productColor
        if (elements.softnessInput) elements.softnessInput.value = state.edgeSoftness
        if (elements.softnessVal) elements.softnessVal.textContent = `${state.edgeSoftness}px`
        if (elements.displacementVal) elements.displacementVal.textContent = String(l.displacementScale !== undefined ? l.displacementScale : 60)
        if (elements.sampleControls) elements.sampleControls.classList.toggle('hidden', !l.enableSampleImage)
        if (elements.restoreDefaultBtn) elements.restoreDefaultBtn.classList.toggle('hidden', !l.originalMaskImageUrl)

        // Load mask image if canvas is empty and we have a url (first load)
        if (l.maskImageUrl && !l.imageLoaded) {
            const img = new Image()
            img.crossOrigin = 'anonymous'
            img.onload = () => {
                maskCtx.drawImage(img, 0, 0, maskCanvas.width, maskCanvas.height)
                l.imageLoaded = true

                // Auto-Calculate Print Area (Fit) if missing
                if (!l.printArea && state.maskQuadrilateral.length > 0) {
                    try {
                        const fitRes = fitPrintAreaToMask(maskCtx, maskCanvas.width, maskCanvas.height, state.maskQuadrilateral)
                        l.printArea = { x: fitRes.x, y: fitRes.y, w: fitRes.w, h: fitRes.h }
                        state.printArea = { ...l.printArea }
                    } catch (e) {
                        console.warn("Auto-fit print area failed", e)
                    }
                }

                draw()
                needsPerspectiveUpdate = true
                requestAnimationFrame(updateTransform)
                saveEditorState() // Save initial state with image
            }
            img.src = l.maskImageUrl
        } else {
            draw()
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveEditorState() // Save initial state (existing or empty)
        }
    }

    function switchLayer(index) {
        if (index === state.activeLayerIndex) return
        syncStateToLayer(state.activeLayerIndex)
        state.activeLayerIndex = index
        historyManager.clear() // Clear history for the new layer context
        loadLayerToState(index)

        // If the new layer has no mask defined, force Clipping Mode
        if (state.maskQuadrilateral.length < 4) {
            switchMode('clipping')
        }

        renderLayerList()
    }

    function generateConfigForLayer(layer) {
        // Fallback dimensions if image not loaded?
        const w = state.img.naturalWidth || 1000
        const h = state.img.naturalHeight || 1000

        if (layer.maskQuadrilateral.length !== 4) return "{}"

        const normQuad = layer.maskQuadrilateral.map(p => ({ x: p.x / w, y: p.y / h }))
        const normCPs = layer.maskControlPoints.map(cp => cp ? { x: cp.x / w, y: cp.y / h } : null)
        const normWarp = layer.warpVectors.map(v => ({
            start: { x: v.start.x / w, y: v.start.y / h },
            end: { x: v.end.x / w, y: v.end.y / h }
        }))

        const hasBend = layer.maskControlPoints.some(cp => cp !== null)
        const type = hasBend ? 'bend' : 'perspective'

        // Normalize warpBoxSplits control points (split position, extents are already 0-1)
        const normSplits = (layer.warpBoxSplits || []).map(s => ({
            ...s,
            controlPoint: s.controlPoint ? { x: s.controlPoint.x / w, y: s.controlPoint.y / h } : null
        }))

        // Normalize perspectiveCells corners (pixels -> 0-1)
        const normCells = (layer.perspectiveCells || []).map(cell => ({
            corners: cell.corners.map(c => ({ x: c.x / w, y: c.y / h })),
            uv: { ...cell.uv }
        }))

        let transformConfig = {
            type,
            placement: layer.placement || 'auto',
            verticalAlign: layer.verticalAlign || 'center',
            horizontalAlign: layer.horizontalAlign || 'center',
            printArea: layer.printArea,
            warpBox: layer.warpBox,
            warpBoxSplits: normSplits,
            perspectiveSplits: layer.perspectiveSplits || [],
            perspectiveCells: normCells.length > 0 ? normCells : null,
            warpVectors: normWarp,
            displacementScale: layer.displacementScale || 0,
            productColor: layer.productColor
        }

        // Handle Fold Exclusion
        if (layer.foldExclusionData) {
            const tC = document.createElement('canvas')
            tC.width = state.foldExclusionCanvas.width
            tC.height = state.foldExclusionCanvas.height
            const tCtx = tC.getContext('2d')
            tCtx.putImageData(layer.foldExclusionData, 0, 0)
            transformConfig.foldExclusionMask = tC.toDataURL()
        } else {
            transformConfig.foldExclusionMask = null
        }

        if (type === 'bend') {
            transformConfig.bendConfig = { points: normQuad, controlPoints: normCPs }
        } else {
            transformConfig.targetPoints = normQuad.reduce((acc, p) => [...acc, p.x, p.y], [])
        }

        const config = {
            mask: {
                type: 'polygon',
                points: normQuad,
                controlPoints: normCPs,
                edgeSoftness: layer.edgeSoftness
            },
            transform: transformConfig,
            sampleImage: layer.enableSampleImage ? { enabled: true, fileName: layer.sampleFileName } : { enabled: false }
        }

        return JSON.stringify(config, null, 2)
    }

    // Initialize State
    historyManager.clear()
    loadLayerToState(state.activeLayerIndex)
    renderLayerList()

    // Check upscale status
    checkUpscaleStatus()

    async function checkUpscaleStatus() {
        if (!mockup || !mockup.id) return

        // Initial Trigger
        if (mockup.upscale_status === 'original') {
            try {
                ui.showToast('Upscaling base image...', 'info') // We need to handle 'info' type or just standard
                await upscaleMockup(mockup.id)
                mockup.upscale_status = 'processing'
            } catch (e) {
                console.error("Failed to trigger upscale", e)
            }
        }

        if (mockup.upscale_status === 'processing' || mockup.upscale_status === 'original') {
            // Start Polling
            const poll = setInterval(async () => {
                try {
                    const fresh = await getMockupDetail(mockup.id)
                    if (fresh.upscale_status === 'upscaled') {
                        clearInterval(poll)
                        ui.showToast('Upscale Complete! High-res available for generator.', 'success')
                        // We do NOT replace the image in editor anymore (performance)
                    } else if (fresh.upscale_status === 'failed') {
                        clearInterval(poll)
                        ui.showToast('Upscaling failed', 'error')
                    }
                } catch (e) {
                    console.error("Polling error", e)
                }
            }, 3000)
        }
    }

    function addLayer() {
        syncStateToLayer(state.activeLayerIndex)

        const newIndex = state.layers.length
        const newLayer = initLayerObject({ id: `new-${Date.now()}` }, newIndex)

        // Resize new canvas to match
        newLayer.maskCanvas.width = state.img.naturalWidth || 800
        newLayer.maskCanvas.height = state.img.naturalHeight || 800

        state.layers.push(newLayer)
        switchLayer(newIndex)
    }

    async function removeLayer(e) {
        if (state.layers.length <= 1) return
        if (state.activeLayerIndex === 0 && state.layers.length === 1) return // Can't delete last one (Layer 1)

        if (state.activeLayerIndex === 0) {
            ui.showToast("Cannot delete Layer 1", 'error', 3000, e ? { x: e.clientX, y: e.clientY } : {})
            return
        }

        const layerName = state.layers[state.activeLayerIndex].name
        const confirmed = await showConfirm(`Delete ${layerName}?`, 'Delete Layer', 'Delete')
        if (!confirmed) return

        const indexToRemove = state.activeLayerIndex
        state.layers.splice(indexToRemove, 1)

        // Update names? Or keep ids.
        // Let's re-index activeLayer
        let nextIndex = indexToRemove - 1
        if (nextIndex < 0) nextIndex = 0

        // Note: we just removed the active layer object, so no need to sync FROM it.
        // But we need to load the NEW active layer.

        state.activeLayerIndex = nextIndex
        loadLayerToState(nextIndex)
        renderLayerList()
    }

    function renderLayerList() {
        elements.layerList.innerHTML = ''

        state.layers.forEach((l, i) => {
            const item = document.createElement('div')
            item.className = `flex items-center justify-between p-2 rounded cursor-pointer ${i === state.activeLayerIndex ? 'bg-primary-100 text-primary-800' : 'hover:bg-gray-100'}`
            item.onclick = () => switchLayer(i)

            const name = document.createElement('span')
            name.textContent = l.name || `Layer ${i + 1}`
            item.appendChild(name)

            elements.layerList.appendChild(item)
        })

        elements.removeLayerBtn.disabled = state.activeLayerIndex === 0
    }

    function updateZoomDisplay() {
        elements.zoomLevel.textContent = `${Math.round(state.scale * 100)}% `
    }

    function updateHistoryButtons() {
        elements.undoBtn.disabled = !historyManager.canUndo()
        elements.redoBtn.disabled = !historyManager.canRedo()
    }

    function saveEditorState() {
        state.cachedMaskBB = null
        const s = captureState(state, maskCanvas, sidebar)
        historyManager.save(s)
    }

    function restoreStateFromHistory(s) {
        restoreState(s, state, maskCtx, sidebar, {
            switchMode,
            setActiveTransformMode
        })
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
        draw()
        updateHistoryButtons()
    }

    function showConstraintWarning(show) {
        if (show) toast.classList.remove('opacity-0')
        else toast.classList.add('opacity-0')
    }

    function isMaskEmpty() {
        const pixelData = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data
        for (let i = 3; i < pixelData.length; i += 4) {
            if (pixelData[i] > 0) return false
        }
        return true
    }

    // Auto-detect warp box region based on mask shape
    // For cylindrical products (mugs, bottles), detects the main body excluding handles
    function autoDetectWarpBox() {
        if (!maskCanvas || state.maskQuadrilateral.length < 4) {
            return { x: 0, y: 0, w: 1, h: 1 }
        }

        const w = maskCanvas.width
        const h = maskCanvas.height
        const data = maskCtx.getImageData(0, 0, w, h).data

        // Sample mask coverage at UV columns to detect gaps (handles, protrusions)
        const sampleColumns = 20
        const sampleRows = 10
        const columnCoverage = []

        for (let u = 0; u <= sampleColumns; u++) {
            const uv = u / sampleColumns
            let filled = 0
            let total = 0

            for (let v = 0; v <= sampleRows; v++) {
                const vv = v / sampleRows
                const pt = getPointAtUV(uv, vv, state.maskQuadrilateral)
                const px = Math.floor(pt.x)
                const py = Math.floor(pt.y)

                if (px >= 0 && px < w && py >= 0 && py < h) {
                    total++
                    if (data[(py * w + px) * 4 + 3] > 20) filled++
                }
            }

            columnCoverage.push(total > 0 ? filled / total : 0)
        }

        // Find continuous high-coverage region (the main body)
        const threshold = 0.7 // Columns with >70% coverage are "body"
        let startU = 0, endU = 1

        // Find first column with high coverage
        for (let i = 0; i <= sampleColumns; i++) {
            if (columnCoverage[i] >= threshold) {
                startU = i / sampleColumns
                break
            }
        }

        // Find last column with high coverage
        for (let i = sampleColumns; i >= 0; i--) {
            if (columnCoverage[i] >= threshold) {
                endU = i / sampleColumns
                break
            }
        }

        // Add small padding (5%)
        const padding = 0.02
        startU = Math.max(0, startU - padding)
        endU = Math.min(1, endU + padding)

        // If detected region is nearly full width, just use full quad
        if (endU - startU > 0.9) {
            return { x: 0, y: 0, w: 1, h: 1 }
        }

        return {
            x: startU,
            y: 0,
            w: endU - startU,
            h: 1
        }
    }

    // --- Mode Switching ---


    function switchMode(newMode) {
        state.mode = newMode
        state.cachedMaskBB = null

        if (state.mode === 'transform') {
            state.boundaryPoints = calculateBoundaryPoints(maskCtx, maskCanvas.width, maskCanvas.height)

            // Initialize transform points if empty
            if (state.maskQuadrilateral.length === 0) {
                const res = fitTransformToMask(
                    maskCanvas,
                    maskCtx,
                    state.maskQuadrilateral,
                    state.maskControlPoints,
                    false,
                    { tags: mockup?.tags || [] }
                )
                state.maskQuadrilateral = res.quad
                state.maskControlPoints = res.cps
            }
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
        } else if (state.mode === 'clipping') {
            setActiveTransformMode('none')
        }

        // Update Tabs UI
        elements.clippingTab.className = `flex-1 py-3 text-sm font-medium text-center transition-colors ${state.mode === 'clipping' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`
        elements.transformTab.className = `flex-1 py-3 text-sm font-medium text-center transition-colors ${state.mode === 'transform' ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`

        // Show/Hide Controls
        if (state.mode === 'clipping') {
            elements.clippingControls.classList.remove('hidden')
            elements.transformControls.classList.add('hidden')
        } else {
            elements.clippingControls.classList.add('hidden')
            elements.transformControls.classList.remove('hidden')
        }
        draw()
        saveEditorState()

        // Update Help Bar
        const tip = HELP_TIPS[state.mode]
        if (tip && elements.helpBar) {
            elements.helpBar.updateContent(tip.title, tip.content)
        }
    }

    function setActiveTransformMode(newMode) {
        state.activeTransformMode = newMode === state.activeTransformMode ? 'none' : newMode
        state.isCollisionActive = false
        showConstraintWarning(false)

        // Update UI Buttons
        const updateBtn = (btn, active, defaultLabel) => {
            btn.className = active
                ? 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-primary-500 bg-primary-50 text-primary-700 transition-colors'
                : 'w-full py-2 px-3 mb-2 text-sm font-medium rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 transition-colors'
            btn.textContent = active ? 'Done' : defaultLabel
        }

        updateBtn(elements.perspectiveBtn, state.activeTransformMode === 'perspective', 'Edit Perspective')
        elements.perspectiveTools.classList.toggle('hidden', state.activeTransformMode !== 'perspective')

        updateBtn(elements.warpingBtn, state.activeTransformMode === 'warping', 'Edit Warping')
        elements.warpingTools.classList.toggle('hidden', state.activeTransformMode !== 'warping')

        updateBtn(elements.printAreaBtn, state.activeTransformMode === 'printArea', 'Define Area')
        elements.printAreaTools.classList.toggle('hidden', state.activeTransformMode !== 'printArea')

        if (state.activeTransformMode === 'printArea') {
            if (!state.printArea) state.printArea = { x: 0, y: 0, w: 1, h: 1 }
            // Auto-apply sample2.webp for fit area preview
            if (preloadedSampleImages.fitArea) {
                state.sampleImage = preloadedSampleImages.fitArea
                elements.sampleToggle.checked = true
            }
        } else if (state.activeTransformMode === 'warping') {
            state.activeWarpTool = null
            // Initialize warp box if not set (defaults to full quad, same as perspective)
            if (!state.warpBox) {
                state.warpBox = { x: 0, y: 0, w: 1, h: 1 }
            }
            // Reset tool selection UI
            sidebar.querySelectorAll('#warping-tools button[data-warp-tool]').forEach(btn => {
                btn.className = 'flex-1 py-1.5 px-2 text-xs font-medium rounded border bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
            })
            elements.eraserSizeSection.classList.add('hidden')
            // Auto-apply sample1.webp for warping preview
            if (preloadedSampleImages.perspectiveWarping) {
                state.sampleImage = preloadedSampleImages.perspectiveWarping
                elements.sampleToggle.checked = true
            }
        } else if (state.activeTransformMode === 'perspective') {
            // Auto-apply sample1.webp for perspective preview
            if (preloadedSampleImages.perspectiveWarping) {
                state.sampleImage = preloadedSampleImages.perspectiveWarping
                elements.sampleToggle.checked = true
            }
        } else if (state.activeTransformMode === 'none') {
            // Clear sample image when exiting edit modes
            state.sampleImage = null
            elements.sampleToggle.checked = false
        }

        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
        draw()
    }

    // --- Drawing ---

    function draw() {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)

        ctx.save()
        ctx.translate(state.offset.x, state.offset.y)
        ctx.scale(state.scale, state.scale)

        if (state.imageLoaded) {
            ctx.drawImage(state.img, 0, 0, state.img.naturalWidth, state.img.naturalHeight)
        }

        if (state.blendedImage) {
            ctx.drawImage(state.blendedImage, 0, 0, state.img.naturalWidth, state.img.naturalHeight)
        }

        if (state.mode === 'clipping') {
            drawClippingOverlay()
        }

        // Draw Controls
        drawControls()

        ctx.restore()
    }

    function drawClippingOverlay() {
        // Tint everything blue except mask
        const tempCanvas = document.createElement('canvas')
        tempCanvas.width = maskCanvas.width
        tempCanvas.height = maskCanvas.height
        const tempCtx = tempCanvas.getContext('2d')

        tempCtx.drawImage(maskCanvas, 0, 0)
        tempCtx.globalCompositeOperation = 'source-in'
        tempCtx.fillStyle = '#8B5CF6'
        tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height)

        ctx.save()
        ctx.globalAlpha = 0.5
        ctx.drawImage(tempCanvas, 0, 0, state.img.naturalWidth, state.img.naturalHeight)
        ctx.restore()

        // Draw Cursor/Preview
        if (state.lastDrawPos) {
            ctx.save()
            ctx.strokeStyle = state.drawMode === 'erase' ? '#EF4444' : '#8B5CF6'
            ctx.fillStyle = state.drawMode === 'erase' ? 'rgba(239, 68, 68, 0.5)' : 'rgba(139, 92, 246, 0.5)'
            ctx.lineWidth = 1 / state.scale
            ctx.shadowColor = 'black'
            ctx.shadowBlur = 2

            if (state.isDrawing && state.shapeStartPos && (state.drawingTool === 'rect' || state.drawingTool === 'circle')) {
                const w = state.lastDrawPos.x - state.shapeStartPos.x
                const h = state.lastDrawPos.y - state.shapeStartPos.y
                ctx.beginPath()
                if (state.drawingTool === 'rect') ctx.rect(state.shapeStartPos.x, state.shapeStartPos.y, w, h)
                else {
                    const r = Math.sqrt(w * w + h * h)
                    ctx.arc(state.shapeStartPos.x, state.shapeStartPos.y, r, 0, Math.PI * 2)
                }
                ctx.fill()
                ctx.stroke()
            } else if (state.drawingTool === 'brush') {
                ctx.beginPath()
                ctx.arc(state.lastDrawPos.x, state.lastDrawPos.y, state.brushSize / 2, 0, Math.PI * 2)
                ctx.fill()
                ctx.stroke()
            }
            ctx.restore()
        }

        if ((state.drawingTool === 'poly' || state.drawingTool === 'curve') && state.polyPoints.length > 0) {
            ctx.save()
            ctx.strokeStyle = state.drawMode === 'erase' ? '#EF4444' : '#8B5CF6'
            ctx.lineWidth = 2 / state.scale
            ctx.fillStyle = state.drawMode === 'erase' ? 'rgba(239, 68, 68, 0.5)' : 'rgba(139, 92, 246, 0.5)'

            ctx.beginPath()
            const pts = [...state.polyPoints]
            if (state.lastDrawPos) pts.push(state.lastDrawPos)

            if (state.drawingTool === 'curve' && pts.length > 1) {
                drawSmoothPath(ctx, pts)
            } else {
                ctx.moveTo(pts[0].x, pts[0].y)
                for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
            }
            ctx.stroke()

            state.polyPoints.forEach(p => {
                ctx.beginPath()
                ctx.arc(p.x, p.y, 4 / state.scale, 0, Math.PI * 2)
                ctx.fillStyle = '#fff'
                ctx.fill()
                ctx.stroke()
            })
            ctx.restore()
        }

        // Draw Split Selection Polygon
        if (state.splitSelectionActive || state.splitSelectionComplete) {
            ctx.save()
            const points = state.splitSelectionPoints
            const controlPoints = state.splitSelectionWarpCPs

            if (points.length > 0) {
                // Draw the polygon path
                ctx.strokeStyle = '#F59E0B' // Amber color for split selection
                ctx.lineWidth = 2 / state.scale
                ctx.fillStyle = 'rgba(245, 158, 11, 0.2)'

                ctx.beginPath()
                ctx.moveTo(points[0].x, points[0].y)

                if (state.splitSelectionComplete && controlPoints.length === points.length) {
                    // Draw with warp curves
                    for (let i = 0; i < points.length; i++) {
                        const nextIndex = (i + 1) % points.length
                        const cp = controlPoints[i]
                        if (cp) {
                            ctx.quadraticCurveTo(cp.x, cp.y, points[nextIndex].x, points[nextIndex].y)
                        } else {
                            ctx.lineTo(points[nextIndex].x, points[nextIndex].y)
                        }
                    }
                    ctx.closePath()
                } else {
                    // Draw simple lines while creating polygon
                    for (let i = 1; i < points.length; i++) {
                        ctx.lineTo(points[i].x, points[i].y)
                    }
                    // Draw line to cursor if still drawing
                    if (state.splitSelectionActive && state.lastDrawPos && !state.splitSelectionComplete) {
                        ctx.lineTo(state.lastDrawPos.x, state.lastDrawPos.y)
                    }
                    if (state.splitSelectionComplete) {
                        ctx.closePath()
                    }
                }

                ctx.fill()
                ctx.stroke()

                // Draw corner handles
                points.forEach((p, i) => {
                    ctx.beginPath()
                    ctx.arc(p.x, p.y, 6 / state.scale, 0, Math.PI * 2)
                    ctx.fillStyle = state.splitSelectedCorner === i ? '#F59E0B' : '#fff'
                    ctx.strokeStyle = '#F59E0B'
                    ctx.lineWidth = 2 / state.scale
                    ctx.fill()
                    ctx.stroke()
                })

                // Draw warp control point handles (edge midpoints) when selection is complete
                if (state.splitSelectionComplete && points.length >= 3) {
                    for (let i = 0; i < points.length; i++) {
                        const nextIndex = (i + 1) % points.length
                        const cp = controlPoints[i]

                        // Calculate midpoint position (or use control point if set)
                        const midX = cp ? cp.x : (points[i].x + points[nextIndex].x) / 2
                        const midY = cp ? cp.y : (points[i].y + points[nextIndex].y) / 2

                        ctx.beginPath()
                        ctx.arc(midX, midY, 5 / state.scale, 0, Math.PI * 2)
                        ctx.fillStyle = state.splitSelectedWarpCP === i ? '#10B981' : '#fff'
                        ctx.strokeStyle = '#10B981' // Green for warp handles
                        ctx.lineWidth = 2 / state.scale
                        ctx.fill()
                        ctx.stroke()
                    }
                }
            }
            ctx.restore()
        }
    }

    function drawControls() {
        ctx.save()
        ctx.globalCompositeOperation = 'source-over'
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'

        // Perspective
        if (state.activeTransformMode === 'perspective' && state.maskQuadrilateral.length > 0) {
            const hasCells = state.perspectiveCells && state.perspectiveCells.length > 0

            // Draw outer quad outline (faded if cells exist, solid purple otherwise)
            ctx.lineWidth = 2 / state.scale
            ctx.strokeStyle = hasCells ? 'rgba(139, 92, 246, 0.3)' : '#8B5CF6'
            ctx.beginPath()
            ctx.moveTo(state.maskQuadrilateral[0].x, state.maskQuadrilateral[0].y)
            state.maskQuadrilateral.forEach((p, i) => {
                const p2 = state.maskQuadrilateral[(i + 1) % 4]
                ctx.lineTo(p2.x, p2.y)
            })
            ctx.closePath()
            ctx.stroke()

            // Draw corner handles ONLY if no cells exist
            if (!hasCells) {
                state.maskQuadrilateral.forEach((p, i) => {
                    ctx.fillStyle = state.selectedPoint === i ? '#F59E0B' : '#8B5CF6'
                    ctx.beginPath()
                    ctx.arc(p.x, p.y, 8 / state.scale, 0, Math.PI * 2)
                    ctx.fill()
                })
            }

            // Draw perspective split preview (dashed line when hovering)
            if (state.perspectiveSplitPreview && state.perspectiveSplitMode) {
                const sp = state.perspectiveSplitPreview
                // Use hovered cell if available, otherwise fall back to original quad
                let cellCorners = state.maskQuadrilateral
                if (sp.cellIndex !== undefined && state.perspectiveCells && state.perspectiveCells[sp.cellIndex]) {
                    cellCorners = state.perspectiveCells[sp.cellIndex].corners
                }
                let start, end

                if (sp.edge === 'left' || sp.edge === 'right') {
                    // Horizontal split - line from left edge to right edge at position V
                    start = getPointAtUV(0, sp.position, cellCorners)
                    end = getPointAtUV(1, sp.position, cellCorners)
                } else {
                    // Vertical split - line from top edge to bottom edge at position U
                    start = getPointAtUV(sp.position, 0, cellCorners)
                    end = getPointAtUV(sp.position, 1, cellCorners)
                }

                ctx.save()
                ctx.strokeStyle = '#F59E0B'
                ctx.lineWidth = 2.5 / state.scale
                ctx.setLineDash([8 / state.scale, 4 / state.scale])
                ctx.beginPath()
                ctx.moveTo(start.x, start.y)
                ctx.lineTo(end.x, end.y)
                ctx.stroke()
                ctx.restore()
            }

            // Draw perspective cells (if any)
            if (state.perspectiveCells && state.perspectiveCells.length > 0) {
                const cellColors = ['#10B981', '#F59E0B', '#3B82F6', '#EF4444'] // Green, Orange, Blue, Red

                state.perspectiveCells.forEach((cell, cellIdx) => {
                    const corners = cell.corners
                    if (!corners || corners.length !== 4) return

                    const color = cellColors[cellIdx % cellColors.length]

                    // Draw cell outline
                    ctx.save()
                    ctx.strokeStyle = color
                    ctx.lineWidth = 2.5 / state.scale
                    ctx.beginPath()
                    ctx.moveTo(corners[0].x, corners[0].y)
                    ctx.lineTo(corners[1].x, corners[1].y)
                    ctx.lineTo(corners[2].x, corners[2].y)
                    ctx.lineTo(corners[3].x, corners[3].y)
                    ctx.closePath()
                    ctx.stroke()
                    ctx.restore()

                    // Draw corner handles
                    const handleSize = 7 / state.scale
                    corners.forEach((corner, cornerIdx) => {
                        const isSelected = state.selectedCellCorner &&
                            state.selectedCellCorner.cellIndex === cellIdx &&
                            state.selectedCellCorner.cornerIndex === cornerIdx

                        ctx.beginPath()
                        ctx.fillStyle = isSelected ? '#FFFFFF' : color
                        ctx.arc(corner.x, corner.y, handleSize, 0, Math.PI * 2)
                        ctx.fill()
                        ctx.strokeStyle = isSelected ? color : '#FFFFFF'
                        ctx.lineWidth = 2 / state.scale
                        ctx.stroke()
                    })
                })
            }
        }

        // Warping - Warp Box with integrated bending controls
        if (state.activeTransformMode === 'warping' && state.maskQuadrilateral.length > 0 && state.warpBox) {
            const wb = state.warpBox
            const wbTL = getPointAtUV(wb.x, wb.y, state.maskQuadrilateral)
            const wbTR = getPointAtUV(wb.x + wb.w, wb.y, state.maskQuadrilateral)
            const wbBR = getPointAtUV(wb.x + wb.w, wb.y + wb.h, state.maskQuadrilateral)
            const wbBL = getPointAtUV(wb.x, wb.y + wb.h, state.maskQuadrilateral)

            // Get control points for warp box edges (if any)
            const wbCPs = state.maskControlPoints // Reuse control points for warp box

            // Draw warp box outline with curves
            ctx.save()
            ctx.strokeStyle = '#06B6D4' // Cyan
            ctx.lineWidth = 2.5 / state.scale
            ctx.beginPath()
            ctx.moveTo(wbTL.x, wbTL.y)

            // Edge 0: TL -> TR (top edge)
            if (wbCPs[0]) {
                ctx.quadraticCurveTo(wbCPs[0].x, wbCPs[0].y, wbTR.x, wbTR.y)
            } else {
                ctx.lineTo(wbTR.x, wbTR.y)
            }

            // Edge 1: TR -> BR (right edge)
            if (wbCPs[1]) {
                ctx.quadraticCurveTo(wbCPs[1].x, wbCPs[1].y, wbBR.x, wbBR.y)
            } else {
                ctx.lineTo(wbBR.x, wbBR.y)
            }

            // Edge 2: BR -> BL (bottom edge)
            if (wbCPs[2]) {
                ctx.quadraticCurveTo(wbCPs[2].x, wbCPs[2].y, wbBL.x, wbBL.y)
            } else {
                ctx.lineTo(wbBL.x, wbBL.y)
            }

            // Edge 3: BL -> TL (left edge)
            if (wbCPs[3]) {
                ctx.quadraticCurveTo(wbCPs[3].x, wbCPs[3].y, wbTL.x, wbTL.y)
            } else {
                ctx.lineTo(wbTL.x, wbTL.y)
            }

            ctx.closePath()
            ctx.stroke()
            ctx.restore()

            // Draw corner resize handles
            const handleSize = 7 / state.scale
            const corners = [
                { pos: wbTL, id: 'tl' },
                { pos: wbTR, id: 'tr' },
                { pos: wbBR, id: 'br' },
                { pos: wbBL, id: 'bl' }
            ]

            corners.forEach(h => {
                const isSelected = state.selectedWarpBoxHandle === h.id
                ctx.beginPath()
                ctx.fillStyle = isSelected ? '#F59E0B' : '#06B6D4'
                ctx.arc(h.pos.x, h.pos.y, handleSize, 0, Math.PI * 2)
                ctx.fill()
                ctx.strokeStyle = 'white'
                ctx.lineWidth = 2 / state.scale
                ctx.stroke()
            })

            // Draw edge bending handles (midpoints or control points)
            // Edge index mapping must match transformEngine: 0=top, 1=right, 2=bottom, 3=left
            const edgePairs = [
                { p1: wbTL, p2: wbTR, cpIdx: 0, id: 'cp-0' }, // top edge (TL→TR)
                { p1: wbTR, p2: wbBR, cpIdx: 1, id: 'cp-1' }, // right edge (TR→BR)
                { p1: wbBL, p2: wbBR, cpIdx: 2, id: 'cp-2' }, // bottom edge (BL→BR) - matches transform engine
                { p1: wbTL, p2: wbBL, cpIdx: 3, id: 'cp-3' }  // left edge (TL→BL) - matches transform engine
            ]

            edgePairs.forEach(({ p1, p2, cpIdx, id }) => {
                const cp = wbCPs[cpIdx]
                if (cp) {
                    // Draw dashed line from corners to control point
                    ctx.save()
                    ctx.strokeStyle = '#06B6D4'
                    ctx.lineWidth = 1 / state.scale
                    ctx.setLineDash([4 / state.scale, 4 / state.scale])
                    ctx.beginPath()
                    ctx.moveTo(p1.x, p1.y)
                    ctx.lineTo(cp.x, cp.y)
                    ctx.lineTo(p2.x, p2.y)
                    ctx.stroke()
                    ctx.restore()

                    // Draw control point handle
                    ctx.beginPath()
                    ctx.fillStyle = state.draggedControlPoint === cpIdx ? '#EF4444' : '#F59E0B'
                    ctx.arc(cp.x, cp.y, 8 / state.scale, 0, Math.PI * 2)
                    ctx.fill()
                    ctx.strokeStyle = 'white'
                    ctx.lineWidth = 2 / state.scale
                    ctx.stroke()
                } else {
                    // Draw semi-transparent midpoint handle (click to create control point)
                    const midX = (p1.x + p2.x) / 2
                    const midY = (p1.y + p2.y) / 2
                    ctx.beginPath()
                    ctx.fillStyle = 'rgba(245, 158, 11, 0.5)' // Orange transparent
                    ctx.arc(midX, midY, 6 / state.scale, 0, Math.PI * 2)
                    ctx.fill()
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
                    ctx.lineWidth = 1.5 / state.scale
                    ctx.stroke()
                }
            })

            // Draw split preview line when in split mode
            if (state.splitMode && state.splitPreview) {
                const sp = state.splitPreview
                let start, end
                if (sp.edge === 'left' || sp.edge === 'right') {
                    // Horizontal split (from left/right edge to target)
                    const u = sp.edge === 'left' ? wb.x : wb.x + wb.w
                    const targetU = sp.targetPosition !== null ? wb.x + sp.targetPosition * wb.w : (sp.edge === 'left' ? wb.x + wb.w : wb.x)
                    const v = wb.y + sp.position * wb.h
                    start = getPointAtUV(u, v, state.maskQuadrilateral)
                    end = getPointAtUV(targetU, v, state.maskQuadrilateral)
                } else if (sp.edge === 'top' || sp.edge === 'bottom') {
                    // Vertical split (from top/bottom edge to target)
                    const v = sp.edge === 'top' ? wb.y : wb.y + wb.h
                    const targetV = sp.targetPosition !== null ? wb.y + sp.targetPosition * wb.h : (sp.edge === 'top' ? wb.y + wb.h : wb.y)
                    const u = wb.x + sp.position * wb.w
                    start = getPointAtUV(u, v, state.maskQuadrilateral)
                    end = getPointAtUV(u, targetV, state.maskQuadrilateral)
                } else if (sp.edge === 'hsplit' || sp.edge === 'vsplit') {
                    // Starting from an existing split line
                    if (sp.edge === 'hsplit') {
                        const splitV = wb.y + sp.targetPosition * wb.h
                        const u = wb.x + sp.position * wb.w
                        // Vertical line from split to nearest edge
                        start = getPointAtUV(u, splitV, state.maskQuadrilateral)
                        end = getPointAtUV(u, wb.y + wb.h, state.maskQuadrilateral) // To bottom for now
                    } else {
                        const splitU = wb.x + sp.targetPosition * wb.w
                        const v = wb.y + sp.position * wb.h
                        start = getPointAtUV(splitU, v, state.maskQuadrilateral)
                        end = getPointAtUV(wb.x + wb.w, v, state.maskQuadrilateral) // To right for now
                    }
                }

                if (start && end) {
                    ctx.save()
                    ctx.strokeStyle = '#EAB308' // Yellow for preview
                    ctx.lineWidth = 2 / state.scale
                    ctx.setLineDash([8 / state.scale, 4 / state.scale])
                    ctx.beginPath()
                    ctx.moveTo(start.x, start.y)
                    ctx.lineTo(end.x, end.y)
                    ctx.stroke()
                    ctx.restore()
                }
            }

            // Draw existing split lines
            if (state.warpBoxSplits && state.warpBoxSplits.length > 0) {
                state.warpBoxSplits.forEach((split, idx) => {
                    let start, end
                    const extStart = split.extentStart !== undefined ? split.extentStart : 0
                    const extEnd = split.extentEnd !== undefined ? split.extentEnd : 1

                    if (split.axis === 'h') {
                        // Horizontal split line - position is V, extent is U range
                        const lineV = wb.y + split.position * wb.h
                        const startU = wb.x + extStart * wb.w
                        const endU = wb.x + extEnd * wb.w
                        start = getPointAtUV(startU, lineV, state.maskQuadrilateral)
                        end = getPointAtUV(endU, lineV, state.maskQuadrilateral)
                    } else {
                        // Vertical split line - position is U, extent is V range
                        const lineU = wb.x + split.position * wb.w
                        const startV = wb.y + extStart * wb.h
                        const endV = wb.y + extEnd * wb.h
                        start = getPointAtUV(lineU, startV, state.maskQuadrilateral)
                        end = getPointAtUV(lineU, endV, state.maskQuadrilateral)
                    }

                    // Draw the split line (solid cyan like warp box)
                    ctx.save()
                    ctx.strokeStyle = '#06B6D4' // Cyan, same as warp box
                    ctx.lineWidth = 2.5 / state.scale
                    ctx.beginPath()
                    if (split.controlPoint) {
                        ctx.moveTo(start.x, start.y)
                        ctx.quadraticCurveTo(split.controlPoint.x, split.controlPoint.y, end.x, end.y)
                    } else {
                        ctx.moveTo(start.x, start.y)
                        ctx.lineTo(end.x, end.y)
                    }
                    ctx.stroke()
                    ctx.restore()

                    // Draw midpoint handle for bending
                    const midX = split.controlPoint ? split.controlPoint.x : (start.x + end.x) / 2
                    const midY = split.controlPoint ? split.controlPoint.y : (start.y + end.y) / 2
                    ctx.beginPath()
                    ctx.fillStyle = split.controlPoint ? '#F59E0B' : 'rgba(245, 158, 11, 0.5)'
                    ctx.arc(midX, midY, 6 / state.scale, 0, Math.PI * 2)
                    ctx.fill()
                    ctx.strokeStyle = 'white'
                    ctx.lineWidth = 1.5 / state.scale
                    ctx.stroke()
                })
            }

            // Warp Vectors (if any)
            state.warpVectors.forEach(v => {
                ctx.beginPath()
                ctx.moveTo(v.start.x, v.start.y)
                ctx.lineTo(v.end.x, v.end.y)
                ctx.strokeStyle = '#EF4444'
                ctx.lineWidth = 2 / state.scale
                ctx.stroke()

                const angle = Math.atan2(v.end.y - v.start.y, v.end.x - v.start.x)
                const headLen = 10 / state.scale
                ctx.beginPath()
                ctx.moveTo(v.end.x, v.end.y)
                ctx.lineTo(v.end.x - headLen * Math.cos(angle - Math.PI / 6), v.end.y - headLen * Math.sin(angle - Math.PI / 6))
                ctx.lineTo(v.end.x - headLen * Math.cos(angle + Math.PI / 6), v.end.y - headLen * Math.sin(angle + Math.PI / 6))
                ctx.fillStyle = '#EF4444'
                ctx.fill()
            })
        }

        // Print Area
        if (state.activeTransformMode === 'printArea' && state.printArea) {
            // Get warp box info for curve calculations
            const wb = state.warpBox || { x: 0, y: 0, w: 1, h: 1 }
            const wbCPs = state.maskControlPoints || [null, null, null, null]

            // Warp box corners (for curve endpoints)
            const wbTL = getPointAtUV(wb.x, wb.y, state.maskQuadrilateral)
            const wbTR = getPointAtUV(wb.x + wb.w, wb.y, state.maskQuadrilateral)
            const wbBR = getPointAtUV(wb.x + wb.w, wb.y + wb.h, state.maskQuadrilateral)
            const wbBL = getPointAtUV(wb.x, wb.y + wb.h, state.maskQuadrilateral)

            // Helper to get point on curved edge
            const getQuadBezier = (p0, cp, p1, t) => {
                if (!cp) return { x: p0.x * (1 - t) + p1.x * t, y: p0.y * (1 - t) + p1.y * t }
                const x = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * cp.x + t * t * p1.x
                const y = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * cp.y + t * t * p1.y
                return { x, y }
            }

            // Convert print area UV to warp-box-relative UV
            const paLeft = (state.printArea.x - wb.x) / wb.w
            const paRight = (state.printArea.x + state.printArea.w - wb.x) / wb.w
            const paTop = (state.printArea.y - wb.y) / wb.h
            const paBottom = (state.printArea.y + state.printArea.h - wb.y) / wb.h

            // Get corner positions considering curves
            // Top-left: sample top edge at paLeft, left edge at paTop
            const pTL = getPointAtUV(state.printArea.x, state.printArea.y, state.maskQuadrilateral)
            const pTR = getPointAtUV(state.printArea.x + state.printArea.w, state.printArea.y, state.maskQuadrilateral)
            const pBR = getPointAtUV(state.printArea.x + state.printArea.w, state.printArea.y + state.printArea.h, state.maskQuadrilateral)
            const pBL = getPointAtUV(state.printArea.x, state.printArea.y + state.printArea.h, state.maskQuadrilateral)

            // Get splits
            const splits = state.warpBoxSplits || []

            // Helper to get point with Coons patch warping (same as mesh with splits)
            const getWarpedPoint = (u, v) => {
                // Get warp-box-relative UV
                const wbU = (u - wb.x) / wb.w
                const wbV = (v - wb.y) / wb.h

                // If outside warp box, just return perspective point
                if (wbU < 0 || wbU > 1 || wbV < 0 || wbV > 1) {
                    return getPointAtUV(u, v, state.maskQuadrilateral)
                }

                // Get horizontal splits that affect this point (sorted)
                const hSplits = splits
                    .filter(s => s.axis === 'h' && wbU >= (s.extentStart || 0) && wbU <= (s.extentEnd || 1))
                    .sort((a, b) => a.position - b.position)

                // Get vertical splits that affect this point (sorted)
                const vSplits = splits
                    .filter(s => s.axis === 'v' && wbV >= (s.extentStart || 0) && wbV <= (s.extentEnd || 1))
                    .sort((a, b) => a.position - b.position)

                // Find cell boundaries
                let cellTopV = 0, cellBotV = 1, cellLeftU = 0, cellRightU = 1
                let cellTopCP = wbCPs[0], cellBotCP = wbCPs[2], cellLeftCP = wbCPs[3], cellRightCP = wbCPs[1]

                for (const hSplit of hSplits) {
                    if (hSplit.position < wbV) {
                        cellTopV = hSplit.position
                        cellTopCP = hSplit.controlPoint
                    }
                }
                for (const hSplit of [...hSplits].reverse()) {
                    if (hSplit.position > wbV) {
                        cellBotV = hSplit.position
                        cellBotCP = hSplit.controlPoint
                    }
                }
                for (const vSplit of vSplits) {
                    if (vSplit.position < wbU) {
                        cellLeftU = vSplit.position
                        cellLeftCP = vSplit.controlPoint
                    }
                }
                for (const vSplit of [...vSplits].reverse()) {
                    if (vSplit.position > wbU) {
                        cellRightU = vSplit.position
                        cellRightCP = vSplit.controlPoint
                    }
                }

                // Compute cell-relative UV
                const cellW = cellRightU - cellLeftU
                const cellH = cellBotV - cellTopV
                const cellU = cellW > 0 ? (wbU - cellLeftU) / cellW : 0.5
                const cellV = cellH > 0 ? (wbV - cellTopV) / cellH : 0.5

                // Get cell corners
                const cellTL = getPointAtUV(wb.x + cellLeftU * wb.w, wb.y + cellTopV * wb.h, state.maskQuadrilateral)
                const cellTR = getPointAtUV(wb.x + cellRightU * wb.w, wb.y + cellTopV * wb.h, state.maskQuadrilateral)
                const cellBL = getPointAtUV(wb.x + cellLeftU * wb.w, wb.y + cellBotV * wb.h, state.maskQuadrilateral)
                const cellBR = getPointAtUV(wb.x + cellRightU * wb.w, wb.y + cellBotV * wb.h, state.maskQuadrilateral)

                // Coons patch using cell boundaries
                const topCurved = cellTopCP
                    ? getQuadBezier(cellTL, cellTopCP, cellTR, cellU)
                    : { x: cellTL.x * (1 - cellU) + cellTR.x * cellU, y: cellTL.y * (1 - cellU) + cellTR.y * cellU }
                const bottomCurved = cellBotCP
                    ? getQuadBezier(cellBL, cellBotCP, cellBR, cellU)
                    : { x: cellBL.x * (1 - cellU) + cellBR.x * cellU, y: cellBL.y * (1 - cellU) + cellBR.y * cellU }
                const leftCurved = cellLeftCP
                    ? getQuadBezier(cellTL, cellLeftCP, cellBL, cellV)
                    : { x: cellTL.x * (1 - cellV) + cellBL.x * cellV, y: cellTL.y * (1 - cellV) + cellBL.y * cellV }
                const rightCurved = cellRightCP
                    ? getQuadBezier(cellTR, cellRightCP, cellBR, cellV)
                    : { x: cellTR.x * (1 - cellV) + cellBR.x * cellV, y: cellTR.y * (1 - cellV) + cellBR.y * cellV }

                // Horizontal blend
                const hX = (1 - cellV) * topCurved.x + cellV * bottomCurved.x
                const hY = (1 - cellV) * topCurved.y + cellV * bottomCurved.y

                // Vertical blend
                const vX = (1 - cellU) * leftCurved.x + cellU * rightCurved.x
                const vY = (1 - cellU) * leftCurved.y + cellU * rightCurved.y

                // Bilinear corners
                const bX = (1 - cellU) * (1 - cellV) * cellTL.x + cellU * (1 - cellV) * cellTR.x
                    + (1 - cellU) * cellV * cellBL.x + cellU * cellV * cellBR.x
                const bY = (1 - cellU) * (1 - cellV) * cellTL.y + cellU * (1 - cellV) * cellTR.y
                    + (1 - cellU) * cellV * cellBL.y + cellU * cellV * cellBR.y

                // Coons patch = H + V - B
                return { x: hX + vX - bX, y: hY + vY - bY }
            }

            ctx.save()
            ctx.setLineDash([5 / state.scale, 5 / state.scale])
            ctx.strokeStyle = '#F59E0B'
            ctx.lineWidth = 2 / state.scale
            ctx.beginPath()

            // Sample each edge with curve interpolation
            const numSegments = 20
            const paX = state.printArea.x
            const paY = state.printArea.y
            const paW = state.printArea.w
            const paH = state.printArea.h

            // Top edge: from TL to TR
            for (let i = 0; i <= numSegments; i++) {
                const t = i / numSegments
                const pt = getWarpedPoint(paX + paW * t, paY)
                if (i === 0) ctx.moveTo(pt.x, pt.y)
                else ctx.lineTo(pt.x, pt.y)
            }

            // Right edge: from TR to BR
            for (let i = 1; i <= numSegments; i++) {
                const t = i / numSegments
                const pt = getWarpedPoint(paX + paW, paY + paH * t)
                ctx.lineTo(pt.x, pt.y)
            }

            // Bottom edge: from BR to BL
            for (let i = 1; i <= numSegments; i++) {
                const t = 1 - i / numSegments
                const pt = getWarpedPoint(paX + paW * t, paY + paH)
                ctx.lineTo(pt.x, pt.y)
            }

            // Left edge: from BL to TL
            for (let i = 1; i < numSegments; i++) {
                const t = 1 - i / numSegments
                const pt = getWarpedPoint(paX, paY + paH * t)
                ctx.lineTo(pt.x, pt.y)
            }

            ctx.closePath()
            ctx.stroke()
            ctx.restore()

            const handles = [pTL, pTR, pBR, pBL, { x: (pTL.x + pBR.x) / 2, y: (pTL.y + pBR.y) / 2 }]
            handles.forEach(h => {
                ctx.beginPath()
                ctx.fillStyle = '#F59E0B'
                ctx.arc(h.x, h.y, 6 / state.scale, 0, Math.PI * 2)
                ctx.fill()
                ctx.strokeStyle = 'white'
                ctx.lineWidth = 2 / state.scale
                ctx.stroke()
            })
        }

        // Collision Warning
        if (state.isCollisionActive) {
            const tempC = document.createElement('canvas')
            tempC.width = maskCanvas.width
            tempC.height = maskCanvas.height
            const tCtx = tempC.getContext('2d')
            tCtx.drawImage(maskCanvas, 0, 0)
            tCtx.globalCompositeOperation = 'source-in'
            tCtx.fillStyle = '#EF4444'
            tCtx.fillRect(0, 0, tempC.width, tempC.height)
            ctx.drawImage(tempC, 0, 0, state.img.naturalWidth, state.img.naturalHeight)
        }

        // Fold Exclusion Overlay (Red tint)
        if (state.activeTransformMode === 'warping' && state.activeWarpTool === 'eraser') {
            ctx.save()
            ctx.globalAlpha = 0.3
            ctx.drawImage(state.foldExclusionCanvas, 0, 0, state.img.naturalWidth, state.img.naturalHeight)

            // Draw Eraser Cursor
            if (state.lastDrawPos) {
                ctx.beginPath()
                ctx.arc(state.lastDrawPos.x, state.lastDrawPos.y, state.foldEraserSize / 2, 0, Math.PI * 2)
                ctx.strokeStyle = '#EF4444' // Red
                ctx.lineWidth = 3 / state.scale
                ctx.stroke()
            }
            ctx.restore()
        }

        ctx.restore()
    }

    // --- Transformation & Preview ---



    function generateConfig() {
        if (state.maskQuadrilateral.length !== 4) return null

        const normQuad = state.maskQuadrilateral.map(p => ({ x: p.x / state.img.naturalWidth, y: p.y / state.img.naturalHeight }))
        const normCPs = state.maskControlPoints.map(cp => cp ? { x: cp.x / state.img.naturalWidth, y: cp.y / state.img.naturalHeight } : null)
        const normWarp = state.warpVectors.map(v => ({
            start: { x: v.start.x / state.img.naturalWidth, y: v.start.y / state.img.naturalHeight },
            end: { x: v.end.x / state.img.naturalWidth, y: v.end.y / state.img.naturalHeight }
        }))

        const placement = sidebar.querySelector('input[name="image_placement_mode"]:checked')?.value || 'auto'
        const vAlign = sidebar.querySelector('input[name="vertical_alignment"]:checked')?.value || 'center'
        const hAlign = sidebar.querySelector('input[name="horizontal_alignment"]:checked')?.value || 'center'
        const dispScale = parseInt(sidebar.querySelector('#displacement-strength')?.value || 0, 10)
        const enableSample = sidebar.querySelector('#enable_sample_image')?.checked
        const sampleFile = sidebar.querySelector('#sample_image')?.files[0]

        const hasBend = state.maskControlPoints.some(cp => cp !== null)
        const type = hasBend ? 'bend' : 'perspective'

        let transformConfig = {
            type,
            placement,
            verticalAlign: vAlign,
            horizontalAlign: hAlign,
            printArea: state.printArea,
            warpVectors: normWarp,
            displacementScale: dispScale,
            warpVectors: normWarp,
            displacementScale: dispScale,
            foldExclusionMask: state.foldExclusionCanvas ? state.foldExclusionCanvas.toDataURL() : null,
            productColor: state.productColor
        }

        if (type === 'bend') {
            transformConfig.bendConfig = { points: normQuad, controlPoints: normCPs }
        } else {
            transformConfig.targetPoints = normQuad.reduce((acc, p) => [...acc, p.x, p.y], [])
        }

        const config = {
            mask: {
                type: 'polygon',
                points: normQuad,
                controlPoints: normCPs,
                edgeSoftness: state.edgeSoftness
            },
            transform: transformConfig,
            sampleImage: enableSample ? { enabled: true, fileName: sampleFile ? sampleFile.name : null } : { enabled: false }
        }

        const json = JSON.stringify(config, null, 2)
        if (onConfigChange) onConfigChange(json)
        return json
    }

    // --- Event Listeners ---

    // Tabs
    elements.clippingTab.onclick = () => switchMode('clipping')
    elements.transformTab.onclick = (e) => {
        if (isMaskEmpty()) {
            ui.showToast('Please define a clipping mask first.', 'warning', 3000, { x: e.clientX, y: e.clientY })
            return
        }
        switchMode('transform')
    }

    // Layer Management
    if (elements.addLayerBtn) elements.addLayerBtn.onclick = addLayer
    if (elements.removeLayerBtn) elements.removeLayerBtn.onclick = (e) => removeLayer(e)

    // Initial Render
    renderLayerList()
    // Load Layer 0 (ensure state matches)
    loadLayerToState(0)

    // Clipping Tools
    sidebar.querySelectorAll('[data-op]').forEach(btn => {
        btn.onclick = () => {
            state.drawMode = btn.dataset.op
            sidebar.querySelectorAll('[data-op]').forEach(b => {
                const active = b.dataset.op === state.drawMode
                b.className = `flex-1 flex items-center justify-center py-2 px-3 rounded-lg border transition-all ${active ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300 text-gray-600'}`
            })
        }
    })

    sidebar.querySelectorAll('[data-tool]').forEach(btn => {
        btn.onclick = () => {
            state.drawingTool = btn.dataset.tool
            sidebar.querySelectorAll('[data-tool]').forEach(b => {
                const active = b.dataset.tool === state.drawingTool
                b.className = `flex flex-col items-center justify-center p-2 rounded-lg border transition-all ${active ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300 text-gray-600'}`
            })
            sidebar.querySelector('#brush-size-section').classList.toggle('hidden', state.drawingTool !== 'brush')
            sidebar.querySelector('#threshold-section').classList.toggle('hidden', state.drawingTool !== 'fill')
        }
    })

    sidebar.querySelector('#brush-size').oninput = (e) => {
        state.brushSize = parseInt(e.target.value)
        sidebar.querySelector('#brush-size-val').textContent = `${state.brushSize}px`
    }
    sidebar.querySelector('#threshold').oninput = (e) => {
        state.threshold = parseInt(e.target.value)
        sidebar.querySelector('#threshold-val').textContent = state.threshold
    }
    sidebar.querySelector('#edge-softness').oninput = (e) => {
        state.edgeSoftness = parseFloat(e.target.value)
        sidebar.querySelector('#softness-val').textContent = `${state.edgeSoftness}px`
    }
    sidebar.querySelector('#edge-softness').onchange = () => {
        saveEditorState()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
    }
    elements.clearBtn.onclick = async () => {
        if (await showConfirm('Are you sure you want to clear the mask?', 'Clear Mask', 'Clear')) {
            maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height)
            saveEditorState()
            draw()
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
        }
    }

    elements.restoreDefaultBtn.onclick = async () => {
        const currentLayer = state.layers[state.activeLayerIndex]
        if (!currentLayer || !currentLayer.originalMaskImageUrl) return

        if (await showConfirm('Restore the auto-generated mask? This will replace your current mask.', 'Restore Default', 'Restore')) {
            const img = new Image()
            img.crossOrigin = 'anonymous'
            img.onload = () => {
                maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height)
                maskCtx.drawImage(img, 0, 0, maskCanvas.width, maskCanvas.height)
                saveEditorState()
                draw()
                needsPerspectiveUpdate = true
                requestAnimationFrame(updateTransform)
            }
            img.onerror = () => {
                console.error('Failed to load original mask image')
                ui.showToast('Failed to load original mask', 'error')
            }
            img.src = currentLayer.originalMaskImageUrl
        }
    }

    // --- Split Selection Functions ---
    function activateSplitSelection() {
        state.splitSelectionActive = true
        state.splitSelectionPoints = []
        state.splitSelectionComplete = false
        state.splitSelectionWarpCPs = []
        state.splitSelectedCorner = null
        state.splitSelectedWarpCP = null

        // Update UI
        elements.splitSelectionBtn.classList.add('bg-primary-50', 'border-primary-500', 'text-primary-700')
        elements.splitSelectionBtn.classList.remove('border-gray-200', 'text-gray-700')
        elements.splitInstructions.classList.remove('hidden')
        elements.splitActionsContainer.classList.add('hidden')

        draw()
    }

    function cancelSplitSelection() {
        state.splitSelectionActive = false
        state.splitSelectionPoints = []
        state.splitSelectionComplete = false
        state.splitSelectionWarpCPs = []
        state.splitSelectedCorner = null
        state.splitSelectedWarpCP = null

        // Update UI
        elements.splitSelectionBtn.classList.remove('bg-primary-50', 'border-primary-500', 'text-primary-700')
        elements.splitSelectionBtn.classList.add('border-gray-200', 'text-gray-700')
        elements.splitInstructions.classList.add('hidden')
        elements.splitActionsContainer.classList.add('hidden')

        draw()
    }

    function completeSplitSelection() {
        if (state.splitSelectionPoints.length < 3) {
            ui.showToast('Need at least 3 points to create a selection', 'warning')
            return
        }

        state.splitSelectionComplete = true
        state.splitSelectionActive = false
        // Initialize control points array with nulls (one per edge)
        state.splitSelectionWarpCPs = state.splitSelectionPoints.map(() => null)

        // Update UI
        elements.splitSelectionBtn.classList.remove('bg-primary-50', 'border-primary-500', 'text-primary-700')
        elements.splitSelectionBtn.classList.add('border-gray-200', 'text-gray-700')
        elements.splitInstructions.classList.add('hidden')
        elements.splitActionsContainer.classList.remove('hidden')

        draw()
    }

    async function performSplitToNewLayer() {
        if (!state.splitSelectionComplete || state.splitSelectionPoints.length < 3) {
            ui.showToast('No valid selection to split', 'warning')
            return
        }

        const points = state.splitSelectionPoints
        const controlPoints = state.splitSelectionWarpCPs

        // Extract the selected region to a new canvas
        const extractedCanvas = extractWarpedPolygon(points, controlPoints, maskCanvas)

        // Cut the region from the current mask
        cutWarpedPolygon(points, controlPoints, maskCtx)

        // Save state before adding layer
        syncStateToLayer(state.activeLayerIndex)

        // Create new layer with extracted mask
        const newIndex = state.layers.length
        const newLayer = initLayerObject({ id: `split-${Date.now()}` }, newIndex)
        newLayer.name = `Layer ${newIndex + 1} (Split)`

        // Resize and copy extracted mask
        newLayer.maskCanvas.width = extractedCanvas.width
        newLayer.maskCanvas.height = extractedCanvas.height
        newLayer.maskCtx.drawImage(extractedCanvas, 0, 0)

        state.layers.push(newLayer)

        // Clear split selection state
        cancelSplitSelection()

        // Save current layer state and redraw
        saveEditorState()
        draw()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)

        // Update layer list
        renderLayerList()

        ui.showToast(`Selection split to Layer ${newIndex + 1}`, 'info')
    }

    // Split Selection Event Listeners
    elements.splitSelectionBtn.onclick = () => {
        if (state.splitSelectionActive) {
            cancelSplitSelection()
        } else if (state.splitSelectionComplete) {
            // Already have a complete selection, toggle to edit it
            cancelSplitSelection()
        } else {
            if (isMaskEmpty()) {
                ui.showToast('Please create a mask first before splitting', 'warning')
                return
            }
            activateSplitSelection()
        }
    }

    elements.splitToLayerBtn.onclick = () => performSplitToNewLayer()
    elements.cancelSplitBtn.onclick = () => cancelSplitSelection()

    // Transform Tools
    elements.perspectiveBtn.onclick = () => setActiveTransformMode('perspective')
    elements.warpingBtn.onclick = () => setActiveTransformMode('warping')
    elements.printAreaBtn.onclick = () => setActiveTransformMode('printArea')

    // Sample Image Listeners
    elements.sampleToggle.onchange = () => {
        elements.sampleControls.classList.toggle('hidden', !elements.sampleToggle.checked)
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
        saveEditorState()
    }

    elements.sampleInput.onchange = (e) => {
        const file = e.target.files[0]
        if (file) {
            const reader = new FileReader()
            reader.onload = (evt) => {
                const img = new Image()
                img.onload = () => {
                    state.sampleImage = img
                    needsPerspectiveUpdate = true
                    requestAnimationFrame(updateTransform)
                    saveEditorState()
                }
                img.src = evt.target.result
            }
            reader.readAsDataURL(file)
        } else {
            state.sampleImage = null
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveEditorState()
        }
    }

    elements.resetTransformBtn.onclick = () => {
        const res = fitTransformToMask(
            maskCanvas,
            maskCtx,
            state.maskQuadrilateral,
            state.maskControlPoints,
            true,
            { tags: mockup?.tags || [] }
        )
        state.maskQuadrilateral = res.quad
        state.maskControlPoints = res.cps
        state.isCollisionActive = false
        showConstraintWarning(false)
        draw()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
    }

    // AABB (Rectangular Box) button - forces simple non-rotated bounding box
    elements.aabbTransformBtn.onclick = () => {
        const res = fitTransformToMask(
            maskCanvas,
            maskCtx,
            state.maskQuadrilateral,
            state.maskControlPoints,
            true,
            { mode: 'aabb' }
        )
        state.maskQuadrilateral = res.quad
        state.maskControlPoints = res.cps
        state.isCollisionActive = false
        showConstraintWarning(false)
        draw()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
    }

    elements.resetEdgesBtn.onclick = () => {
        state.maskControlPoints = [null, null, null, null]
        state.warpBox = { x: 0, y: 0, w: 1, h: 1 } // Reset to full size
        state.warpBoxSplits = [] // Clear all splits
        state.splitMode = false
        state.splitPreview = null
        draw()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
        saveEditorState()
    }

    // Split Box button - toggles split mode
    elements.splitBtn.onclick = () => {
        state.splitMode = !state.splitMode
        state.splitPreview = null
        // Update button styling
        if (state.splitMode) {
            elements.splitBtn.classList.add('bg-primary-100', 'border-primary-500', 'text-primary-700')
            elements.splitBtn.classList.remove('bg-gray-100', 'border-gray-200', 'text-gray-700')
        } else {
            elements.splitBtn.classList.remove('bg-primary-100', 'border-primary-500', 'text-primary-700')
            elements.splitBtn.classList.add('bg-gray-100', 'border-gray-200', 'text-gray-700')
        }
        draw()
    }

    // Split Box button for Perspective mode - toggles perspective split mode
    elements.splitPerspectiveBtn.onclick = () => {
        state.perspectiveSplitMode = !state.perspectiveSplitMode
        state.perspectiveSplitPreview = null
        // Update button styling
        if (state.perspectiveSplitMode) {
            elements.splitPerspectiveBtn.classList.add('bg-primary-100', 'border-primary-500', 'text-primary-700')
            elements.splitPerspectiveBtn.classList.remove('bg-gray-100', 'border-gray-200', 'text-gray-700')
        } else {
            elements.splitPerspectiveBtn.classList.remove('bg-primary-100', 'border-primary-500', 'text-primary-700')
            elements.splitPerspectiveBtn.classList.add('bg-gray-100', 'border-gray-200', 'text-gray-700')
        }
        draw()
    }

    // Reset Cells button - clears perspectiveCells and restores original quad
    elements.resetCellsBtn.onclick = () => {
        state.perspectiveCells = null
        state.selectedCellCorner = null
        draw()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
        saveEditorState()
    }

    elements.resetPrintAreaBtn.onclick = () => {
        const res = fitPrintAreaToMask(maskCtx, maskCanvas.width, maskCanvas.height, state.maskQuadrilateral)
        state.printArea = res
        draw()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
        saveEditorState()
    }

    sidebar.querySelectorAll('[data-warp-tool]').forEach(btn => {
        btn.onclick = () => {
            if (btn.dataset.warpTool === 'reset_fold') {
                const ctx = state.foldExclusionCanvas.getContext('2d')
                ctx.clearRect(0, 0, state.foldExclusionCanvas.width, state.foldExclusionCanvas.height)

                // Reset slider
                const slider = sidebar.querySelector('#displacement-strength')
                if (slider) {
                    slider.value = 0
                    if (elements.displacementVal) elements.displacementVal.textContent = '0'
                }

                saveEditorState()
                needsPerspectiveUpdate = true
                requestAnimationFrame(updateTransform)
                draw()
                return
            }

            state.activeWarpTool = state.activeWarpTool === btn.dataset.warpTool ? null : btn.dataset.warpTool
            sidebar.querySelectorAll('[data-warp-tool]').forEach(b => {
                if (b.dataset.warpTool === 'reset_fold') return
                b.className = `flex-1 py-1.5 px-2 text-xs font-medium rounded border transition-colors ${b.dataset.warpTool === state.activeWarpTool ? 'bg-primary-50 border-primary-500 text-primary-700' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`
            })

            elements.eraserSizeSection.classList.toggle('hidden', state.activeWarpTool !== 'eraser')
            draw()
        }
    })

    elements.eraserSizeInput.oninput = (e) => {
        state.foldEraserSize = parseInt(e.target.value)
        elements.eraserSizeVal.textContent = `${state.foldEraserSize}px`
        draw()
    }

    if (elements.displacementVal) {
        const slider = sidebar.querySelector('#displacement-strength')
        slider.oninput = (e) => {
            elements.displacementVal.textContent = e.target.value
        }
        slider.onchange = () => {
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveEditorState()
        }
    }

    // Product Color Listeners
    if (elements.productColorInput) {
        elements.productColorInput.oninput = (e) => {
            state.productColor = e.target.value
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
        }
        elements.productColorInput.onchange = () => {
            saveEditorState()
        }
        elements.resetColorBtn.onclick = () => {
            state.productColor = '#c36dbe'
            elements.productColorInput.value = '#c36dbe'
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveEditorState()
        }
    }

    // Placement & Alignment Listeners
    sidebar.querySelectorAll('input[name="image_placement_mode"]').forEach(radio => {
        radio.onchange = () => {
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveEditorState()
        }
    })

    sidebar.querySelectorAll('input[name="vertical_alignment"]').forEach(radio => {
        radio.onchange = () => {
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveEditorState()
        }
    })

    sidebar.querySelectorAll('input[name="horizontal_alignment"]').forEach(radio => {
        radio.onchange = () => {
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
            saveEditorState()
        }
    })

    // --- Canvas Interaction ---

    function getMousePos(e) {
        const rect = canvas.getBoundingClientRect()
        return {
            x: (e.clientX - rect.left - state.offset.x) / state.scale,
            y: (e.clientY - rect.top - state.offset.y) / state.scale
        }
    }

    canvas.addEventListener('mousedown', (e) => {
        if (e.button === 1 || state.isSpacePressed) {
            state.isPanning = true
            state.startPan = { x: e.clientX - state.offset.x, y: e.clientY - state.offset.y }
            canvas.style.cursor = 'grabbing'
            return
        }

        const { x, y } = getMousePos(e)

        if (state.mode === 'clipping') {
            // Handle split selection first (priority over regular tools)
            if (state.splitSelectionActive) {
                // Adding points to polygon
                if (state.splitSelectionPoints.length > 2) {
                    const start = state.splitSelectionPoints[0]
                    const dist = Math.sqrt((x - start.x) ** 2 + (y - start.y) ** 2)
                    if (dist < 15 / state.scale) {
                        // Close polygon
                        completeSplitSelection()
                        return
                    }
                }
                state.splitSelectionPoints.push({ x, y })
                draw()
                return
            }

            if (state.splitSelectionComplete) {
                const points = state.splitSelectionPoints
                const controlPoints = state.splitSelectionWarpCPs

                // Check if clicking on a corner handle
                for (let i = 0; i < points.length; i++) {
                    const dist = Math.sqrt((x - points[i].x) ** 2 + (y - points[i].y) ** 2)
                    if (dist < 10 / state.scale) {
                        state.splitSelectedCorner = i
                        canvas.style.cursor = 'grabbing'
                        return
                    }
                }

                // Check if clicking on a warp control point (edge midpoint)
                for (let i = 0; i < points.length; i++) {
                    const nextIndex = (i + 1) % points.length
                    const cp = controlPoints[i]
                    const midX = cp ? cp.x : (points[i].x + points[nextIndex].x) / 2
                    const midY = cp ? cp.y : (points[i].y + points[nextIndex].y) / 2

                    const dist = Math.sqrt((x - midX) ** 2 + (y - midY) ** 2)
                    if (dist < 10 / state.scale) {
                        // Initialize control point if not set
                        if (!controlPoints[i]) {
                            state.splitSelectionWarpCPs[i] = { x: midX, y: midY }
                        }
                        state.splitSelectedWarpCP = i
                        canvas.style.cursor = 'grabbing'
                        return
                    }
                }
            }

            state.isDrawing = true
            state.lastDrawPos = { x, y }
            if (state.drawingTool === 'rect' || state.drawingTool === 'circle') {
                state.shapeStartPos = { x, y }
            } else if (state.drawingTool === 'poly') {
                if (state.polyPoints.length > 2) {
                    const start = state.polyPoints[0]
                    const dist = Math.sqrt((x - start.x) ** 2 + (y - start.y) ** 2)
                    if (dist < 10 / state.scale) {
                        drawPoly(state.polyPoints, false, maskCtx, { drawMode: state.drawMode })
                        state.polyPoints = []
                        saveEditorState()
                        needsPerspectiveUpdate = true
                        requestAnimationFrame(updateTransform)
                        draw()
                        return
                    }
                }
                state.polyPoints.push({ x, y })
                draw()
            } else if (state.drawingTool === 'fill') {
                handleFloodFill(x, y, state.img, maskCtx, maskCanvas, { threshold: state.threshold, drawMode: state.drawMode }, { saveState: saveEditorState, draw })
            } else {
                drawOnMask(x, y, maskCtx, { drawMode: state.drawMode, brushSize: state.brushSize })
                draw()
            }
        } else if (state.mode === 'transform') {
            if (state.activeTransformMode === 'warping') {
                // Check Warp Box CORNER handles for resize (not edge midpoints)
                if (state.warpBox && state.maskQuadrilateral.length === 4) {
                    const wb = state.warpBox
                    const wbTL = getPointAtUV(wb.x, wb.y, state.maskQuadrilateral)
                    const wbTR = getPointAtUV(wb.x + wb.w, wb.y, state.maskQuadrilateral)
                    const wbBR = getPointAtUV(wb.x + wb.w, wb.y + wb.h, state.maskQuadrilateral)
                    const wbBL = getPointAtUV(wb.x, wb.y + wb.h, state.maskQuadrilateral)

                    // Only corner handles for resize - edge midpoints are for bending (handled below)
                    const cornerHandles = [
                        { pos: wbTL, id: 'tl' },
                        { pos: wbTR, id: 'tr' },
                        { pos: wbBR, id: 'br' },
                        { pos: wbBL, id: 'bl' }
                    ]

                    for (const h of cornerHandles) {
                        if (Math.sqrt((x - h.pos.x) ** 2 + (y - h.pos.y) ** 2) < 12 / state.scale) {
                            state.selectedWarpBoxHandle = h.id
                            canvas.style.cursor = 'grabbing'
                            return
                        }
                    }

                    // Check split line handles for dragging
                    if (state.warpBoxSplits && state.warpBoxSplits.length > 0) {
                        for (let idx = 0; idx < state.warpBoxSplits.length; idx++) {
                            const split = state.warpBoxSplits[idx]
                            const extStart = split.extentStart !== undefined ? split.extentStart : 0
                            const extEnd = split.extentEnd !== undefined ? split.extentEnd : 1

                            let start, end
                            if (split.axis === 'h') {
                                const lineV = wb.y + split.position * wb.h
                                const startU = wb.x + extStart * wb.w
                                const endU = wb.x + extEnd * wb.w
                                start = getPointAtUV(startU, lineV, state.maskQuadrilateral)
                                end = getPointAtUV(endU, lineV, state.maskQuadrilateral)
                            } else {
                                const lineU = wb.x + split.position * wb.w
                                const startV = wb.y + extStart * wb.h
                                const endV = wb.y + extEnd * wb.h
                                start = getPointAtUV(lineU, startV, state.maskQuadrilateral)
                                end = getPointAtUV(lineU, endV, state.maskQuadrilateral)
                            }

                            const midX = split.controlPoint ? split.controlPoint.x : (start.x + end.x) / 2
                            const midY = split.controlPoint ? split.controlPoint.y : (start.y + end.y) / 2

                            if (Math.sqrt((x - midX) ** 2 + (y - midY) ** 2) < 10 / state.scale) {
                                state.selectedSplitHandle = idx
                                if (!split.controlPoint) {
                                    split.controlPoint = { x: midX, y: midY }
                                }
                                canvas.style.cursor = 'grabbing'
                                draw()
                                return
                            }
                        }
                    }

                    // Handle split mode - click on edge to split
                    if (state.splitMode && state.splitPreview) {
                        const sp = state.splitPreview

                        // Determine split axis based on which edge was clicked
                        // Clicking left/right edge or vsplit → horizontal split (divides top/bottom)
                        // Clicking top/bottom edge or hsplit → vertical split (divides left/right)
                        let axis
                        if (sp.edge === 'left' || sp.edge === 'right' || sp.edge === 'vsplit') {
                            axis = 'h' // Horizontal split (perpendicular to vertical edges/splits)
                        } else {
                            axis = 'v' // Vertical split (perpendicular to horizontal edges/splits)
                        }

                        // Calculate extent based on source edge and targetPosition
                        let extentStart, extentEnd
                        if (axis === 'h') {
                            // Horizontal split - extentStart/End are U positions (0-1)
                            if (sp.edge === 'left') {
                                extentStart = 0
                                extentEnd = sp.targetPosition !== null ? sp.targetPosition : 1
                            } else if (sp.edge === 'right') {
                                extentStart = sp.targetPosition !== null ? sp.targetPosition : 0
                                extentEnd = 1
                            } else if (sp.edge === 'vsplit') {
                                // Clicking a vertical split - extend from that split to right edge
                                extentStart = sp.targetPosition !== null ? sp.targetPosition : 0.5
                                extentEnd = 1
                            } else {
                                extentStart = 0
                                extentEnd = 1
                            }
                        } else {
                            // Vertical split - extentStart/End are V positions (0-1)
                            if (sp.edge === 'top') {
                                extentStart = 0
                                extentEnd = sp.targetPosition !== null ? sp.targetPosition : 1
                            } else if (sp.edge === 'bottom') {
                                extentStart = sp.targetPosition !== null ? sp.targetPosition : 0
                                extentEnd = 1
                            } else if (sp.edge === 'hsplit') {
                                // Clicking a horizontal split - extend from that split to bottom edge
                                extentStart = sp.targetPosition !== null ? sp.targetPosition : 0.5
                                extentEnd = 1
                            } else {
                                extentStart = 0
                                extentEnd = 1
                            }
                        }

                        // Add the split with extent
                        state.warpBoxSplits.push({
                            axis: axis,
                            position: sp.position,
                            extentStart: extentStart,
                            extentEnd: extentEnd,
                            controlPoint: null
                        })

                        // Clear outer edge control points for the split direction
                        if (axis === 'h') {
                            // Horizontal split - clear left and right edge control points
                            state.maskControlPoints[1] = null // Right edge
                            state.maskControlPoints[3] = null // Left edge
                        } else {
                            // Vertical split - clear top and bottom edge control points
                            state.maskControlPoints[0] = null // Top edge
                            state.maskControlPoints[2] = null // Bottom edge
                        }

                        // Exit split mode
                        state.splitMode = false
                        state.splitPreview = null
                        elements.splitBtn.classList.remove('bg-primary-100', 'border-primary-500', 'text-primary-700')
                        elements.splitBtn.classList.add('bg-gray-100', 'border-gray-200', 'text-gray-700')

                        draw()
                        needsPerspectiveUpdate = true
                        requestAnimationFrame(updateTransform)
                        saveEditorState()
                        return
                    }
                }

                // Check Control Points
                state.draggedControlPoint = null

                // Get warp box corners for control point edge midpoints
                const wb = state.warpBox
                const wbCorners = wb ? [
                    getPointAtUV(wb.x, wb.y, state.maskQuadrilateral),           // TL
                    getPointAtUV(wb.x + wb.w, wb.y, state.maskQuadrilateral),    // TR
                    getPointAtUV(wb.x + wb.w, wb.y + wb.h, state.maskQuadrilateral), // BR
                    getPointAtUV(wb.x, wb.y + wb.h, state.maskQuadrilateral)     // BL
                ] : state.maskQuadrilateral

                for (let i = 0; i < 4; i++) {
                    const cp = state.maskControlPoints[i]
                    if (cp) {
                        if (Math.sqrt((x - cp.x) ** 2 + (y - cp.y) ** 2) < 10 / state.scale) {
                            state.draggedControlPoint = i
                            canvas.style.cursor = 'grabbing'
                            return
                        }
                    } else {
                        // Edge pairs must match transform engine: 0=top(TL→TR), 1=right(TR→BR), 2=bottom(BL→BR), 3=left(TL→BL)
                        let p1, p2
                        switch (i) {
                            case 0: p1 = wbCorners[0]; p2 = wbCorners[1]; break // TL → TR
                            case 1: p1 = wbCorners[1]; p2 = wbCorners[2]; break // TR → BR
                            case 2: p1 = wbCorners[3]; p2 = wbCorners[2]; break // BL → BR
                            case 3: p1 = wbCorners[0]; p2 = wbCorners[3]; break // TL → BL
                        }
                        const midX = (p1.x + p2.x) / 2
                        const midY = (p1.y + p2.y) / 2
                        if (Math.sqrt((x - midX) ** 2 + (y - midY) ** 2) < 10 / state.scale) {
                            state.maskControlPoints[i] = { x: midX, y: midY }
                            state.draggedControlPoint = i
                            canvas.style.cursor = 'grabbing'
                            draw()
                            return
                        }
                    }
                }

                if (state.activeWarpTool === 'add') {
                    state.isWarping = true
                    state.warpVectors.push({ start: { x, y }, end: { x, y } })
                } else if (state.activeWarpTool === 'remove') {
                    const hitDist = 10 / state.scale
                    const index = state.warpVectors.findIndex(v => {
                        const dStart = Math.sqrt((v.start.x - x) ** 2 + (v.start.y - y) ** 2)
                        const dEnd = Math.sqrt((v.end.x - x) ** 2 + (v.end.y - y) ** 2)
                        return dStart < hitDist || dEnd < hitDist
                    })
                    if (index !== -1) {
                        state.warpVectors.splice(index, 1)
                        draw()
                        needsPerspectiveUpdate = true
                        requestAnimationFrame(updateTransform)
                        saveEditorState()
                    }
                } else if (state.activeWarpTool === 'eraser') {
                    state.isWarping = true
                    const ctx = state.foldExclusionCanvas.getContext('2d')
                    ctx.fillStyle = '#FF0000'
                    ctx.beginPath()
                    ctx.arc(x, y, state.foldEraserSize / 2, 0, Math.PI * 2)
                    ctx.fill()
                    draw()
                }
                return
            }

            if (state.activeTransformMode === 'printArea' && state.printArea) {
                // Handle Print Area Handles
                const pa = state.printArea
                const pTL = getPointAtUV(pa.x, pa.y, state.maskQuadrilateral)
                const pTR = getPointAtUV(pa.x + pa.w, pa.y, state.maskQuadrilateral)
                const pBR = getPointAtUV(pa.x + pa.w, pa.y + pa.h, state.maskQuadrilateral)
                const pBL = getPointAtUV(pa.x, pa.y + pa.h, state.maskQuadrilateral)
                const pCenter = { x: (pTL.x + pBR.x) / 2, y: (pTL.y + pBR.y) / 2 }

                const handles = [
                    { x: pTL.x, y: pTL.y, id: 'tl' },
                    { x: pTR.x, y: pTR.y, id: 'tr' },
                    { x: pBR.x, y: pBR.y, id: 'br' },
                    { x: pBL.x, y: pBL.y, id: 'bl' },
                    { x: pCenter.x, y: pCenter.y, id: 'center' }
                ]

                const hitDist = 10 / state.scale
                for (const h of handles) {
                    if (Math.sqrt((h.x - x) ** 2 + (h.y - y) ** 2) < hitDist) {
                        state.selectedPrintAreaHandle = h.id
                        return
                    }
                }
                return
            }

            if (state.activeTransformMode === 'perspective') {
                // Handle perspective split mode - click to create split (cells)
                if (state.perspectiveSplitMode && state.perspectiveSplitPreview) {
                    const sp = state.perspectiveSplitPreview
                    const quad = state.maskQuadrilateral
                    const pos = sp.position

                    // Initialize cells if not yet done
                    if (!state.perspectiveCells || state.perspectiveCells.length === 0) {
                        state.perspectiveCells = [{
                            corners: [
                                { ...quad[0] }, // TL
                                { ...quad[1] }, // TR
                                { ...quad[2] }, // BR
                                { ...quad[3] }  // BL
                            ],
                            uv: { uStart: 0, uEnd: 1, vStart: 0, vEnd: 1 }
                        }]
                    }

                    // Find which cell contains the click point
                    // Helper function to check if point is inside a quadrilateral
                    function isPointInQuad(px, py, corners) {
                        // Cross product method for convex quad
                        let sign = null
                        for (let i = 0; i < 4; i++) {
                            const c1 = corners[i]
                            const c2 = corners[(i + 1) % 4]
                            const cross = (c2.x - c1.x) * (py - c1.y) - (c2.y - c1.y) * (px - c1.x)
                            if (sign === null) sign = cross >= 0
                            else if ((cross >= 0) !== sign) return false
                        }
                        return true
                    }

                    // Use cellIndex from preview if available (after first split)
                    // Otherwise default to first cell (which should be the only cell on first split)
                    const cellToSplitIdx = sp.cellIndex !== undefined ? sp.cellIndex : 0

                    const cellToSplit = state.perspectiveCells[cellToSplitIdx]
                    const c = cellToSplit.corners // [TL, TR, BR, BL]
                    const parentUV = cellToSplit.uv

                    let newCells = []

                    if (sp.edge === 'left' || sp.edge === 'right') {
                        // Horizontal split - creates TOP and BOTTOM cells
                        // Calculate split line points (interpolated at V=pos within this cell)
                        const splitLeft = {
                            x: c[0].x * (1 - pos) + c[3].x * pos,
                            y: c[0].y * (1 - pos) + c[3].y * pos
                        }
                        const splitRight = {
                            x: c[1].x * (1 - pos) + c[2].x * pos,
                            y: c[1].y * (1 - pos) + c[2].y * pos
                        }

                        // Calculate new UV bounds relative to parent
                        const vSplit = parentUV.vStart + (parentUV.vEnd - parentUV.vStart) * pos

                        // Top cell: TL, TR, splitRight, splitLeft
                        const topCell = {
                            corners: [
                                { ...c[0] },
                                { ...c[1] },
                                { ...splitRight },
                                { ...splitLeft }
                            ],
                            uv: { uStart: parentUV.uStart, uEnd: parentUV.uEnd, vStart: parentUV.vStart, vEnd: vSplit }
                        }

                        // Bottom cell: splitLeft, splitRight, BR, BL
                        const bottomCell = {
                            corners: [
                                { ...splitLeft },
                                { ...splitRight },
                                { ...c[2] },
                                { ...c[3] }
                            ],
                            uv: { uStart: parentUV.uStart, uEnd: parentUV.uEnd, vStart: vSplit, vEnd: parentUV.vEnd }
                        }

                        newCells = [topCell, bottomCell]
                    } else {
                        // Vertical split - creates LEFT and RIGHT cells
                        // Calculate split line points (interpolated at U=pos within this cell)
                        const splitTop = {
                            x: c[0].x * (1 - pos) + c[1].x * pos,
                            y: c[0].y * (1 - pos) + c[1].y * pos
                        }
                        const splitBottom = {
                            x: c[3].x * (1 - pos) + c[2].x * pos,
                            y: c[3].y * (1 - pos) + c[2].y * pos
                        }

                        // Calculate new UV bounds relative to parent
                        const uSplit = parentUV.uStart + (parentUV.uEnd - parentUV.uStart) * pos

                        // Left cell: TL, splitTop, splitBottom, BL
                        const leftCell = {
                            corners: [
                                { ...c[0] },
                                { ...splitTop },
                                { ...splitBottom },
                                { ...c[3] }
                            ],
                            uv: { uStart: parentUV.uStart, uEnd: uSplit, vStart: parentUV.vStart, vEnd: parentUV.vEnd }
                        }

                        // Right cell: splitTop, TR, BR, splitBottom
                        const rightCell = {
                            corners: [
                                { ...splitTop },
                                { ...c[1] },
                                { ...c[2] },
                                { ...splitBottom }
                            ],
                            uv: { uStart: uSplit, uEnd: parentUV.uEnd, vStart: parentUV.vStart, vEnd: parentUV.vEnd }
                        }

                        newCells = [leftCell, rightCell]
                    }

                    // Replace the split cell with the two new cells (keeping other cells)
                    state.perspectiveCells = [
                        ...state.perspectiveCells.slice(0, cellToSplitIdx),
                        ...newCells,
                        ...state.perspectiveCells.slice(cellToSplitIdx + 1)
                    ]

                    // Exit split mode
                    state.perspectiveSplitMode = false
                    state.perspectiveSplitPreview = null
                    elements.splitPerspectiveBtn.classList.remove('bg-primary-100', 'border-primary-500', 'text-primary-700')
                    elements.splitPerspectiveBtn.classList.add('bg-gray-100', 'border-gray-200', 'text-gray-700')

                    draw()
                    needsPerspectiveUpdate = true
                    requestAnimationFrame(updateTransform)
                    saveEditorState()
                    return
                }

                // Handle dragging cell corners
                if (state.perspectiveCells && state.perspectiveCells.length > 0) {
                    const hitDist = 12 / state.scale
                    for (let cellIdx = 0; cellIdx < state.perspectiveCells.length; cellIdx++) {
                        const cell = state.perspectiveCells[cellIdx]
                        for (let cornerIdx = 0; cornerIdx < 4; cornerIdx++) {
                            const corner = cell.corners[cornerIdx]
                            if (Math.sqrt((x - corner.x) ** 2 + (y - corner.y) ** 2) < hitDist) {
                                state.selectedCellCorner = { cellIndex: cellIdx, cornerIndex: cornerIdx }
                                canvas.style.cursor = 'grabbing'
                                return
                            }
                        }
                    }
                }
            }
        }

        // Standard perspective corner dragging (ONLY if no cells exist)
        if (!state.perspectiveCells || state.perspectiveCells.length === 0) {
            state.selectedPoint = null
            state.maskQuadrilateral.forEach((p, i) => {
                if (Math.sqrt((x - p.x) ** 2 + (y - p.y) ** 2) < 15 / state.scale) {
                    state.selectedPoint = i
                    canvas.style.cursor = 'grabbing'
                }
            })
        }
    })

    canvas.addEventListener('mousemove', (e) => {
        const { x, y } = getMousePos(e)
        state.lastDrawPos = { x, y } // Always update for cursor tracking

        if (state.isPanning) {
            state.offset.x = e.clientX - state.startPan.x
            state.offset.y = e.clientY - state.startPan.y
            draw()
            return
        }

        if (state.mode === 'clipping') {
            // Handle split selection corner/warp CP dragging
            if (state.splitSelectedCorner !== null) {
                state.splitSelectionPoints[state.splitSelectedCorner] = { x, y }
                draw()
                return
            }

            if (state.splitSelectedWarpCP !== null) {
                state.splitSelectionWarpCPs[state.splitSelectedWarpCP] = { x, y }
                draw()
                return
            }

            // Update cursor for split selection hover
            if (state.splitSelectionComplete) {
                draw() // Redraw to update hover states
            }

            if (state.isDrawing) {
                if (state.drawingTool === 'brush' || state.drawingTool === 'erase') {
                    drawOnMask(x, y, maskCtx, { drawMode: state.drawMode, brushSize: state.brushSize })
                    draw()
                } else {
                    draw()
                }
            }
            state.lastDrawPos = { x, y }
            if (!state.isDrawing) draw()
        } else if (state.mode === 'transform') {
            if (state.activeTransformMode === 'warping' && state.isWarping) {
                const v = state.warpVectors[state.warpVectors.length - 1]
                if (v) {
                    v.end = { x, y }
                    draw()
                } else if (state.activeWarpTool === 'eraser') {
                    const ctx = state.foldExclusionCanvas.getContext('2d')
                    ctx.fillStyle = '#FF0000'
                    ctx.beginPath()
                    ctx.arc(x, y, state.foldEraserSize / 2, 0, Math.PI * 2)
                    ctx.fill()
                    draw()
                }
            } else if (state.activeTransformMode === 'warping' && state.draggedControlPoint !== null) {
                state.maskControlPoints[state.draggedControlPoint] = { x, y }
                draw()
            } else if (state.activeTransformMode === 'warping' && state.selectedSplitHandle !== null) {
                // Drag split line control point
                const split = state.warpBoxSplits[state.selectedSplitHandle]
                if (split) {
                    split.controlPoint = { x, y }
                    draw()
                }
            } else if (state.activeTransformMode === 'warping' && state.splitMode) {
                // Detect edge hover for split preview (including existing splits as edges)
                const wb = state.warpBox || { x: 0, y: 0, w: 1, h: 1 }
                const { u, v } = getUVAtPoint(x, y, state.maskQuadrilateral)

                const edgeThreshold = 0.05
                let detectedEdge = null
                let position = 0
                let targetPosition = null // Position of target edge (split or opposite box edge)

                // Build list of all vertical split positions (for finding target from left/right edges)
                const hEdges = [
                    { type: 'box', pos: wb.x }, // Left
                    { type: 'box', pos: wb.x + wb.w }, // Right
                    ...state.warpBoxSplits.filter(s => s.axis === 'v').map(s => ({
                        type: 'split', pos: wb.x + s.position * wb.w
                    }))
                ].sort((a, b) => a.pos - b.pos)

                // Build list of all horizontal split positions (for finding target from top/bottom edges)
                const vEdges = [
                    { type: 'box', pos: wb.y }, // Top
                    { type: 'box', pos: wb.y + wb.h }, // Bottom
                    ...state.warpBoxSplits.filter(s => s.axis === 'h').map(s => ({
                        type: 'split', pos: wb.y + s.position * wb.h
                    }))
                ].sort((a, b) => a.pos - b.pos)

                // Check outer box edges and split lines
                // Left edge
                if (Math.abs(u - wb.x) < edgeThreshold * wb.w && v >= wb.y && v <= wb.y + wb.h) {
                    detectedEdge = 'left'
                    position = (v - wb.y) / wb.h
                    // Find nearest right edge (split or box)
                    const rightEdge = hEdges.find(e => e.pos > wb.x) || { pos: wb.x + wb.w }
                    targetPosition = (rightEdge.pos - wb.x) / wb.w
                }
                // Right edge
                else if (Math.abs(u - (wb.x + wb.w)) < edgeThreshold * wb.w && v >= wb.y && v <= wb.y + wb.h) {
                    detectedEdge = 'right'
                    position = (v - wb.y) / wb.h
                    // Find nearest left edge (split or box)
                    const leftEdge = [...hEdges].reverse().find(e => e.pos < wb.x + wb.w) || { pos: wb.x }
                    targetPosition = (leftEdge.pos - wb.x) / wb.w
                }
                // Top edge
                else if (Math.abs(v - wb.y) < edgeThreshold * wb.h && u >= wb.x && u <= wb.x + wb.w) {
                    detectedEdge = 'top'
                    position = (u - wb.x) / wb.w
                    // Find nearest bottom edge (split or box)
                    const bottomEdge = vEdges.find(e => e.pos > wb.y) || { pos: wb.y + wb.h }
                    targetPosition = (bottomEdge.pos - wb.y) / wb.h
                }
                // Bottom edge
                else if (Math.abs(v - (wb.y + wb.h)) < edgeThreshold * wb.h && u >= wb.x && u <= wb.x + wb.w) {
                    detectedEdge = 'bottom'
                    position = (u - wb.x) / wb.w
                    // Find nearest top edge (split or box)
                    const topEdge = [...vEdges].reverse().find(e => e.pos < wb.y + wb.h) || { pos: wb.y }
                    targetPosition = (topEdge.pos - wb.y) / wb.h
                }
                // Check existing split lines as edges
                else {
                    // Check horizontal splits (can be clicked to create vertical sub-splits)
                    for (const split of state.warpBoxSplits.filter(s => s.axis === 'h')) {
                        const splitV = wb.y + split.position * wb.h
                        if (Math.abs(v - splitV) < edgeThreshold * wb.h && u >= wb.x && u <= wb.x + wb.w) {
                            detectedEdge = 'hsplit'
                            position = (u - wb.x) / wb.w
                            targetPosition = split.position
                            break
                        }
                    }
                    // Check vertical splits
                    for (const split of state.warpBoxSplits.filter(s => s.axis === 'v')) {
                        const splitU = wb.x + split.position * wb.w
                        if (Math.abs(u - splitU) < edgeThreshold * wb.w && v >= wb.y && v <= wb.y + wb.h) {
                            detectedEdge = 'vsplit'
                            position = (v - wb.y) / wb.h
                            targetPosition = split.position
                            break
                        }
                    }
                }

                // Clamp position away from corners (allow very close to edge, just 2% minimum)
                position = Math.max(0.02, Math.min(0.98, position))

                if (detectedEdge) {
                    state.splitPreview = { edge: detectedEdge, position, targetPosition }
                    canvas.style.cursor = 'crosshair'
                } else {
                    state.splitPreview = null
                    canvas.style.cursor = 'default'
                }
                draw()
            } else if (state.activeTransformMode === 'warping' && state.selectedWarpBoxHandle && state.warpBox) {
                // Resize warp box (corners only - edges handled by control points)
                const { u, v } = getUVAtPoint(x, y, state.maskQuadrilateral)
                // Allow warp box to extend beyond 0-1 UV bounds
                const cu = u
                const cv = v
                const wb = state.warpBox
                const minSize = 0.05

                switch (state.selectedWarpBoxHandle) {
                    case 'tl':
                        const tlRight = wb.x + wb.w
                        const tlBottom = wb.y + wb.h
                        wb.x = Math.min(cu, tlRight - minSize)
                        wb.y = Math.min(cv, tlBottom - minSize)
                        wb.w = tlRight - wb.x
                        wb.h = tlBottom - wb.y
                        break
                    case 'tr':
                        const trBottom = wb.y + wb.h
                        wb.w = Math.max(minSize, cu - wb.x)
                        wb.y = Math.min(cv, trBottom - minSize)
                        wb.h = trBottom - wb.y
                        break
                    case 'bl':
                        const blRight = wb.x + wb.w
                        wb.x = Math.min(cu, blRight - minSize)
                        wb.h = Math.max(minSize, cv - wb.y)
                        wb.w = blRight - wb.x
                        break
                    case 'br':
                        wb.w = Math.max(minSize, cu - wb.x)
                        wb.h = Math.max(minSize, cv - wb.y)
                        break
                }
                draw()
                // Transform update deferred to mouseup for better performance
            } else if (state.activeTransformMode === 'printArea' && state.selectedPrintAreaHandle) {
                const { u, v } = getUVAtPoint(x, y, state.maskQuadrilateral)
                const cu = Math.max(0, Math.min(1, u))
                const cv = Math.max(0, Math.min(1, v))

                if (state.selectedPrintAreaHandle === 'tl') {
                    const right = state.printArea.x + state.printArea.w
                    const bottom = state.printArea.y + state.printArea.h
                    state.printArea.x = Math.min(cu, right - 0.05)
                    state.printArea.y = Math.min(cv, bottom - 0.05)
                    state.printArea.w = right - state.printArea.x
                    state.printArea.h = bottom - state.printArea.y
                } else if (state.selectedPrintAreaHandle === 'tr') {
                    const left = state.printArea.x
                    const bottom = state.printArea.y + state.printArea.h
                    state.printArea.w = Math.max(0.05, cu - left)
                    state.printArea.y = Math.min(cv, bottom - 0.05)
                    state.printArea.h = bottom - state.printArea.y
                } else if (state.selectedPrintAreaHandle === 'bl') {
                    const right = state.printArea.x + state.printArea.w
                    const top = state.printArea.y
                    state.printArea.x = Math.min(cu, right - 0.05)
                    state.printArea.h = Math.max(0.05, cv - top)
                    state.printArea.w = right - state.printArea.x
                } else if (state.selectedPrintAreaHandle === 'br') {
                    const left = state.printArea.x
                    const top = state.printArea.y
                    state.printArea.w = Math.max(0.05, cu - left)
                    state.printArea.h = Math.max(0.05, cv - top)
                } else if (state.selectedPrintAreaHandle === 'center') {
                    const centerU = state.printArea.x + state.printArea.w / 2
                    const centerV = state.printArea.y + state.printArea.h / 2
                    const du = cu - centerU
                    const dv = cv - centerV
                    let newX = state.printArea.x + du
                    let newY = state.printArea.y + dv
                    if (newX < 0) newX = 0
                    if (newY < 0) newY = 0
                    if (newX + state.printArea.w > 1) newX = 1 - state.printArea.w
                    if (newY + state.printArea.h > 1) newY = 1 - state.printArea.h
                    state.printArea.x = newX
                    state.printArea.y = newY
                }
                draw()
            } else if (state.activeTransformMode === 'perspective' && state.perspectiveSplitMode) {
                // Detect edge hover for perspective split preview
                // First determine which cell/quad we're checking against
                let targetQuad = state.maskQuadrilateral
                let cellIndex = undefined

                // Helper to check if point is in a quad
                function isPointInQuad(px, py, corners) {
                    let sign = null
                    for (let i = 0; i < 4; i++) {
                        const c1 = corners[i]
                        const c2 = corners[(i + 1) % 4]
                        const cross = (c2.x - c1.x) * (py - c1.y) - (c2.y - c1.y) * (px - c1.x)
                        if (sign === null) sign = cross >= 0
                        else if ((cross >= 0) !== sign) return false
                    }
                    return true
                }

                // If cells exist, find which cell cursor is over
                if (state.perspectiveCells && state.perspectiveCells.length > 0) {
                    for (let i = 0; i < state.perspectiveCells.length; i++) {
                        if (isPointInQuad(x, y, state.perspectiveCells[i].corners)) {
                            targetQuad = state.perspectiveCells[i].corners
                            cellIndex = i
                            break
                        }
                    }
                    // If not in any cell, fall back to original quad
                    if (cellIndex === undefined) {
                        state.perspectiveSplitPreview = null
                        draw()
                        return
                    }
                }

                if (targetQuad.length !== 4) return

                const { u, v } = getUVAtPoint(x, y, targetQuad)
                const edgeThreshold = 0.08
                let detectedEdge = null
                let position = 0

                // Check edges: left/right edges create horizontal splits, top/bottom create vertical splits
                // Left edge (u close to 0)
                if (Math.abs(u) < edgeThreshold && v >= 0 && v <= 1) {
                    detectedEdge = 'left'
                    position = v // V position along the left edge
                }
                // Right edge (u close to 1)
                else if (Math.abs(u - 1) < edgeThreshold && v >= 0 && v <= 1) {
                    detectedEdge = 'right'
                    position = v
                }
                // Top edge (v close to 0)
                else if (Math.abs(v) < edgeThreshold && u >= 0 && u <= 1) {
                    detectedEdge = 'top'
                    position = u // U position along the top edge
                }
                // Bottom edge (v close to 1)
                else if (Math.abs(v - 1) < edgeThreshold && u >= 0 && u <= 1) {
                    detectedEdge = 'bottom'
                    position = u
                }

                // Clamp position away from corners (allow very close to edge, just 2% minimum)
                position = Math.max(0.02, Math.min(0.98, position))

                if (detectedEdge) {
                    state.perspectiveSplitPreview = { edge: detectedEdge, position, cellIndex }
                } else {
                    state.perspectiveSplitPreview = null
                }
                draw()
            } else if (state.activeTransformMode === 'perspective' && state.selectedCellCorner) {
                // Drag cell corner
                const { cellIndex, cornerIndex } = state.selectedCellCorner
                const cell = state.perspectiveCells[cellIndex]
                if (cell && cell.corners) {
                    cell.corners[cornerIndex] = { x, y }
                    draw()
                    if (!elements.sampleToggle.checked) {
                        if (mouseMoveTimeout) clearTimeout(mouseMoveTimeout)
                        mouseMoveTimeout = setTimeout(() => {
                            needsPerspectiveUpdate = true
                            requestAnimationFrame(updateTransform)
                        }, 300)
                    }
                }
            } else if (state.activeTransformMode === 'perspective' && state.selectedPoint !== null) {
                state.maskQuadrilateral[state.selectedPoint] = { x, y }
                const isCovered = checkMaskCoverage(state.maskQuadrilateral, state.boundaryPoints)
                state.isCollisionActive = !isCovered
                showConstraintWarning(!isCovered)
                draw()
                if (!elements.sampleToggle.checked) {
                    if (mouseMoveTimeout) clearTimeout(mouseMoveTimeout)
                    mouseMoveTimeout = setTimeout(() => {
                        needsPerspectiveUpdate = true
                        requestAnimationFrame(updateTransform)
                    }, 300)
                }
            } else {
                // Hover
                state.hoveredEdge = null
                for (let i = 0; i < state.maskQuadrilateral.length; i++) {
                    const p1 = state.maskQuadrilateral[i]
                    const p2 = state.maskQuadrilateral[(i + 1) % 4]
                    // Simple distance to segment check
                    const l2 = (p2.x - p1.x) ** 2 + (p2.y - p1.y) ** 2
                    if (l2 === 0) continue
                    let t = ((x - p1.x) * (p2.x - p1.x) + (y - p1.y) * (p2.y - p1.y)) / l2
                    t = Math.max(0, Math.min(1, t))
                    const dist = Math.sqrt((x - (p1.x + t * (p2.x - p1.x))) ** 2 + (y - (p1.y + t * (p2.y - p1.y))) ** 2)
                    if (dist < 20 / state.scale) {
                        state.hoveredEdge = i
                        break
                    }
                }

                let newHoveredControlPoint = null
                state.maskControlPoints.forEach((cp, i) => {
                    if (cp) {
                        if (Math.sqrt((x - cp.x) ** 2 + (y - cp.y) ** 2) < 15 / state.scale) newHoveredControlPoint = i
                    } else if (state.hoveredEdge === i) {
                        const p1 = state.maskQuadrilateral[i]
                        const p2 = state.maskQuadrilateral[(i + 1) % 4]
                        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
                        if (Math.sqrt((x - mid.x) ** 2 + (y - mid.y) ** 2) < 15 / state.scale) newHoveredControlPoint = i
                    }
                })

                if (newHoveredControlPoint !== state.hoveredControlPoint) {
                    state.hoveredControlPoint = newHoveredControlPoint
                    canvas.style.cursor = state.hoveredControlPoint !== null ? 'move' : (state.hoveredEdge !== null ? 'grab' : 'crosshair')
                    draw()
                } else if (state.activeTransformMode === 'warping' && state.activeWarpTool === 'eraser') {
                    draw()
                }
            }
        }
    })

    canvas.addEventListener('mouseup', () => {
        if (state.isPanning) {
            state.isPanning = false
            canvas.style.cursor = 'crosshair'
            return
        }

        // Handle split selection handle release
        if (state.splitSelectedCorner !== null || state.splitSelectedWarpCP !== null) {
            state.splitSelectedCorner = null
            state.splitSelectedWarpCP = null
            canvas.style.cursor = 'crosshair'
            draw()
            return
        }

        if (state.mode === 'clipping' && state.isDrawing) {
            if (state.drawingTool === 'rect' || state.drawingTool === 'circle') {
                drawShape(state.shapeStartPos, state.lastDrawPos, state.drawingTool, maskCtx, { drawMode: state.drawMode })
                saveEditorState()
            } else if (state.drawingTool === 'brush') {
                saveEditorState()
            }
            state.isDrawing = false
            needsPerspectiveUpdate = true
            requestAnimationFrame(updateTransform)
        } else if (state.mode === 'transform') {
            if (state.activeTransformMode === 'warping' && state.isWarping) {
                state.isWarping = false
                const v = state.warpVectors[state.warpVectors.length - 1]
                if (v && Math.sqrt((v.start.x - v.end.x) ** 2 + (v.start.y - v.end.y) ** 2) < 2) {
                    state.warpVectors.pop()
                    draw()
                } else {
                    needsPerspectiveUpdate = true
                    requestAnimationFrame(updateTransform)
                    saveEditorState()
                }
            } else if (state.selectedPoint !== null || state.selectedPrintAreaHandle !== null || state.draggedControlPoint !== null || state.selectedWarpBoxHandle !== null || state.selectedSplitHandle !== null || state.selectedCellCorner !== null) {
                state.selectedPoint = null
                state.selectedPrintAreaHandle = null
                state.draggedControlPoint = null
                state.selectedWarpBoxHandle = null
                state.selectedSplitHandle = null
                state.selectedCellCorner = null
                canvas.style.cursor = 'crosshair'
                saveEditorState()
                needsPerspectiveUpdate = true
                requestAnimationFrame(updateTransform)
            }
        }
    })

    canvas.addEventListener('mouseleave', () => {
        state.isPanning = false
        if (state.isDrawing) {
            state.isDrawing = false
            if (state.drawingTool === 'brush') saveEditorState()
        }
        if (state.isWarping) {
            state.isWarping = false
            state.warpVectors.pop()
            draw()
        }
        state.selectedPoint = null
        state.draggedControlPoint = null
        state.splitSelectedCorner = null
        state.splitSelectedWarpCP = null
        state.selectedCellCorner = null
        canvas.style.cursor = 'crosshair'
    })

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault()
        const zoomIntensity = 0.1
        const direction = e.deltaY > 0 ? -1 : 1
        const factor = 1 + (zoomIntensity * direction)
        const rect = canvas.getBoundingClientRect()
        const mouseX = e.clientX - rect.left
        const mouseY = e.clientY - rect.top
        const newScale = Math.min(Math.max(state.scale * factor, 0.1), 5)

        state.offset.x = mouseX - (mouseX - state.offset.x) * (newScale / state.scale)
        state.offset.y = mouseY - (mouseY - state.offset.y) * (newScale / state.scale)
        state.scale = newScale
        updateZoomDisplay()
        draw()
    }, { passive: false })

    window.addEventListener('keydown', (e) => {
        if (e.code === 'Space' && !state.isSpacePressed) {
            state.isSpacePressed = true
            canvas.style.cursor = 'grab'
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
            e.preventDefault()
            callbacks.onUndo()
        }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
            e.preventDefault()
            callbacks.onRedo()
        }
        if (e.code === 'Escape' && state.drawingTool === 'poly') {
            if (state.polyPoints.length > 2) {
                drawPoly(state.polyPoints, false, maskCtx, { drawMode: state.drawMode })
                saveEditorState()
            }
            state.polyPoints = []
            draw()
        }
        // Arrow key panning
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
            e.preventDefault()
            const panStep = 50 // Base pan step in pixels
            switch (e.code) {
                case 'ArrowUp':
                    state.offset.y += panStep
                    break
                case 'ArrowDown':
                    state.offset.y -= panStep
                    break
                case 'ArrowLeft':
                    state.offset.x += panStep
                    break
                case 'ArrowRight':
                    state.offset.x -= panStep
                    break
            }
            draw()
        }
    })

    window.addEventListener('keyup', (e) => {
        if (e.code === 'Space') {
            state.isSpacePressed = false
            state.isPanning = false
            canvas.style.cursor = 'crosshair'
        }
    })

    // --- Initialization ---

    state.img.onload = () => {
        state.imageLoaded = true

        // Match canvas dimensions to image
        const w = state.img.naturalWidth
        const h = state.img.naturalHeight

        state.foldExclusionCanvas.width = w
        state.foldExclusionCanvas.height = h

        // Resize ALL layer canvases
        // Resize ALL layer canvases
        state.layers.forEach(l => {
            l.maskCanvas.width = w
            l.maskCanvas.height = h
            l.maskCtx = l.maskCanvas.getContext('2d', { willReadFrequently: true })
            l.imageLoaded = false // Force reload since canvas is cleared
        })

        // Update active layer refs
        maskCanvas = state.layers[state.activeLayerIndex].maskCanvas
        maskCtx = state.layers[state.activeLayerIndex].maskCtx

        if (canvas.width && canvas.height) {
            const fitScale = Math.min(canvas.width / w, canvas.height / h) * 0.9
            state.scale = fitScale
            state.offset.x = (canvas.width - w * state.scale) / 2
            state.offset.y = (canvas.height - h * state.scale) / 2
        }

        // Reload active layer to ensure mask image is drawn onto resized canvas
        // and coordinates are mapped correctly if we need to map normalized to pixel (we normally do that in init/load).

        // Note: initLayerObject mapped points? 
        // No, initLayerObject kept them as-is. `loadLayerToState` expects pixels?
        // Wait, `initLayerObject` has this comment: `// We usually map UV to pixels later during load`
        // But `loadLayerToState` does: `state.maskQuadrilateral = [...l.maskQuadrilateral.map(p => ({...p}))]`
        // It copies them. It assumes they are already in PIXELS?
        // Ah, `generateConfigForLayer` normalizes them (divides by naturalWidth).
        // So `initLayerObject` receives NORMALIZED points from config.
        // We need to convert them to PIXELS!

        // Let's fix `loadLayerToState` or `initLayerObject`?
        // `initLayerObject` runs BEFORE image load usually. So it cannot convert to pixels effectively if image not loaded?

        // We should convert Normalized -> Pixel in `loadLayerToState` OR iterating here?
        // Better: Iterate here and convert all layers' normalized points to pixels.

        state.layers.forEach(l => {
            // Check if points are normalized (usually 0..1) vs pixels.
            // A simple heuristic: if x < 2, assume normalized? Or just rely on config structure?
            // The config from backend IS normalized (UV).

            if (l.config && l.config.mask && l.config.mask.points) {
                // If we haven't converted yet (no flag?)
                // Let's assume `initLayerObject` just stored them.

                // Converting Geometry to Pixels
                if (l.maskQuadrilateral.length) {
                    const firstP = l.maskQuadrilateral[0]
                    // Handle potential array format in existing data if not fully normalized by initLayerObject? 
                    // initLayerObject fixes format, so firstP should be {x,y} now.
                    // But double check.
                    const valX = firstP.x !== undefined ? firstP.x : firstP[0]

                    if (valX <= 1) {
                        l.maskQuadrilateral = l.maskQuadrilateral.map(p => {
                            const px = p.x !== undefined ? p.x : p[0]
                            const py = p.y !== undefined ? p.y : p[1]
                            return { x: px * w, y: py * h }
                        })
                    }
                }
                if (l.maskControlPoints) {
                    l.maskControlPoints = l.maskControlPoints.map(cp => cp ? { x: cp.x * w, y: cp.y * h } : null)
                }
                if (l.warpVectors) {
                    // Check if normalized
                    if (l.warpVectors.length && l.warpVectors[0].start.x <= 1) {
                        l.warpVectors = l.warpVectors.map(v => ({
                            start: { x: v.start.x * w, y: v.start.y * h },
                            end: { x: v.end.x * w, y: v.end.y * h }
                        }))
                    }
                }
                // Denormalize warpBoxSplits control points (stored normalized 0-1, need pixels)
                if (l.warpBoxSplits && l.warpBoxSplits.length) {
                    l.warpBoxSplits = l.warpBoxSplits.map(s => ({
                        ...s,
                        controlPoint: s.controlPoint ? { x: s.controlPoint.x * w, y: s.controlPoint.y * h } : null
                    }))
                }
            }
        })

        // Now reload active layer to state (which puts pixels into state vars)
        loadLayerToState(state.activeLayerIndex)

        historyManager.clear()
        saveEditorState()
        needsPerspectiveUpdate = true
        requestAnimationFrame(updateTransform)
        draw()
    }
    state.img.src = baseImageUrl

    const resizeObserver = new ResizeObserver(() => {
        if (ui.mainArea.clientWidth && ui.mainArea.clientHeight) {
            canvas.width = ui.mainArea.clientWidth
            canvas.height = ui.mainArea.clientHeight
            if (state.imageLoaded) {
                const fitScale = Math.min(canvas.width / state.img.naturalWidth, canvas.height / state.img.naturalHeight) * 0.9
                state.scale = fitScale
                state.offset.x = (canvas.width - state.img.naturalWidth * state.scale) / 2
                state.offset.y = (canvas.height - state.img.naturalHeight * state.scale) / 2
            }
            draw()
            updateZoomDisplay()
        }
    })
    resizeObserver.observe(ui.mainArea)

    // Init Help Content
    if (ui.elements && ui.elements.helpBar && HELP_TIPS['clipping']) {
        ui.elements.helpBar.updateContent(HELP_TIPS['clipping'].title, HELP_TIPS['clipping'].content)
    }

    return container
}
