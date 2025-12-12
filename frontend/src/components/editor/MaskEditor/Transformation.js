
import { transformEngine } from '../../../services/transformEngine.js'
import { getShapeBoundingBox, getPointAtUV } from './Shared.js'
import { getBrightnessCorrection, calculateAverageLuminance, applySmartSmoothing } from '../../../services/mockupRenderer.js'

export function fitTransformToMask(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset = false) {
    // Find bounding box of non-transparent pixels in maskCanvas
    const w = maskCanvas.width
    const h = maskCanvas.height
    const imgData = maskCtx.getImageData(0, 0, w, h).data
    // Algorithm: Hybrid "Smart Fit"
    // 1. Calculate Moments (for OBB) AND Manhattan Extremes (for Quad Fit) in one pass

    // Moments State
    let sumX = 0, sumY = 0, sumXX = 0, sumYY = 0, sumXY = 0
    let pixelCount = 0

    // Manhattan State
    let tl = { val: Number.MAX_VALUE, x: 0, y: 0 }
    let tr = { val: -Number.MAX_VALUE, x: 0, y: 0 }
    let br = { val: -Number.MAX_VALUE, x: 0, y: 0 }
    let bl = { val: Number.MAX_VALUE, x: 0, y: 0 }

    // Bounding Box State (for fast rejection)
    let minX = w, minY = h, maxX = 0, maxY = 0

    const step = 2 // Detailed sample for accuracy

    for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
            if (imgData[(y * w + x) * 4 + 3] > 20) {
                // Common
                pixelCount++
                if (x < minX) minX = x
                if (x > maxX) maxX = x
                if (y < minY) minY = y
                if (y > maxY) maxY = y

                // OBB Moments
                sumX += x; sumY += y
                sumXX += x * x; sumYY += y * y
                sumXY += x * y

                // Manhattan Extremes
                const sum = x + y
                const diff = x - y
                if (sum < tl.val) tl = { val: sum, x, y }
                if (diff > tr.val) tr = { val: diff, x, y }
                if (sum > br.val) br = { val: sum, x, y }
                if (diff < bl.val) bl = { val: diff, x, y }
            }
        }
    }

    if (pixelCount < 10) return { quad: currentQuad, cps: currentCPs }

    // --- Candidate 1: Manhattan Quad (Best for Screens/Perspective) ---
    // Make copies of points to clean structure
    const mQuad = [
        { x: tl.x, y: tl.y },
        { x: tr.x, y: tr.y },
        { x: br.x, y: br.y },
        { x: bl.x, y: bl.y }
    ]

    // --- Candidate 2: PCA OBB (Best for Blobs/T-Shirts) ---
    const meanX = sumX / pixelCount
    const meanY = sumY / pixelCount
    const varXX = (sumXX / pixelCount) - (meanX * meanX)
    const varYY = (sumYY / pixelCount) - (meanY * meanY)
    const varXY = (sumXY / pixelCount) - (meanX * meanY)

    const theta = 0.5 * Math.atan2(2 * varXY, varXX - varYY)
    const c = Math.cos(theta)
    const s = Math.sin(theta)

    let minU = Number.MAX_VALUE, maxU = -Number.MAX_VALUE
    let minV = Number.MAX_VALUE, maxV = -Number.MAX_VALUE

    // Need a second pass/scan for OBB extents? 
    // We can't do it in first pass because we didn't know theta. 
    // We scan boundary/pixels again? Or just projected BB corners? NO, need tight fit.
    // Scan step can be larger for envelopes.
    const scanStep = 4
    for (let y = minY; y <= maxY; y += scanStep) {
        for (let x = minX; x <= maxX; x += scanStep) {
            if (imgData[(y * w + x) * 4 + 3] > 20) {
                const u = x * c + y * s
                const v = -x * s + y * c
                if (u < minU) minU = u
                if (u > maxU) maxU = u
                if (v < minV) minV = v
                if (v > maxV) maxV = v
            }
        }
    }

    // Add margin to OBB? User said "greater than".
    const margin = 2
    minU -= margin; maxU += margin; minV -= margin; maxV += margin;

    const cornersUV = [
        { u: minU, v: minV }, { u: maxU, v: minV },
        { u: maxU, v: maxV }, { u: minU, v: maxV }
    ]
    const obbQuad = cornersUV.map(p => ({
        x: p.u * c - p.v * s,
        y: p.u * s + p.v * c
    }))
    // Sort OBB (TL, TR, BR, BL)
    obbQuad.sort((a, b) => a.y - b.y)
    const obbTop = obbQuad.slice(0, 2).sort((a, b) => a.x - b.x)
    const obbBot = obbQuad.slice(2, 4).sort((a, b) => a.x - b.x)
    const sortedOBB = [obbTop[0], obbTop[1], obbBot[1], obbBot[0]]

    // --- Selection Logic: Check Fit ---
    // Check if Manhattan Quad "cuts" the mask (Significant Under-segmentation).
    // If Manhattan Quad works, it's preferred (Perspective).
    // If it fails (Many mask pixels outside), fallback to OBB (Enclosing) OR AABB (Simple).

    // Optimization: Inflate the Manhattan Quad slightly for the check.
    // This handles anti-aliasing or slight edge noise that would otherwise count as "missed".
    // We want to penalize *gross* mismatches (concave shapes), not 1px border errors.

    // 1. Calc Centroid
    const cx = (tl.x + tr.x + br.x + bl.x) / 4
    const cy = (tl.y + tr.y + br.y + bl.y) / 4

    // 2. Inflate
    const inflate = 5 // pixels
    const testQuad = mQuad.map(p => {
        const dx = p.x - cx
        const dy = p.y - cy
        const len = Math.sqrt(dx * dx + dy * dy)
        if (len === 0) return p
        return {
            x: p.x + (dx / len) * inflate,
            y: p.y + (dy / len) * inflate
        }
    })

    let missedPixels = 0
    let checkCount = 0

    // Helper: Point in Polygon (Ray casting)
    function isInside(p, polygon) {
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

    // Sample mask to check coverage
    const checkStep = 8
    for (let y = minY; y <= maxY; y += checkStep) {
        for (let x = minX; x <= maxX; x += checkStep) {
            if (imgData[(y * w + x) * 4 + 3] > 20) {
                checkCount++
                // Check against INFLATED quad
                if (!isInside({ x, y }, testQuad)) {
                    missedPixels++
                }
            }
        }
    }

    const missRate = checkCount > 0 ? missedPixels / checkCount : 0

    // Threshold: Increased to 3.0% to be more tolerant of slight curvature/perspective distortion.
    // T-shirts usually miss > 10% when fitted with a tight quad.
    const useEnclosing = missRate > 0.03

    let newQuad = mQuad

    if (useEnclosing) {
        // We need an enclosing box. Choice between OBB (Tightest) and AABB (Simplest).
        // User prefers Simple (AABB) for upright objects (mugs, bottles) even if OBB is slightly tighter.

        const aabbW = maxX - minX
        const aabbH = maxY - minY
        const aabbArea = aabbW * aabbH

        const obbW = maxU - minU
        const obbH = maxV - minV
        const obbArea = obbW * obbH // Approximation, valid since U,V are orthogonal

        // Ratio: How much larger is the AABB?
        // If AABB is within 15% of OBB area, we assume the object is effectively upright 
        // and the "rotation" is just noise or asymmetry (like a handle).
        const ratio = aabbArea / (obbArea || 1)

        if (ratio < 1.15) {
            // Prefer AABB
            newQuad = [
                { x: minX, y: minY }, // TL
                { x: maxX, y: minY }, // TR
                { x: maxX, y: maxY }, // BR
                { x: minX, y: maxY }  // BL
            ]
        } else {
            // Object is significantly diagonal/rotated, use OBB
            newQuad = sortedOBB
        }
    }
    let newCPs = [null, null, null, null] // Reset CPs

    // If empty or reset requested (Or just generally applying the fit)
    if (currentQuad.length === 0 || forceReset) {
        // Logic is same: we are SETTING the quad.
    } else {
        // Logic is same: we are REPLACING the quad with the fitted one.
    }

    return { quad: newQuad, cps: newCPs }
}

export async function generatePreview(baseImg, sampleImage, maskCanvas, state) {
    const {
        maskQuadrilateral, maskControlPoints, warpVectors, printArea,
        ui: { placement, verticalAlign, horizontalAlign, displacementScale, enableSampleImage, productColor, edgeSoftness },
        activeTransformMode
    } = state

    const hasSampleImage = !!sampleImage

    // 1. We use a real image ONLY if enabled AND uploaded.
    const shouldUseRealImage = enableSampleImage && hasSampleImage

    // 2. We show the mesh ONLY if Warping mode is active.
    const isWarpingActive = activeTransformMode === 'warping'

    // Optimization: If there is no real image to show AND we are not warping (no mesh) AND no product color, 
    // then there is nothing to render.
    if (!shouldUseRealImage && !isWarpingActive && !productColor) {
        return null
    }

    // Prepare Input Image: Use sample if valid, otherwise dummy transparent canvas
    let productImg = shouldUseRealImage ? sampleImage : null
    if (!productImg) {
        const dummy = document.createElement('canvas')
        dummy.width = baseImg.naturalWidth
        dummy.height = baseImg.naturalHeight
        productImg = dummy
    }

    // Brightness Correction (Match Generator)
    if (shouldUseRealImage && productImg) {
        try {
            // Use the quad to define the area for brightness sampling
            // We normalize the points as getBrightnessCorrection expects 0-1 range
            const normQuad = state.maskQuadrilateral.map(p => ({
                x: p.x / baseImg.naturalWidth,
                y: p.y / baseImg.naturalHeight
            }))

            const configForBrightness = {
                mask: { points: normQuad }
            }

            // Pass null for maskImg to force using the points
            const brightnessFactor = getBrightnessCorrection(baseImg, null, configForBrightness)

            if (brightnessFactor !== 1) {
                const tempC = document.createElement('canvas')
                tempC.width = productImg.width
                tempC.height = productImg.height
                const tempCtx = tempC.getContext('2d')
                tempCtx.filter = `brightness(${brightnessFactor})`
                tempCtx.drawImage(productImg, 0, 0)
                productImg = tempC
            }
        } catch (e) {
            console.warn('Preview brightness correction failed', e)
        }
    }

    const previewCanvas = document.createElement('canvas')
    previewCanvas.width = baseImg.naturalWidth
    previewCanvas.height = baseImg.naturalHeight
    const prevCtx = previewCanvas.getContext('2d')
    prevCtx.imageSmoothingEnabled = true
    prevCtx.imageSmoothingQuality = 'high'

    // Prepare Mask (Smoothed if needed)
    let effectiveMaskCanvas = maskCanvas
    const softness = edgeSoftness || 0
    if (softness > 0) {
        const smoothed = document.createElement('canvas')
        smoothed.width = previewCanvas.width
        smoothed.height = previewCanvas.height
        const sCtx = smoothed.getContext('2d')
        sCtx.drawImage(maskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)
        applySmartSmoothing(sCtx, previewCanvas.width, previewCanvas.height, softness)
        effectiveMaskCanvas = smoothed
    }

    // Draw Base Image
    prevCtx.drawImage(baseImg, 0, 0, baseImg.naturalWidth, baseImg.naturalHeight)

    // Apply Product Color (if set)


    // Transform Product
    let transformedCanvas = null

    // Resolve Auto Mode
    let fit = placement
    if (placement === 'auto') {
        const hasTransparency = transformEngine.detectTransparency(productImg)
        fit = hasTransparency ? 'fit' : 'cover'
    }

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

        const pTL = getPointAtUV(printArea.x, printArea.y, scaledQuad)
        const pTR = getPointAtUV(printArea.x + printArea.w, printArea.y, scaledQuad)
        const pBL = getPointAtUV(printArea.x, printArea.y + printArea.h, scaledQuad)
        const pBR = getPointAtUV(printArea.x + printArea.w, printArea.y + printArea.h, scaledQuad)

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
    let displacementMap = null
    if (displacementScale > 0) {
        const dispCanvas = document.createElement('canvas')
        dispCanvas.width = baseImg.naturalWidth
        dispCanvas.height = baseImg.naturalHeight
        const dispCtx = dispCanvas.getContext('2d')
        dispCtx.drawImage(baseImg, 0, 0)

        // Apply Fold Exclusion Mask
        if (state.foldExclusionCanvas) {
            const dData = dispCtx.getImageData(0, 0, dispCanvas.width, dispCanvas.height)
            const eCtx = state.foldExclusionCanvas.getContext('2d')
            const eData = eCtx.getImageData(0, 0, dispCanvas.width, dispCanvas.height).data

            for (let i = 0; i < dData.data.length; i += 4) {
                if (eData[i + 3] > 0) {
                    dData.data[i] = 128
                    dData.data[i + 1] = 128
                    dData.data[i + 2] = 128
                }
            }
            dispCtx.putImageData(dData, 0, 0)
        }

        displacementMap = dispCtx.getImageData(0, 0, baseImg.naturalWidth, baseImg.naturalHeight)
    }

    const type = maskControlPoints.some(cp => cp !== null) ? 'bend' : 'perspective'

    if (type === 'bend') {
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
            showGrid: isWarpingActive,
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
            showGrid: isWarpingActive,
            displacementMap,
            displacementScale
        })
    }

    if (transformedCanvas) {
        // 1.5 Apply Product Color (With Knockout)
        if (productColor) {
            const colorCanvas = document.createElement('canvas')
            colorCanvas.width = baseImg.naturalWidth
            colorCanvas.height = baseImg.naturalHeight
            const colorCtx = colorCanvas.getContext('2d')

            // Fill with color
            colorCtx.fillStyle = productColor
            colorCtx.fillRect(0, 0, colorCanvas.width, colorCanvas.height)

            if (fit === 'cover') {
                // KNOCKOUT: Remove color where graphic exists (Only for Cover mode to preserve brightness)
                colorCtx.globalCompositeOperation = 'destination-out'

                // MODE: COVER -> Prioritize killing bleed (Dilation)
                const scaleFactor = Math.max(baseImg.naturalWidth, baseImg.naturalHeight) / 1000
                const dilationRadius = Math.max(2, Math.ceil(2 * scaleFactor))
                for (let ox = -dilationRadius; ox <= dilationRadius; ox++) {
                    for (let oy = -dilationRadius; oy <= dilationRadius; oy++) {
                        if (transformedCanvas.width === baseImg.naturalWidth) colorCtx.drawImage(transformedCanvas, ox, oy)
                        else colorCtx.drawImage(transformedCanvas, ox, oy, baseImg.naturalWidth, baseImg.naturalHeight)
                    }
                }
            }

            // Mask to Clipping Mask
            colorCtx.globalCompositeOperation = 'destination-in'
            colorCtx.drawImage(effectiveMaskCanvas, 0, 0, colorCanvas.width, colorCanvas.height)

            // Blend with Base (Multiply)
            prevCtx.save()
            prevCtx.globalCompositeOperation = 'multiply'
            prevCtx.drawImage(colorCanvas, 0, 0)
            prevCtx.restore()
        }

        // Refine Edges
        const erosion = fit === 'cover' ? 1 : 0
        transformedCanvas = refineEdge(transformedCanvas, erosion, 1)

        if (shouldUseRealImage) {
            // SCENARIO 1: Real Image. Apply Masking & Shading.

            // Apply Clipping Mask (Raster)
            const tempCtx = document.createElement('canvas').getContext('2d')
            tempCtx.canvas.width = previewCanvas.width
            tempCtx.canvas.height = previewCanvas.height

            // Draw Mask
            tempCtx.drawImage(effectiveMaskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

            // Composite Product
            tempCtx.globalCompositeOperation = 'source-in'
            tempCtx.drawImage(transformedCanvas, 0, 0)

            // Draw to Preview
            prevCtx.drawImage(tempCtx.canvas, 0, 0)
        } else {
            // SCENARIO 2: No Real Image (e.g. Unchecked).
            // Draw Raw Output. If debug=true, this is the wireframe on transparent.
            prevCtx.drawImage(transformedCanvas, 0, 0)
        }
    } else {
        // FALLBACK: If no graphic, still render product color if set
        if (productColor) {
            const colorCanvas = document.createElement('canvas')
            colorCanvas.width = baseImg.naturalWidth
            colorCanvas.height = baseImg.naturalHeight
            const colorCtx = colorCanvas.getContext('2d')

            // Fill with color
            colorCtx.fillStyle = productColor
            colorCtx.fillRect(0, 0, colorCanvas.width, colorCanvas.height)

            // Mask to Clipping Mask
            colorCtx.globalCompositeOperation = 'destination-in'
            colorCtx.drawImage(effectiveMaskCanvas, 0, 0, colorCanvas.width, colorCanvas.height)

            // Blend with Base (Multiply)
            prevCtx.save()
            prevCtx.globalCompositeOperation = 'multiply'
            prevCtx.drawImage(colorCanvas, 0, 0)
            prevCtx.restore()
        }
    }


    // Apply Shading (ONLY for real images)
    if (shouldUseRealImage) {
        // SCENARIO 1: Real Image. Apply Masking & Shading.

        const scaleFactor = Math.max(previewCanvas.width, previewCanvas.height) / 1024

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

        // Calculate Average Luminance (Restricted to Mask Bounding Box)
        // This matches mockupRenderer.js logic to avoid background influencing the shading
        const avgLum = calculateAverageLuminance(baseImg, maskCanvas, {})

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
        shadingCtx.drawImage(effectiveMaskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

        prevCtx.save()
        prevCtx.globalCompositeOperation = 'hard-light'
        prevCtx.globalAlpha = 1.0
        prevCtx.drawImage(shadingCanvas, 0, 0)
        prevCtx.restore()

        // Texture (High Pass) - Match Generator
        const texCanvas = document.createElement('canvas')
        texCanvas.width = previewCanvas.width
        texCanvas.height = previewCanvas.height
        const texCtx = texCanvas.getContext('2d')

        const blurCanvas = document.createElement('canvas')
        blurCanvas.width = previewCanvas.width
        blurCanvas.height = previewCanvas.height
        const blurCtx = blurCanvas.getContext('2d')
        blurCtx.filter = `blur(${2 * scaleFactor}px)`
        blurCtx.drawImage(baseImg, 0, 0)
        const blurData = blurCtx.getImageData(0, 0, previewCanvas.width, previewCanvas.height).data
        const texID = texCtx.createImageData(previewCanvas.width, previewCanvas.height)
        const tData = texID.data

        for (let i = 0; i < baseData.length; i += 4) {
            const grayOrig = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
            const grayBlur = blurData[i] * 0.299 + blurData[i + 1] * 0.587 + blurData[i + 2] * 0.114
            let highPass = (grayOrig - grayBlur) * 2.0 + 128
            highPass = Math.max(0, Math.min(255, highPass))
            tData[i] = highPass; tData[i + 1] = highPass; tData[i + 2] = highPass; tData[i + 3] = 255;
        }
        texCtx.putImageData(texID, 0, 0)

        if (transformedCanvas) {
            texCtx.globalCompositeOperation = 'destination-in'
            texCtx.drawImage(transformedCanvas, 0, 0, previewCanvas.width, previewCanvas.height)
        }

        texCtx.globalCompositeOperation = 'destination-in'
        texCtx.drawImage(effectiveMaskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

        prevCtx.save()
        prevCtx.globalCompositeOperation = 'hard-light'
        prevCtx.globalAlpha = 0.6
        prevCtx.drawImage(texCanvas, 0, 0)
        prevCtx.restore()

        // Highlights (Screen) - Match Generator
        const hlCanvas = document.createElement('canvas')
        hlCanvas.width = previewCanvas.width
        hlCanvas.height = previewCanvas.height
        const hlCtx = hlCanvas.getContext('2d')
        const hlID = hlCtx.createImageData(previewCanvas.width, previewCanvas.height)
        const hData = hlID.data
        const hlThreshold = Math.min(240, avgLum + 50)

        for (let i = 0; i < baseData.length; i += 4) {
            const gray = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
            let val = 0
            if (gray > hlThreshold) {
                val = (gray - hlThreshold) * 2
            }
            hData[i] = val; hData[i + 1] = val; hData[i + 2] = val; hData[i + 3] = 255
        }
        hlCtx.putImageData(hlID, 0, 0)

        const softHlCanvas = document.createElement('canvas')
        softHlCanvas.width = previewCanvas.width
        softHlCanvas.height = previewCanvas.height
        const softHlCtx = softHlCanvas.getContext('2d')
        softHlCtx.filter = `blur(${5 * scaleFactor}px)`
        softHlCtx.drawImage(hlCanvas, 0, 0)

        if (transformedCanvas) {
            softHlCtx.globalCompositeOperation = 'destination-in'
            softHlCtx.drawImage(transformedCanvas, 0, 0, previewCanvas.width, previewCanvas.height)
        }

        softHlCtx.globalCompositeOperation = 'destination-in'
        softHlCtx.drawImage(effectiveMaskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

        prevCtx.save()
        prevCtx.globalCompositeOperation = 'screen'
        prevCtx.globalAlpha = 0.4
        prevCtx.drawImage(softHlCanvas, 0, 0)
        prevCtx.restore()
    }

    const blendedImage = new Image()
    blendedImage.src = previewCanvas.toDataURL()
    await new Promise(resolve => {
        blendedImage.onload = resolve
    })

    return blendedImage
}



function refineEdge(canvas, erosion = 2, blur = 1) {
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
}
