/** Rendering primitives shared by the generator and the mask editor. */

export function drawSmartClipPath(ctx, config, width, height) {
    if (!config.mask || !config.mask.points) return
    const transformType = config.transform?.type
    ctx.beginPath()
    if (transformType === 'bend' && config.transform.bendConfig) {
        const bendConfig = config.transform.bendConfig
        const points = bendConfig.points.map(p => ({ x: p.x * width, y: p.y * height }))
        const controlPoints = bendConfig.controlPoints.map(cp => cp ? { x: cp.x * width, y: cp.y * height } : null)
        ctx.moveTo(points[0].x, points[0].y)
        for (let i = 0; i < points.length; i++) {
            const p2 = points[(i + 1) % points.length]
            const cp = controlPoints[i]
            if (cp) {
                ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y)
            } else {
                ctx.lineTo(p2.x, p2.y)
            }
        }
    } else {
        const rawPoints = config.mask.points
        if (rawPoints[0].x !== undefined) {
            // [{x,y}, {x,y}]
            ctx.moveTo(rawPoints[0].x * width, rawPoints[0].y * height)
            for (let i = 1; i < rawPoints.length; i++) {
                ctx.lineTo(rawPoints[i].x * width, rawPoints[i].y * height)
            }
        } else if (Array.isArray(rawPoints[0])) {
            // [[x,y], [x,y]]
            ctx.moveTo(rawPoints[0][0] * width, rawPoints[0][1] * height)
            for (let i = 1; i < rawPoints.length; i++) {
                ctx.lineTo(rawPoints[i][0] * width, rawPoints[i][1] * height)
            }
        } else {
            // [x,y,x,y]
            ctx.moveTo(rawPoints[0] * width, rawPoints[1] * height)
            for (let i = 2; i < rawPoints.length; i += 2) {
                ctx.lineTo(rawPoints[i] * width, rawPoints[i + 1] * height)
            }
        }
    }
    ctx.closePath()
}

export function sampleMaskedImage(baseImg, maskImg, config, size = 64) {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')

    // Draw Base (resized)
    ctx.drawImage(baseImg, 0, 0, size, size)
    const baseData = ctx.getImageData(0, 0, size, size).data

    // Draw Mask (resized)
    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = size
    maskCanvas.height = size
    const maskCtx = maskCanvas.getContext('2d')
    if (maskImg) {
        maskCtx.drawImage(maskImg, 0, 0, size, size)
    } else if (config.mask && config.mask.points) {
        drawSmartClipPath(maskCtx, config, size, size)
        maskCtx.fill()
    }
    const maskData = maskCtx.getImageData(0, 0, size, size).data
    return { baseData, maskData }
}

export function calculateAverageLuminance(baseImg, maskImg, config) {
    // Sample each call: editor masks are mutable canvases with no stable image URL.
    const { baseData, maskData } = sampleMaskedImage(baseImg, maskImg, config)
    const luminances = []
    for (let i = 0; i < baseData.length; i += 4) {
        if (maskData[i + 3] > 128) {
            luminances.push(baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114)
        }
    }
    if (!luminances.length) return 128
    luminances.sort((a, b) => a - b)
    return luminances[Math.floor(luminances.length * 0.75)]
}

export function generateShadingLayer(baseImg, avgLuminance, width, height) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(baseImg, 0, 0, width, height)

    const imgData = ctx.getImageData(0, 0, width, height)
    const data = imgData.data

    for (let i = 0; i < data.length; i += 4) {
        const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
        const delta = gray - avgLuminance
        let val

        if (delta > 0) {
            // Highlights: Neutral
            val = delta * 1.0 + 128
            // Soft limit
            if (val > 215) val = 215 + (val - 215) * 0.5
        } else {
            // Shadows: Soften
            val = delta * 0.7 + 128
        }

        // Soft limit for deep shadows? (Optional, but 1.0 contrast is usually safe)

        val = Math.max(0, Math.min(255, val))
        data[i] = val; data[i + 1] = val; data[i + 2] = val; data[i + 3] = 255
    }
    ctx.putImageData(imgData, 0, 0)
    return canvas // Returns opaque shading layer
}

export function generateTextureLayer(baseImg, width, height) {
    // 1. Sharp Pass (Source)
    const sharpCanvas = document.createElement('canvas')
    sharpCanvas.width = width
    sharpCanvas.height = height
    const sharpCtx = sharpCanvas.getContext('2d')
    sharpCtx.drawImage(baseImg, 0, 0, width, height)
    const sharpData = sharpCtx.getImageData(0, 0, width, height)

    // 2. Blur Pass (High Pass Cutoff)
    const blurCanvas = document.createElement('canvas')
    blurCanvas.width = width
    blurCanvas.height = height
    const blurCtx = blurCanvas.getContext('2d')

    // Blur Radius: size/512 (matches Editor logic)
    const blurRadius = Math.max(2, Math.min(width, height) / 512)
    blurCtx.filter = `blur(${blurRadius}px)`
    blurCtx.drawImage(baseImg, 0, 0, width, height)
    const blurData = blurCtx.getImageData(0, 0, width, height)

    const tData = sharpData.data
    const bData = blurData.data
    const contrast = 2.0

    for (let i = 0; i < tData.length; i += 4) {
        const s = 0.299 * tData[i] + 0.587 * tData[i + 1] + 0.114 * tData[i + 2]
        const b = 0.299 * bData[i] + 0.587 * bData[i + 1] + 0.114 * bData[i + 2]
        let hp = (s - b) * contrast + 128

        hp = Math.max(0, Math.min(255, hp))
        tData[i] = hp; tData[i + 1] = hp; tData[i + 2] = hp; tData[i + 3] = 255
    }

    sharpCtx.putImageData(sharpData, 0, 0)
    return sharpCanvas // Returns opaque texture layer
}
