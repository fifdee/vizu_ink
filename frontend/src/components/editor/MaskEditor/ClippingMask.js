
import { segmentationService } from '../../../services/segmentationService.js'

export function drawOnMask(x, y, maskCtx, settings) {
    const { drawMode, brushSize } = settings
    maskCtx.globalCompositeOperation = drawMode === 'erase' ? 'destination-out' : 'source-over'
    maskCtx.fillStyle = 'black'
    maskCtx.beginPath()
    maskCtx.arc(x, y, brushSize / 2, 0, Math.PI * 2)
    maskCtx.fill()
}

export async function handleMagicWand(x, y, img, maskCtx, maskCanvas, settings, ui, callbacks) {
    const { threshold, drawMode } = settings
    const { loadingOverlay, magicBtn, canvas } = ui
    const { saveState, draw } = callbacks

    const isCached = segmentationService.isCached(img)

    canvas.style.cursor = 'wait'
    const originalText = magicBtn.innerHTML

    if (!isCached) {
        loadingOverlay.classList.remove('hidden')
    } else {
        magicBtn.innerHTML = `<div class="animate-spin rounded-full h-5 w-5 border-b-2 border-primary-600"></div>`
    }

    try {
        const maskCanvasResult = await segmentationService.segment(img, [x, y], threshold)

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

export function drawPoly(points, isCurve, maskCtx, settings) {
    const { drawMode } = settings
    maskCtx.globalCompositeOperation = drawMode === 'erase' ? 'destination-out' : 'source-over'
    maskCtx.fillStyle = 'black'
    maskCtx.beginPath()
    maskCtx.moveTo(points[0].x, points[0].y)

    if (isCurve && points.length > 2) {
        for (let i = 1; i < points.length - 1; i++) {
            const xc = (points[i].x + points[i + 1].x) / 2
            const yc = (points[i].y + points[i + 1].y) / 2
            maskCtx.quadraticCurveTo(points[i].x, points[i].y, xc, yc)
        }
        maskCtx.lineTo(points[points.length - 1].x, points[points.length - 1].y)
    } else {
        for (let i = 1; i < points.length; i++) {
            maskCtx.lineTo(points[i].x, points[i].y)
        }
    }
    maskCtx.closePath()
    maskCtx.fill()
}

export function drawShape(start, end, tool, maskCtx, settings) {
    const { drawMode } = settings
    maskCtx.globalCompositeOperation = drawMode === 'erase' ? 'destination-out' : 'source-over'
    maskCtx.fillStyle = 'black'

    const w = end.x - start.x
    const h = end.y - start.y

    maskCtx.beginPath()
    if (tool === 'rect') {
        maskCtx.rect(start.x, start.y, w, h)
    } else if (tool === 'circle') {
        const radius = Math.sqrt(w * w + h * h)
        maskCtx.arc(start.x, start.y, radius, 0, Math.PI * 2)
    }
    maskCtx.fill()
}
