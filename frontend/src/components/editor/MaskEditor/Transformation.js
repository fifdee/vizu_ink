import { convexHull, fitImageToArea } from '../../../utils/geometry.js'

import { transformEngine } from '../../../services/transformEngine.js'
import { getPointAtUV } from './Shared.js'
import { getBrightnessCorrection, applySmartSmoothing } from '../../../services/mockupRenderer.js'
import { calculateAverageLuminance, generateShadingLayer, generateTextureLayer } from '../../../services/renderingUtils.js'

import { classifyTags } from './TagKeywords.js'

// --- Helper Functions for Quadrangle Fitting ---

/**
 * Finds the intersection point of two infinite lines defined by (p1, p2) and (p3, p4).
 * Returns null if lines are parallel.
 */
function getLineIntersection(p1, p2, p3, p4) {
    const x1 = p1.x, y1 = p1.y
    const x2 = p2.x, y2 = p2.y
    const x3 = p3.x, y3 = p3.y
    const x4 = p4.x, y4 = p4.y

    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    if (Math.abs(denom) < 1e-9) return null // Lines are parallel

    const intersectX = ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / denom
    const intersectY = ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / denom
    return { x: intersectX, y: intersectY }
}

/**
 * Calculates area of a triangle given 3 vertices.
 */
function triangleArea(p1, p2, p3) {
    return 0.5 * Math.abs(p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y))
}

/**
 * Finds a tight enclosing general quadrangle for mask pixels using
 * iterative convex hull reduction (Visvalingam-Whyatt style).
 * Used for screens, wall art, canvases, etc.
 */
function findEnclosingQuad(maskCanvas, maskCtx) {
    const w = maskCanvas.width
    const h = maskCanvas.height
    const imgData = maskCtx.getImageData(0, 0, w, h).data

    // 1. Collect hull points (boundary pixels)
    const points = []
    const step = 4 // Sample rate for performance
    for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
            if (imgData[(y * w + x) * 4 + 3] > 20) {
                points.push({ x, y })
            }
        }
    }

    if (points.length < 4) return null

    // 2. Calculate Convex Hull (Monotone Chain)
    let poly = convexHull(points)

    if (poly.length <= 4) {
        // Already 4 or fewer points, just use them
        while (poly.length < 4) poly.push(poly[0]) // Pad if needed
        return poly.slice(0, 4)
    }

    // 3. Iteratively reduce sides until 4 remain
    while (poly.length > 4) {
        let minAddedArea = Infinity
        let bestReductionIdx = -1
        let bestNewVertex = null
        const n = poly.length

        // Try removing edge connecting poly[i] and poly[i+1]
        for (let i = 0; i < n; i++) {
            // Identify vertices involved in extending neighbors
            const pPrev = poly[(i - 1 + n) % n]      // Point before current edge
            const pCurr = poly[i]                     // Start of current edge
            const pNext = poly[(i + 1) % n]           // End of current edge
            const pNextNext = poly[(i + 2) % n]       // Point after current edge

            // Find intersection of line(pPrev, pCurr) and line(pNext, pNextNext)
            const intersect = getLineIntersection(pPrev, pCurr, pNext, pNextNext)
            if (!intersect) continue  // Parallel neighboring sides, skip

            // The area added by this reduction is the triangle formed by the
            // removed edge and the new intersection point.
            const addedArea = triangleArea(pCurr, pNext, intersect)
            if (addedArea < minAddedArea) {
                minAddedArea = addedArea
                bestReductionIdx = i
                bestNewVertex = intersect
            }
        }

        if (bestReductionIdx === -1) break

        // Apply the best reduction found in this pass
        const idx1 = bestReductionIdx
        const idx2 = (bestReductionIdx + 1) % poly.length

        // Remove higher index first to avoid shifting issues (matching Python's pop logic)
        if (idx2 > idx1) {
            poly.splice(idx2, 1)  // Remove idx2 first (higher)
            poly.splice(idx1, 1)  // Then remove idx1
            // Insert new vertex at the position of the first removed point
            poly.splice(idx1, 0, bestNewVertex)
        } else {
            // idx2 is 0 and idx1 is the last element (wrap-around case)
            poly.splice(idx1, 1)  // Remove last element first
            poly.splice(idx2, 1)  // Then remove index 0
            // Insert at index 0
            poly.splice(0, 0, bestNewVertex)
        }
    }

    return poly.slice(0, 4)
}

/**
 * Simple Axis-Aligned Bounding Box (AABB) - non-rotated rectangle.
 * Used for apparel and irregular shapes.
 */
export function fitTransformToMaskAABB(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset = false) {
    const w = maskCanvas.width
    const h = maskCanvas.height
    const imgData = maskCtx.getImageData(0, 0, w, h).data

    // Find bounding box
    let minX = w, minY = h, maxX = 0, maxY = 0
    const step = 2

    for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
            if (imgData[(y * w + x) * 4 + 3] > 20) {
                if (x < minX) minX = x
                if (x > maxX) maxX = x
                if (y < minY) minY = y
                if (y > maxY) maxY = y
            }
        }
    }

    if (maxX <= minX || maxY <= minY) {
        return { quad: currentQuad, cps: currentCPs }
    }

    // Create AABB quad [TL, TR, BR, BL]
    const quad = [
        { x: minX, y: minY }, // TL
        { x: maxX, y: minY }, // TR
        { x: maxX, y: maxY }, // BR
        { x: minX, y: maxY }  // BL
    ]

    return { quad, cps: [null, null, null, null] }
}

/**
 * Enclosing Quadrangle using iterative convex hull reduction.
 * Used for screens, wall art, canvases, etc.
 */
export function fitTransformToMaskQuadrangle(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset = false) {
    const quad = findEnclosingQuad(maskCanvas, maskCtx)

    if (!quad || quad.length < 4) {
        return { quad: currentQuad, cps: currentCPs }
    }

    // Sort clockwise starting from top-left
    const center = {
        x: (quad[0].x + quad[1].x + quad[2].x + quad[3].x) / 4,
        y: (quad[0].y + quad[1].y + quad[2].y + quad[3].y) / 4
    }

    quad.sort((a, b) => Math.atan2(a.y - center.y, a.x - center.x) - Math.atan2(b.y - center.y, b.x - center.x))

    // Find top-left (closest to origin)
    let bestIdx = 0
    let minD = Infinity
    for (let i = 0; i < 4; i++) {
        const d = quad[i].x ** 2 + quad[i].y ** 2
        if (d < minD) { minD = d; bestIdx = i }
    }

    const sortedQuad = [
        quad[bestIdx],
        quad[(bestIdx + 1) % 4],
        quad[(bestIdx + 2) % 4],
        quad[(bestIdx + 3) % 4]
    ]

    return { quad: sortedQuad, cps: [null, null, null, null] }
}



function fitTransformToMaskLogic(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset = false, context = {}) {
    const { tags } = context || {}

    // 1. Classification
    const category = classifyTags(tags)
    console.log('[UniversalFit] Context:', { tags, category })

    // 2. Dispatch
    if (category === 'screen') {
        // Use the new enclosing quadrangle algorithm (matches Python script)
        return fitTransformToMaskQuadrangle(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset)
    } else if (category === 'apparel') {
        // Use simple AABB for apparel
        return fitTransformToMaskAABB(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset)
    }

    // 3. Fallback / Heuristic
    // Try Quadrangle first. If it fits well (coverage > 95%), use it.
    // If it leaves too much mask uncovered (like a T-shirt), fall back to AABB.

    // Try Quadrangle first (for screens, canvases, etc.)
    const quadrangleResult = fitTransformToMaskQuadrangle(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset)

    // Estimate mask solidity from sampled pixels.
    const w = maskCanvas.width
    const h = maskCanvas.height
    // Re-declare step and pixelCount as they are scoped to this block or unique
    const step = 8
    let pixelCount = 0
    const data = maskCtx.getImageData(0, 0, w, h).data
    for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
            if (data[(y * w + x) * 4 + 3] > 20) pixelCount++
        }
    }
    // Estimated real pixel count (since we stepped)
    const estPixels = pixelCount * (step * step)
    const hullArea = quadrangleResult.hullArea || estPixels // Fallback if missing

    const solidity = estPixels / (hullArea || 1)
    console.log('[UniversalFit] Solidity Check:', { estPixels, hullArea, solidity })

    // Heuristic:
    // Screens (Convex) -> Solidity ~ 0.95 - 1.0
    // Apparel (Concave) -> Solidity < 0.90 (e.g. T-shirt 0.7-0.8)
    // If Solidity is low, it's likely Apparel.

    if (solidity < 0.88) {
        console.log('[UniversalFit] Low Solidity -> Fallback to AABB')
        return fitTransformToMaskAABB(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset)
    }

    // Check coverage of perspective result
    // We reuse check logic? Or implement simple check here.
    // To respect performance, we do a quick check.

    const quad = quadrangleResult.quad
    if (!quad || quad.length < 4) {
        return fitTransformToMaskAABB(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset)
    }

    // Quick Polygon Test
    // Let's copy simple check logic or assume if Perspective fails it returns currentQuad.

    // Heuristic: If perspective result is very different from Blob result?
    // Let's implement a simple coverage check using `maskCtx`

    // Actually, `checkMaskCoverage` is imported in index.js, maybe we can export it from Shared.js?
    // Let's assume we can trust the Perspective Fit to be "tight".
    // If the object is a T-Shirt (Blob), Perspective Fit (convex hull peaks) might cut off sleeves or be weird?
    // Actually, Convex Hull fit on a T-Shirt is often okay, but "4 corners" assumption fails.
    // The "4 Distance Peaks" logic on a T-Shirt might pick: Neck, Sleeve L, Sleeve R, Waist.
    // The resulting Quad (Neck -> Sleeve -> Sleeve -> Waist) would cut through the shoulders!
    // So the "Missed Pixels" (Shoulders) would be high.

    // Let's run a quick coverage check here.
    // w, h, step, data are already defined above
    let missed = 0
    let total = 0
    // reuse data from above

    // Helper ray-cast
    const isInside = (p, polygon) => {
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

    // Optimization: Inflate the Perspective Quad slightly for the check.
    // This handles anti-aliasing or slight edge noise (rounded corners) that would otherwise count as "missed".
    const inflate = 5 // pixels
    const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) / 4
    const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) / 4

    const testQuad = quad.map(p => {
        const dx = p.x - cx
        const dy = p.y - cy
        const len = Math.sqrt(dx * dx + dy * dy)
        if (len === 0) return p
        return {
            x: p.x + (dx / len) * inflate,
            y: p.y + (dy / len) * inflate
        }
    })

    for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
            if (data[(y * w + x) * 4 + 3] > 20) {
                total++
                if (!isInside({ x, y }, testQuad)) missed++
            }
        }
    }

    // If Perspective Fit misses > 5% of pixels, it's likely a bad fit (cutting off parts).
    // With inflation, rounded corners should now PASS this check (low miss rate).
    console.log('[UniversalFit] Heuristic Check:', { total, missed, rate: missed / total, threshold: 0.05 })
    if (total > 0 && (missed / total) > 0.05) {
        // Fallback to AABB
        return fitTransformToMaskAABB(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset)
    }

    return quadrangleResult
}

/**
 * Main fitting function with mode support.
 * @param {string} mode - 'auto' (default), 'aabb', or 'quadrangle'
 */
export function fitTransformToMask(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset = false, context = {}) {
    const { mode = 'auto', tags } = context

    let result

    if (mode === 'aabb') {
        // Force simple rectangular bounding box
        result = fitTransformToMaskAABB(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset)
    } else if (mode === 'quadrangle') {
        // Force enclosing quadrangle algorithm
        result = fitTransformToMaskQuadrangle(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset)
    } else {
        // Auto mode: use tag classification
        result = fitTransformToMaskLogic(maskCanvas, maskCtx, currentQuad, currentCPs, forceReset, context)

        // The logic function already handles its own selection, but doesn't apply dilation
        // We apply dilation below for consistency
    }

    // Apply uniform 10px dilation to all results
    if (result && result.quad && result.quad.length === 4) {
        const amount = 10
        const cx = (result.quad[0].x + result.quad[1].x + result.quad[2].x + result.quad[3].x) / 4
        const cy = (result.quad[0].y + result.quad[1].y + result.quad[2].y + result.quad[3].y) / 4

        result.quad = result.quad.map(p => {
            const dx = p.x - cx
            const dy = p.y - cy
            const len = Math.sqrt(dx * dx + dy * dy)
            if (len === 0) return p
            return {
                x: p.x + (dx / len) * amount,
                y: p.y + (dy / len) * amount
            }
        })
    }
    return result
}

export function fitPrintAreaToMask(maskCtx, width, height, quad, safetyMargin = 0.15) {
    const imgData = maskCtx.getImageData(0, 0, width, height).data

    // Helper: Check if a UV point is inside the mask
    const isUVInside = (u, v) => {
        const p = getPointAtUV(u, v, quad)
        const px = Math.floor(p.x)
        const py = Math.floor(p.y)
        if (px < 0 || px >= width || py < 0 || py >= height) return false
        return imgData[(py * width + px) * 4 + 3] > 20
    }

    // 1. Find Seed (Center 0.5)
    let seedU = 0.5, seedV = 0.5
    if (!isUVInside(seedU, seedV)) {
        const candidates = [
            { u: 0.5, v: 0.4 }, { u: 0.5, v: 0.6 },
            { u: 0.4, v: 0.5 }, { u: 0.6, v: 0.5 },
            { u: 0.5, v: 0.3 }, { u: 0.5, v: 0.7 }
        ]
        const valid = candidates.find(c => isUVInside(c.u, c.v))
        if (valid) {
            seedU = valid.u; seedV = valid.v
        } else {
            return { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
        }
    }

    // Shared Helper: Check if a strip is valid WITH TOLERANCE
    const isStripValid = (u1, v1, u2, v2, side, val) => {
        const uStart = side === 'left' || side === 'right' ? val : u1
        const uEnd = side === 'left' || side === 'right' ? val : u2
        const vStart = side === 'top' || side === 'bottom' ? val : v1
        const vEnd = side === 'top' || side === 'bottom' ? val : v2

        const checks = 20
        let failures = 0
        for (let i = 0; i <= checks; i++) {
            const t = i / checks
            const u = uStart + (uEnd - uStart) * t
            const v = vStart + (vEnd - vStart) * t
            if (!isUVInside(u, v)) failures++
        }
        return (failures / (checks + 1)) <= 0.1 // 10% tolerance
    }

    // CORE LOGIC: Run expansion with priority
    const runExpansion = (priority) => {
        let u1 = seedU, v1 = seedV, u2 = seedU, v2 = seedV
        const step = 0.005
        const maxIter = 200

        const expandSide = (side) => {
            if (side === 'left') {
                if (u1 - step > 0 && isStripValid(u1, v1, u2, v2, 'left', u1 - step)) { u1 -= step; return true; }
            } else if (side === 'right') {
                if (u2 + step < 1 && isStripValid(u1, v1, u2, v2, 'right', u2 + step)) { u2 += step; return true; }
            } else if (side === 'top') {
                if (v1 - step > 0 && isStripValid(u1, v1, u2, v2, 'top', v1 - step)) { v1 -= step; return true; }
            } else if (side === 'bottom') {
                if (v2 + step < 1 && isStripValid(u1, v1, u2, v2, 'bottom', v2 + step)) { v2 += step; return true; }
            }
            return false
        }

        let blockedL = false, blockedR = false, blockedT = false, blockedB = false

        // Loop 1: Priority
        for (let i = 0; i < maxIter; i++) {
            let expanded = false
            if (priority === 'vertical' || priority === 'balanced') {
                if (!blockedT && expandSide('top')) expanded = true; else blockedT = true;
                if (!blockedB && expandSide('bottom')) expanded = true; else blockedB = true;
            }
            if (priority === 'horizontal' || priority === 'balanced') {
                if (!blockedL && expandSide('left')) expanded = true; else blockedL = true;
                if (!blockedR && expandSide('right')) expanded = true; else blockedR = true;
            }
            if (!expanded && priority !== 'balanced') break
            if (!expanded && priority === 'balanced') break
        }

        // Loop 2: Remainder
        if (priority !== 'balanced') {
            if (priority === 'vertical') { blockedL = false; blockedR = false; }
            if (priority === 'horizontal') { blockedT = false; blockedB = false; }

            for (let i = 0; i < maxIter; i++) {
                let expanded = false
                if (priority === 'vertical') {
                    if (!blockedL && expandSide('left')) expanded = true; else blockedL = true;
                    if (!blockedR && expandSide('right')) expanded = true; else blockedR = true;
                } else if (priority === 'horizontal') {
                    if (!blockedT && expandSide('top')) expanded = true; else blockedT = true;
                    if (!blockedB && expandSide('bottom')) expanded = true; else blockedB = true;
                }
                if (!expanded) break
            }
        }

        return { u1, v1, u2, v2, area: (u2 - u1) * (v2 - v1) }
    }

    // Run Strategies
    const rV = runExpansion('vertical')   // Prefer Tall (Torso)
    const rH = runExpansion('horizontal') // Prefer Wide (Sleeves)
    const rB = runExpansion('balanced')   // Standard

    // SELECT WINNER
    // Simple Area maximization fails for T-shirts because the "Sleeve Strip" (Horizontal) 
    // can technically be larger in pixel area than the "Torso Box" (Vertical).
    // However, users semantically prefer the Torso Box.
    // HEURISTIC: Prefer Vertical/Balanced result unless Horizontal is SIGNIFICANTLY larger.

    // 1. Start with Vertical result as baseline
    let best = rV

    // 2. Check Balanced (Usually similar to V or H, but if it found a weird median)
    if (rB.area > best.area * 1.1) best = rB; // Only switch if 10% better

    // 3. Check Horizontal
    // The Sleeve Strip is usually only ~10-15% bigger than Torso but keeps bad aspect ratio.
    // We require Horizontal to be > 25% bigger to win, implying the object IS a wide rectangle.
    if (rH.area > best.area * 1.25) best = rH;

    let winner = best

    // 4. Apply safety margin to Winner
    const w = winner.u2 - winner.u1
    const h = winner.v2 - winner.v1

    // Margins: Symmetric 15%
    const safetyMarginX = 0.15
    const safetyMarginY = 0.15

    const pw = w * (safetyMarginX / 2)
    const ph = h * (safetyMarginY / 2)

    return {
        x: Math.max(0, winner.u1 + pw),
        y: Math.max(0, winner.v1 + ph),
        w: Math.max(0.01, w - pw * 2),
        h: Math.max(0.01, h - ph * 2)
    }
}


export async function generatePreview(baseImg, sampleImage, maskCanvas, state) {
    const {
        maskQuadrilateral, maskControlPoints, warpVectors, printArea, warpBox, warpBoxSplits, perspectiveCells,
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
    // Default to 1.5 if undefined (match mockupRenderer)
    const softness = (edgeSoftness !== undefined) ? edgeSoftness : 1.5;

    if (softness > 0) {
        const smoothed = document.createElement('canvas')
        smoothed.width = previewCanvas.width
        smoothed.height = previewCanvas.height
        const sCtx = smoothed.getContext('2d')
        sCtx.drawImage(maskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)
        // Pass defaults (Contrast 1.5, Threshold 0.5)
        await applySmartSmoothing(sCtx, previewCanvas.width, previewCanvas.height, softness, 1.5, 0.5)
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

        const { x: drawX, y: drawY, width: drawW, height: drawH } = fitImageToArea(
            imgAspect, screenAspect, { x: paX, y: paY, w: paW, h: paH }, verticalAlign, horizontalAlign
        )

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

        // Dynamic blur to match Generator (Nyquist-aware)
        const segmentCount = 100;
        const blurRadius = Math.max(1, Math.floor(baseImg.naturalWidth / (segmentCount * 2)));

        dispCtx.filter = `blur(${blurRadius}px)`;
        dispCtx.drawImage(baseImg, 0, 0);
        dispCtx.filter = 'none';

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

    // Get Mask Data for Gradient Clamping
    const maskDataC = document.createElement('canvas');
    maskDataC.width = baseImg.naturalWidth;
    maskDataC.height = baseImg.naturalHeight;
    const mDCtx = maskDataC.getContext('2d');
    mDCtx.drawImage(effectiveMaskCanvas, 0, 0, baseImg.naturalWidth, baseImg.naturalHeight);
    const displacementMapMask = mDCtx.getImageData(0, 0, baseImg.naturalWidth, baseImg.naturalHeight);


    // Use 'bend' transform if:
    // 1. Control points exist (curved edges)
    // 2. Warp box splits exist (split boxes)
    // 3. Warp box is not full-size (custom warp box region)
    const hasControlPoints = maskControlPoints.some(cp => cp !== null)
    const hasSplits = warpBoxSplits && warpBoxSplits.length > 0
    const hasCustomWarpBox = warpBox && (warpBox.x > 0 || warpBox.y > 0 || warpBox.w < 1 || warpBox.h < 1)
    const type = (hasControlPoints || hasSplits || hasCustomWarpBox) ? 'bend' : 'perspective'

    if (type === 'bend') {
        transformedCanvas = await transformEngine.applyTransform(imageToTransform, {
            type: 'bend',
            bendConfig: { points: scaledQuad, controlPoints: scaledCPs },
            warpVectors: normalizedWarpVectors,
            warpBox,
            warpBoxSplits: warpBoxSplits || [],
            canvasWidth: baseImg.naturalWidth,
            canvasHeight: baseImg.naturalHeight,
            fit: transformFit,
            verticalAlign,
            horizontalAlign,
            printArea,
            debug: false,
            showGrid: false,
            displacementMap,
            displacementMapMask, // Pass the mask
            displacementScale
        })
    } else {
        const targetPoints = scaledQuad.reduce((acc, p) => [...acc, p.x, p.y], [])
        transformedCanvas = await transformEngine.applyTransform(imageToTransform, {
            type: 'perspective',
            targetPoints: targetPoints,
            warpVectors: normalizedWarpVectors,
            perspectiveCells: perspectiveCells,
            canvasWidth: baseImg.naturalWidth,
            canvasHeight: baseImg.naturalHeight,
            fit: transformFit,
            verticalAlign,
            horizontalAlign,
            printArea,
            debug: false,
            showGrid: false,
            displacementMap,
            displacementMapMask, // Pass the mask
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
        const erosion = 0 // Disable erosion for preview to prevent black halos/gaps
        // transformedCanvas = refineEdge(transformedCanvas, erosion, 1)

        if (shouldUseRealImage) {
            // SCENARIO 1: Real Image. Apply Masking & Shading.

            // Apply Clipping Mask (Raster)
            const tempCtx = document.createElement('canvas').getContext('2d')
            tempCtx.canvas.width = previewCanvas.width
            tempCtx.canvas.height = previewCanvas.height

            // Draw Product
            tempCtx.drawImage(transformedCanvas, 0, 0)

            // Composite Mask (Destination-In)
            tempCtx.globalCompositeOperation = 'destination-in'
            tempCtx.drawImage(effectiveMaskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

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

    // ...

    // Apply Shading (ONLY for real images)
    if (shouldUseRealImage) {
        // SCENARIO 1: Real Image. Apply Masking & Shading.

        // Shared Logic: Calculate Avg Luminance
        const avgLum = calculateAverageLuminance(baseImg, maskCanvas, {})

        // Shared Logic: Generate Shading Layer
        const shadingCanvas = generateShadingLayer(baseImg, avgLum, previewCanvas.width, previewCanvas.height)
        const shadingCtx = shadingCanvas.getContext('2d')

        if (transformedCanvas) {
            shadingCtx.globalCompositeOperation = 'destination-in'
            shadingCtx.drawImage(transformedCanvas, 0, 0, previewCanvas.width, previewCanvas.height)
        }

        // Mask to Shirt (Effective Mask)
        shadingCtx.globalCompositeOperation = 'destination-in'
        shadingCtx.drawImage(effectiveMaskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

        // Erode the mask for shading to avoid edge artifacts (black halos from background)
        // DISABLED: Matches Generator fix. Erosion causes light halo/gap.
        // const safeShadingMask = refineEdge(shadingCanvas, 2, 0) // Erode by 2px

        prevCtx.save()
        prevCtx.globalCompositeOperation = 'hard-light'
        prevCtx.globalAlpha = 1.0
        prevCtx.drawImage(shadingCanvas, 0, 0)
        prevCtx.restore()

        // Shared Logic: Generate Texture Layer
        const texCanvas = generateTextureLayer(baseImg, previewCanvas.width, previewCanvas.height)
        const texCtx = texCanvas.getContext('2d')

        if (transformedCanvas) {
            texCtx.globalCompositeOperation = 'destination-in'
            texCtx.drawImage(transformedCanvas, 0, 0, previewCanvas.width, previewCanvas.height)
        }

        texCtx.globalCompositeOperation = 'destination-in'
        texCtx.globalCompositeOperation = 'destination-in'
        texCtx.drawImage(effectiveMaskCanvas, 0, 0, previewCanvas.width, previewCanvas.height)

        prevCtx.save()
        prevCtx.globalCompositeOperation = 'hard-light'
        prevCtx.globalAlpha = 0.6
        prevCtx.drawImage(texCanvas, 0, 0)
        prevCtx.restore()

    }

    const blendedImage = new Image()
    blendedImage.src = previewCanvas.toDataURL()
    await new Promise(resolve => {
        blendedImage.onload = resolve
    })

    return blendedImage
}

