
/**
 * Shared rendering utilities for Mockup Generator and Editor.
 * Ensures consistent visual output across both environments.
 */

// Helper to resolve image to canvas/context if needed
function getCanvas(source, width, height) {
    if (source instanceof HTMLCanvasElement) return source
    const canvas = document.createElement('canvas')
    canvas.width = width || source.width
    canvas.height = height || source.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    return canvas
}

export function refineEdge(canvas, erosion = 2, blur = 1) {
    const width = canvas.width
    const height = canvas.height

    // 1. Create Alpha Mask
    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = width
    maskCanvas.height = height
    const maskCtx = maskCanvas.getContext('2d')
    maskCtx.drawImage(canvas, 0, 0)

    // 2. Erode Alpha (Keep only intersection of offsets)
    maskCtx.globalCompositeOperation = 'destination-in'

    for (let i = 1; i <= erosion; i++) {
        maskCtx.drawImage(canvas, i, 0)
        maskCtx.drawImage(canvas, -i, 0)
        maskCtx.drawImage(canvas, 0, i)
        maskCtx.drawImage(canvas, 0, -i)
    }

    // 3. Blur Mask (Smooth)
    if (blur > 0) {
        const blurCanvas = document.createElement('canvas')
        blurCanvas.width = width
        blurCanvas.height = height
        const blurCtx = blurCanvas.getContext('2d')
        blurCtx.filter = `blur(${blur}px)`
        blurCtx.drawImage(maskCanvas, 0, 0)

        // 4. Apply Mask to Original
        const resultCanvas = document.createElement('canvas')
        resultCanvas.width = width
        resultCanvas.height = height
        const resultCtx = resultCanvas.getContext('2d')
        resultCtx.drawImage(canvas, 0, 0)

        resultCtx.globalCompositeOperation = 'destination-in'
        resultCtx.drawImage(blurCanvas, 0, 0)

        return resultCanvas
    } else {
        // Just return eroded result applied to original
        const resultCanvas = document.createElement('canvas')
        resultCanvas.width = width
        resultCanvas.height = height
        const resultCtx = resultCanvas.getContext('2d')
        resultCtx.drawImage(canvas, 0, 0)

        resultCtx.globalCompositeOperation = 'destination-in'
        resultCtx.drawImage(maskCanvas, 0, 0)
        return resultCanvas
    }
}

const luminanceCache = new Map()

export function calculateAverageLuminance(baseImg, maskImg, config) {
    // Generate key based on image source and mask
    let key = baseImg.src
    if (maskImg) key += '-' + maskImg.src
    if (config.mask && config.mask.points) key += '-' + JSON.stringify(config.mask.points)

    if (luminanceCache.has(key)) {
        return luminanceCache.get(key)
    }

    // console.time('calculateAverageLuminance')
    const size = 64
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')

    // Draw Base
    ctx.drawImage(baseImg, 0, 0, size, size)
    const baseData = ctx.getImageData(0, 0, size, size).data

    // Draw Mask
    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = size
    maskCanvas.height = size
    const maskCtx = maskCanvas.getContext('2d')
    if (maskImg) {
        maskCtx.drawImage(maskImg, 0, 0, size, size)
    } else if (config.mask && config.mask.points) {
        // Assuming drawSmartClipPath is available or we skip precise masking if points unavailable
        // Ideally we pass a pre-rendered mask or replicate drawSmartClipPath here.
        // For Shared Utils, passing a Mask Image/Canvas is preferred.
    }
    const maskData = maskCtx.getImageData(0, 0, size, size).data

    let lumList = []
    for (let i = 0; i < baseData.length; i += 4) {
        // Check mask alpha
        if (maskData[i + 3] > 128) {
            const lum = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
            lumList.push(lum)
        }
    }

    // Use 75th Percentile as "Lit Surface" Neutral Point
    // Mean is skewed by shadows. Max is skewed by specular highlights.
    // 75th % is a stable estimator for the diffuse lit surface color.
    let avg = 128
    if (lumList.length > 0) {
        lumList.sort((a, b) => a - b)
        const idx = Math.floor(lumList.length * 0.75)
        avg = lumList[idx]
    }

    luminanceCache.set(key, avg)
    // console.timeEnd('calculateAverageLuminance')
    return avg
}

export function generateShadingLayer(baseImg, avgLuminance, width, height) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(baseImg, 0, 0, width, height)

    const imgData = ctx.getImageData(0, 0, width, height)
    const data = imgData.data
    const contrast = 1.0 // Neutral contrast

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
