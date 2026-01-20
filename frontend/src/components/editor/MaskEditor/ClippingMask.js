


export function drawOnMask(x, y, maskCtx, settings) {
    const { drawMode, brushSize } = settings
    maskCtx.globalCompositeOperation = drawMode === 'erase' ? 'destination-out' : 'source-over'
    maskCtx.fillStyle = 'black'
    maskCtx.beginPath()
    maskCtx.arc(x, y, brushSize / 2, 0, Math.PI * 2)
    maskCtx.fill()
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

export function handleFloodFill(x, y, img, maskCtx, maskCanvas, settings, callbacks) {
    const { threshold, drawMode } = settings
    const { saveState, draw } = callbacks

    const width = maskCanvas.width
    const height = maskCanvas.height

    // Create a temporary canvas to read image data
    const tempCanvas = document.createElement('canvas')
    tempCanvas.width = width
    tempCanvas.height = height
    const tempCtx = tempCanvas.getContext('2d')
    tempCtx.drawImage(img, 0, 0, width, height)

    const imageData = tempCtx.getImageData(0, 0, width, height)
    const data = imageData.data

    const startX = Math.floor(x)
    const startY = Math.floor(y)

    if (startX < 0 || startX >= width || startY < 0 || startY >= height) return

    const startPos = (startY * width + startX) * 4
    const startR = data[startPos]
    const startG = data[startPos + 1]
    const startB = data[startPos + 2]
    const startA = data[startPos + 3]

    const visited = new Uint8Array(width * height)
    const queue = [startX, startY]

    // Create a separate buffer for the fill mask
    const fillCanvas = document.createElement('canvas')
    fillCanvas.width = width
    fillCanvas.height = height
    const fillCtx = fillCanvas.getContext('2d')
    const fillImageData = fillCtx.createImageData(width, height)
    const fillData = fillImageData.data

    // Create mask data
    const maskImageData = maskCtx.getImageData(0, 0, width, height)
    const maskData = maskImageData.data

    const colorDist = (r1, g1, b1, r2, g2, b2) => {
        return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2)
    }

    // Threshold is 0-100. Max distance is ~442.
    // Let's map 0-100 to 0-150 roughly.
    const thresholdVal = threshold * 1.5

    while (queue.length > 0) {
        const cy = queue.pop()
        const cx = queue.pop()

        const idx = cy * width + cx
        if (visited[idx]) continue
        visited[idx] = 1

        const pos = idx * 4
        const r = data[pos]
        const g = data[pos + 1]
        const b = data[pos + 2]

        if (colorDist(startR, startG, startB, r, g, b) <= thresholdVal) {
            // Mark on fill mask (white opaque)
            fillData[pos] = 255
            fillData[pos + 1] = 255
            fillData[pos + 2] = 255
            fillData[pos + 3] = 255

            // Add neighbors
            if (cx > 0) { queue.push(cx - 1, cy) }
            if (cx < width - 1) { queue.push(cx + 1, cy) }
            if (cy > 0) { queue.push(cx, cy - 1) }
            if (cy < height - 1) { queue.push(cx, cy + 1) }
        }
    }

    fillCtx.putImageData(fillImageData, 0, 0)

    // Apply Anti-aliasing (Blur)
    const blurCanvas = document.createElement('canvas')
    blurCanvas.width = width
    blurCanvas.height = height
    const blurCtx = blurCanvas.getContext('2d')
    blurCtx.filter = 'blur(1px)' // Slight blur for AA
    blurCtx.drawImage(fillCanvas, 0, 0)

    // Draw onto main mask
    if (drawMode === 'erase') {
        maskCtx.globalCompositeOperation = 'destination-out'
        maskCtx.drawImage(blurCanvas, 0, 0)
    } else {
        maskCtx.globalCompositeOperation = 'source-over'
        // Convert blurCanvas to black
        blurCtx.globalCompositeOperation = 'source-in'
        blurCtx.fillStyle = 'black'
        blurCtx.fillRect(0, 0, width, height)

        maskCtx.drawImage(blurCanvas, 0, 0)
    }

    saveState()
    draw()
}

/**
 * Draw a polygon path with optional Bezier curve control points for each edge.
 * @param {CanvasRenderingContext2D} ctx - The canvas context to draw on
 * @param {Array<{x: number, y: number}>} points - Array of corner points
 * @param {Array<{x: number, y: number}|null>} controlPoints - Array of control points for each edge (null = straight line)
 */
export function drawWarpedPolygonPath(ctx, points, controlPoints) {
    if (points.length < 3) return

    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)

    for (let i = 0; i < points.length; i++) {
        const nextIndex = (i + 1) % points.length
        const cp = controlPoints && controlPoints[i]

        if (cp) {
            // Quadratic Bezier curve through control point
            ctx.quadraticCurveTo(cp.x, cp.y, points[nextIndex].x, points[nextIndex].y)
        } else {
            // Straight line
            ctx.lineTo(points[nextIndex].x, points[nextIndex].y)
        }
    }

    ctx.closePath()
}

/**
 * Cut (erase) a warped polygon region from a mask canvas.
 * @param {Array<{x: number, y: number}>} points - Polygon corner points
 * @param {Array<{x: number, y: number}|null>} controlPoints - Control points for curved edges
 * @param {CanvasRenderingContext2D} maskCtx - The mask canvas context to cut from
 */
export function cutWarpedPolygon(points, controlPoints, maskCtx) {
    maskCtx.globalCompositeOperation = 'destination-out'
    maskCtx.fillStyle = 'black'
    drawWarpedPolygonPath(maskCtx, points, controlPoints)
    maskCtx.fill()
    maskCtx.globalCompositeOperation = 'source-over'
}

/**
 * Extract a warped polygon region from a source mask canvas into a new canvas.
 * @param {Array<{x: number, y: number}>} points - Polygon corner points
 * @param {Array<{x: number, y: number}|null>} controlPoints - Control points for curved edges
 * @param {HTMLCanvasElement} sourceMaskCanvas - The source mask canvas
 * @returns {HTMLCanvasElement} - New canvas containing only the selected region
 */
export function extractWarpedPolygon(points, controlPoints, sourceMaskCanvas) {
    const resultCanvas = document.createElement('canvas')
    resultCanvas.width = sourceMaskCanvas.width
    resultCanvas.height = sourceMaskCanvas.height
    const resultCtx = resultCanvas.getContext('2d')

    // Draw clipping path
    drawWarpedPolygonPath(resultCtx, points, controlPoints)
    resultCtx.clip()

    // Draw the source mask within the clipped region
    resultCtx.drawImage(sourceMaskCanvas, 0, 0)

    return resultCanvas
}
