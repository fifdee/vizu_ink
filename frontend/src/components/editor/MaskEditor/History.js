
export class HistoryManager {
    constructor(maxHistory = 20, onUpdate) {
        this.history = []
        this.index = -1
        this.maxHistory = maxHistory
        this.onUpdate = onUpdate
    }

    save(state) {
        // Remove redo history
        if (this.index < this.history.length - 1) {
            this.history = this.history.slice(0, this.index + 1)
        }

        this.history.push(state)
        if (this.history.length > this.maxHistory) {
            this.history.shift()
        } else {
            this.index++
        }
        if (this.onUpdate) this.onUpdate()
    }

    undo() {
        if (this.index > 0) {
            this.index--
            return this.history[this.index]
        }
        return null
    }

    redo() {
        if (this.index < this.history.length - 1) {
            this.index++
            return this.history[this.index]
        }
        return null
    }

    canUndo() {
        return this.index > 0
    }

    canRedo() {
        return this.index < this.history.length - 1
    }

    clear() {
        this.history = []
        this.index = -1
        if (this.onUpdate) this.onUpdate()
    }
}

export function captureState(editorState, maskCanvas, sidebar) {
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })

    // 1. Capture Mask Data
    const maskData = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height)

    // 2. Capture Transform State
    const transformState = {
        quad: JSON.parse(JSON.stringify(editorState.maskQuadrilateral)),
        cps: JSON.parse(JSON.stringify(editorState.maskControlPoints)),
        warpVectors: JSON.parse(JSON.stringify(editorState.warpVectors)),
        printArea: editorState.printArea ? JSON.parse(JSON.stringify(editorState.printArea)) : null
    }

    // 3. Capture UI State (Placement & Alignment)
    const placement = sidebar.querySelector('input[name="image_placement_mode"]:checked')?.value || 'auto'
    const vAlign = sidebar.querySelector('input[name="vertical_alignment"]:checked')?.value || 'center'
    const hAlign = sidebar.querySelector('input[name="horizontal_alignment"]:checked')?.value || 'center'
    const displacementScale = parseInt(sidebar.querySelector('#displacement-strength')?.value || 0, 10)

    // 4. Capture Fold Exclusion Mask
    let foldExclusionData = null
    if (editorState.foldExclusionCanvas) {
        const ctx = editorState.foldExclusionCanvas.getContext('2d', { willReadFrequently: true })
        foldExclusionData = ctx.getImageData(0, 0, editorState.foldExclusionCanvas.width, editorState.foldExclusionCanvas.height)
    }

    return {
        mode: editorState.mode, // Save current mode to auto-switch back
        activeTransformMode: editorState.activeTransformMode, // Save active transform tool
        maskData: maskData,
        transform: transformState,
        ui: {
            placement,
            verticalAlign: vAlign,
            horizontalAlign: hAlign,
            displacementScale
        },
        foldExclusionData: foldExclusionData
    }
}

export function restoreState(savedState, editorState, maskCtx, sidebar, callbacks) {
    const { switchMode, setActiveTransformMode } = callbacks

    // 1. Restore Mode (Auto-switch if needed)
    if (savedState.mode !== editorState.mode) {
        switchMode(savedState.mode)
    }

    // 1b. Restore Active Transform Mode
    if (savedState.mode === 'transform') {
        if (editorState.activeTransformMode !== savedState.activeTransformMode) {
            setActiveTransformMode(savedState.activeTransformMode)
        }
    }

    // 2. Restore Mask
    maskCtx.putImageData(savedState.maskData, 0, 0)

    // 3. Restore Transform State
    editorState.maskQuadrilateral = JSON.parse(JSON.stringify(savedState.transform.quad))
    editorState.maskControlPoints = JSON.parse(JSON.stringify(savedState.transform.cps))
    editorState.warpVectors = JSON.parse(JSON.stringify(savedState.transform.warpVectors))
    editorState.printArea = savedState.transform.printArea ? JSON.parse(JSON.stringify(savedState.transform.printArea)) : null

    // 4. Restore UI State
    if (savedState.ui) {
        const placementRadio = sidebar.querySelector(`input[name="image_placement_mode"][value="${savedState.ui.placement}"]`)
        if (placementRadio) placementRadio.checked = true

        const vRadio = sidebar.querySelector(`input[name="vertical_alignment"][value="${savedState.ui.verticalAlign}"]`)
        if (vRadio) vRadio.checked = true

        const hRadio = sidebar.querySelector(`input[name="horizontal_alignment"][value="${savedState.ui.horizontalAlign}"]`)
        if (hRadio) hRadio.checked = true

        const dispSlider = sidebar.querySelector('#displacement-strength')
        if (dispSlider) {
            dispSlider.value = savedState.ui.displacementScale || 0
            const valDisplay = sidebar.querySelector('#displacement-val')
            if (valDisplay) valDisplay.textContent = savedState.ui.displacementScale || 0
        }
    }

    // 5. Restore Fold Exclusion Mask
    if (savedState.foldExclusionData && editorState.foldExclusionCanvas) {
        const ctx = editorState.foldExclusionCanvas.getContext('2d', { willReadFrequently: true })
        ctx.putImageData(savedState.foldExclusionData, 0, 0)
    } else if (editorState.foldExclusionCanvas) {
        // Clear if no data
        const ctx = editorState.foldExclusionCanvas.getContext('2d', { willReadFrequently: true })
        ctx.clearRect(0, 0, editorState.foldExclusionCanvas.width, editorState.foldExclusionCanvas.height)
    }
}
