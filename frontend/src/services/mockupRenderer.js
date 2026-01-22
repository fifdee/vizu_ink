import { transformEngine } from './transformEngine.js'

// Helper to yield to main thread, keeping UI responsive during heavy operations
const yieldToMain = () => new Promise(r => setTimeout(r, 0))

/**
 * Renders a mockup with the given configuration and product image.
 * Applies masking, shading, texture, and highlights.
 * * @param {Object} mockup - The mockup object containing base_image_url, mask_image, config_json, etc.
 * @param {HTMLImageElement} productImg - The loaded product image element.
 * @param {Object} options - Optional parameters.
 * @param {HTMLImageElement} [options.baseImg] - Pre-loaded base image. If not provided, it will be loaded from mockup.base_image_url.
 * @param {HTMLImageElement} [options.maskImg] - Pre-loaded mask image. If not provided, it will be loaded from mockup.mask_image.
 * @param {boolean} [options.force512] - If true, resizes the output to max 512x512 (maintaining aspect ratio).
 * @returns {Promise<{blob: Blob, url: string}>} - The generated image as a Blob and Data URL.
 */
export async function renderMockup(mockup, productImg, options = {}) {
    const tStart = performance.now()
    const renderSuffix = Math.random().toString(36).substring(2, 6)
    const renderId = `[${mockup.id}-${renderSuffix}]`
    console.log(`--- Start Render Mockup ${renderId} ---`)
    console.time(`Total Render ${renderId}`)

    // Track cumulative times
    const times = {}
    const tick = (label) => console.time(`${label} ${renderId}`)
    const tock = (label) => console.timeEnd(`${label} ${renderId}`)

    // Debug Layers Init
    window._debugLayers = {
        shading: null,
        texture: null,
        highlights: null,
        composition: null
    }

    let layers = []
    if (mockup.layers && mockup.layers.length > 0) {
        layers = mockup.layers.map(l => ({
            config: typeof l.config_json === 'string' ? JSON.parse(l.config_json) : (l.config_json || {}),
            maskUrl: l.mask_image_url
        }))
    } else {
        // Fallback or empty
        const config = typeof mockup.config_json === 'string' ? JSON.parse(mockup.config_json) : (mockup.config_json || {})
        layers.push({ config, maskUrl: mockup.mask_image })
    }

    // Load base image (prefer upscaled if available)
    const urlToLoad = mockup.upscaled_base_image_url || mockup.base_image_url
    const baseImg = options.baseImg || await loadImage(urlToLoad)
    const imgWidth = baseImg.naturalWidth || baseImg.width
    const imgHeight = baseImg.naturalHeight || baseImg.height

    // Load Lighting Image (Original for shadows/highlights)
    const lightingUrlToLoad = mockup.base_image_url
    let lightingImg = baseImg
    if (lightingUrlToLoad !== urlToLoad) {
        if (options.lightingImg) {
            lightingImg = options.lightingImg
        } else {
            try {
                lightingImg = await loadImage(lightingUrlToLoad)
            } catch (e) {
                console.warn("Failed to load lighting image, using base", e)
            }
        }
    }
    console.log(`Images Loaded: Base ${performance.now() - tStart}ms`)
    const lightingWidth = lightingImg.naturalWidth || lightingImg.width
    const lightingHeight = lightingImg.naturalHeight || lightingImg.height

    // --- Pre-load Layer Resources (Parallel) ---
    tick('Resource Loading')
    const resourceMap = new Map()
    const urlsToLoad = new Set()

    // Collect URLs
    layers.forEach(layer => {
        if (layer.maskUrl) urlsToLoad.add(layer.maskUrl)
        const config = layer.config
        if (config.transform && config.transform.foldExclusionMask) {
            urlsToLoad.add(config.transform.foldExclusionMask)
        }
    })

    // Load in parallel
    await Promise.all(Array.from(urlsToLoad).map(async (url) => {
        try {
            const img = await loadImage(url)
            resourceMap.set(url, img)
        } catch (e) {
            console.error(`Failed to load resource: ${url}`, e)
        }
    }))
    tock('Resource Loading')

    // Yield to keep UI responsive
    await yieldToMain()


    tick('Canvas Init')
    const canvas = document.createElement('canvas')
    canvas.width = imgWidth
    canvas.height = imgHeight
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    // 1. Background
    ctx.drawImage(baseImg, 0, 0, imgWidth, imgHeight)

    console.log(`DEBUG: Base Image Source: ${baseImg.src.substring(0, 100)}...`)
    console.log(`DEBUG: Base Image Natural Dims: ${baseImg.naturalWidth}x${baseImg.naturalHeight}`)
    console.log(`DEBUG: Canvas Dims: ${canvas.width}x${canvas.height}`)

    // DEBUG: Stores URL for raw download
    window._debugBaseUrl = baseImg.src

    // DEBUG: Capture Base and Background
    if (window._debugLayers) {
        // Base Source (Raw)
        const dbgBase = document.createElement('canvas')
        dbgBase.width = imgWidth
        dbgBase.height = imgHeight
        const dbgCtx = dbgBase.getContext('2d')
        dbgCtx.imageSmoothingEnabled = false // Ensure 1:1 copy is raw
        dbgCtx.drawImage(baseImg, 0, 0)
        window._debugLayers.base_source = dbgBase

        // Background on Main Canvas
        const dbgBg = document.createElement('canvas')
        dbgBg.width = canvas.width
        dbgBg.height = canvas.height
        dbgBg.getContext('2d').drawImage(canvas, 0, 0)
        window._debugLayers.background_drawn = dbgBg
    }

    // --- OPTIMIZATION: Graphic Resize Start ---
    // Calculate Target Output Resolution first
    let targetWidth = imgWidth
    let targetHeight = imgHeight
    let isOutputResized = false

    if (options.force512) {
        const maxSize = 512
        if (targetWidth > targetHeight) {
            if (targetWidth > maxSize) {
                targetHeight *= maxSize / targetWidth
                targetWidth = maxSize
            }
        } else {
            if (targetHeight > maxSize) {
                targetWidth *= maxSize / targetHeight
                targetHeight = maxSize
            }
        }
        isOutputResized = true
    } else if (options.overrides && options.overrides.resolution) {
        let maxSize = 4096 // Default Max
        const res = options.overrides.resolution.toLowerCase()

        if (res.includes('4k')) maxSize = 4096
        else if (res.includes('2k')) maxSize = 2048
        else if (res.includes('1k')) maxSize = 1024
        else if (res.includes('medium')) maxSize = 2048
        else if (res.includes('high')) maxSize = 4096
        else {
            const parsed = parseInt(res)
            if (!isNaN(parsed)) maxSize = parsed
        }

        if (targetWidth > maxSize || targetHeight > maxSize) {
            if (targetWidth > targetHeight) {
                targetHeight *= maxSize / targetWidth
                targetWidth = maxSize
            } else {
                targetWidth *= maxSize / targetHeight
                targetHeight = maxSize
            }
            isOutputResized = true
        }
    }

    // Determine scale factor relative to Base Image
    // (If we render at Base Resolution but output at 0.25x, we only need 0.25x details)
    const scaleX = targetWidth / imgWidth
    const scaleY = targetHeight / imgHeight
    const baseScale = Math.min(scaleX, scaleY)

    // Calculate Max Required Graphic Size per Layer
    let maxReqW = 0
    let maxReqH = 0

    // If no layers defined or special case, assumption:
    let checkLayers = layers.length > 0 ? layers : [{ config: {}, maskUrl: null }]

    for (const layer of checkLayers) {
        const conf = layer.config || {}
        let layerReqW = 0
        let layerReqH = 0

        if (conf.mask && conf.mask.points && Array.isArray(conf.mask.points)) {
            // Calculate Quad Bounding Box (Normalized)
            const pts = conf.mask.points.flat().map((v, i) => ({ val: v, type: i % 2 === 0 ? 'x' : 'y' }))
            const xs = pts.filter(p => p.type === 'x').map(p => p.val)
            const ys = pts.filter(p => p.type === 'y').map(p => p.val)

            const widthNorm = Math.max(...xs) - Math.min(...xs)
            const heightNorm = Math.max(...ys) - Math.min(...ys)

            // Convert to Target Pixels
            // (BasePixels * Norm) * Scale = TargetPixels
            layerReqW = (widthNorm * imgWidth) * baseScale
            layerReqH = (heightNorm * imgHeight) * baseScale
        } else {
            // No mask points = Full Bleed / Full Canvas
            layerReqW = targetWidth
            layerReqH = targetHeight
        }

        // Account for Source Crop (if we zoom into 10% of graphic, we need 10x res)
        // config.transform.sourcePoints [x0, y0, x1, y1, ...]
        // Default [0,0, 1,0, 1,1, 0,1] -> Width=1, Height=1
        let cropW = 1.0
        let cropH = 1.0

        if (conf.transform && conf.transform.sourcePoints) {
            const sPts = conf.transform.sourcePoints
            const sXs = sPts.filter((_, i) => i % 2 === 0)
            const sYs = sPts.filter((_, i) => i % 2 === 1)
            cropW = Math.max(...sXs) - Math.min(...sXs)
            cropH = Math.max(...sYs) - Math.min(...sYs)
        }

        // Avoid divide by zero
        cropW = Math.max(0.01, cropW)
        cropH = Math.max(0.01, cropH)

        layerReqW /= cropW
        layerReqH /= cropH

        if (layerReqW > maxReqW) maxReqW = layerReqW
        if (layerReqH > maxReqH) maxReqH = layerReqH
    }

    // Safety: Ensure we don't request 0 size
    if (maxReqW === 0) maxReqW = targetWidth
    if (maxReqH === 0) maxReqH = targetHeight

    // Optimization Check
    // If Product Image is significantly larger (>20%) than required
    // RESIZE IT DOWN.
    let optimizedProductImg = productImg

    // Don't upscale, only downscale
    maxReqW = Math.min(maxReqW, productImg.width)
    maxReqH = Math.min(maxReqH, productImg.height)

    // Check if resize needed (if input is > 1.25x required)
    if (productImg.width > maxReqW * 1.25 || productImg.height > maxReqH * 1.25) {
        console.log(`[Optimization] Resizing Graphic from ${productImg.width}x${productImg.height} to fit max layer request approx ${Math.round(maxReqW)}x${Math.round(maxReqH)}`)

        // Calculate aspect-ratio safe fit
        const ratio = productImg.width / productImg.height
        let newW = maxReqW
        let newH = maxReqW / ratio

        // Check against height constraint
        if (newH < maxReqH) {
            newH = maxReqH
            newW = newH * ratio
        }

        // Create canvas
        const optCanvas = document.createElement('canvas')
        optCanvas.width = newW
        optCanvas.height = newH
        const optCtx = optCanvas.getContext('2d')
        optCtx.drawImage(productImg, 0, 0, newW, newH)
        optimizedProductImg = optCanvas
    } else {
        console.log('[Optimization] Graphic size is appropriate, no resize needed.')
    }
    // --- OPTIMIZATION End ---

    // Prepare Clean Product Canvas
    const cleanProductImgCanvas = document.createElement('canvas');
    cleanProductImgCanvas.width = optimizedProductImg.width;
    cleanProductImgCanvas.height = optimizedProductImg.height;
    const cleanCtx = cleanProductImgCanvas.getContext('2d');
    cleanCtx.imageSmoothingEnabled = true;
    cleanCtx.imageSmoothingQuality = 'high';
    cleanCtx.drawImage(optimizedProductImg, 0, 0);
    tock('Canvas Init')

    // Iterate Layers
    for (let layerIndex = 0; layerIndex < layers.length; layerIndex++) {
        // Yield before each layer to keep UI responsive
        await yieldToMain()

        const layer = layers[layerIndex]
        // Deep copy config to allow per-layer overrides without mutation issues
        const config = JSON.parse(JSON.stringify(layer.config))

        // Apply Overrides
        if (options.overrides) {
            if (!config.transform) config.transform = {}
            if (options.overrides.productColor) config.transform.productColor = options.overrides.productColor
            if (options.overrides.placement) config.transform.placement = options.overrides.placement
            if (options.overrides.verticalAlign) config.transform.verticalAlign = options.overrides.verticalAlign
            if (options.overrides.horizontalAlign) config.transform.horizontalAlign = options.overrides.horizontalAlign
            if (options.overrides.offsets) config.transform.offsets = options.overrides.offsets
        }

        // Get Resources from Cache
        let maskImg = null
        if (layer.maskUrl) maskImg = resourceMap.get(layer.maskUrl)

        let foldExclusionImg = null
        if (config.transform && config.transform.foldExclusionMask) {
            foldExclusionImg = resourceMap.get(config.transform.foldExclusionMask)
        }

        // 1.5 Product Color - MOVED below to allow knockout by product graphic

        // Copy product for this layer
        // Support Mix Mode: Use per-layer image if available, otherwise use shared product canvas
        let layerSourceImg = cleanProductImgCanvas

        // Check if we have per-layer images (Mix mode)
        const layerImages = options.overrides?.layerImages
        if (layerImages && Array.isArray(layerImages) && layerImages[layerIndex]) {
            layerSourceImg = layerImages[layerIndex]
        }

        // Get dimensions - Canvas uses .width, Image uses .naturalWidth
        const sourceWidth = layerSourceImg.width || layerSourceImg.naturalWidth || 1
        const sourceHeight = layerSourceImg.height || layerSourceImg.naturalHeight || 1

        const layerProductCanvas = document.createElement('canvas')
        layerProductCanvas.width = sourceWidth
        layerProductCanvas.height = sourceHeight
        const layerProductCtx = layerProductCanvas.getContext('2d')
        layerProductCtx.drawImage(layerSourceImg, 0, 0)

        // --- Brightness Optimization (Per Layer) ---
        // console.time(`Layer ${layers.indexOf(layer)} Brightness`)
        // try {
        //     // Use lightingImg for brightness calculations to match the lighting logic
        //     // DISABLED: This was causing over-brightness/washout on dark mockups.
        //     // const brightnessFactor = getBrightnessCorrection(lightingImg, maskImg, config)
        //     const brightnessFactor = 1
        //     if (brightnessFactor !== 1) {
        //         const tempC = document.createElement('canvas')
        //         tempC.width = layerProductCanvas.width
        //         tempC.height = layerProductCanvas.height
        //         const tempCtx = tempC.getContext('2d')
        //         tempCtx.filter = `brightness(${brightnessFactor})`
        //         tempCtx.drawImage(layerProductCanvas, 0, 0)

        //         layerProductCtx.clearRect(0, 0, layerProductCanvas.width, layerProductCanvas.height)
        //         layerProductCtx.filter = 'none'
        //         layerProductCtx.drawImage(tempC, 0, 0)
        //     }
        // } catch (e) {
        //     console.warn("Brightness correction failed", e)
        // }
        // console.timeEnd(`Layer ${layers.indexOf(layer)} Brightness`)

        // 2. Product Transformation
        let transformedCanvas = null;
        // Resolve Fit Mode
        let fit = config.transform?.fit
        const placement = config.transform?.placement

        if (!fit) {
            if (placement === 'auto') {
                const hasTransparency = transformEngine.detectTransparency(productImg)
                fit = hasTransparency ? 'fit' : 'cover'
            } else if (placement) {
                fit = placement
            } else {
                fit = 'cover'
            }
        }

        const position = config.transform?.position || 'center'
        const verticalAlign = config.transform?.verticalAlign || 'center'
        const horizontalAlign = config.transform?.horizontalAlign || 'center'

        if (config.mask && config.mask.points && config.transform) {

            // Prepare Mask Data for Dead Zone Safety (Common for both types)
            let displacementMapMask = null
            if (maskImg) {
                const mCanvas = document.createElement('canvas')
                mCanvas.width = imgWidth // Match generation width
                mCanvas.height = imgHeight // Match generation height
                const mCtx = mCanvas.getContext('2d')
                mCtx.imageSmoothingEnabled = true
                mCtx.imageSmoothingQuality = 'high'
                mCtx.drawImage(maskImg, 0, 0, imgWidth, imgHeight) // Scale to fit
                displacementMapMask = mCtx.getImageData(0, 0, mCanvas.width, mCanvas.height)
            }

            const transformType = config.transform.type
            if (transformType === 'bend' && config.transform.bendConfig) {
                const bendConfig = config.transform.bendConfig
                const denormalizedPoints = bendConfig.points.map(p => ({ x: p.x * imgWidth, y: p.y * imgHeight }))
                const denormalizedControlPoints = bendConfig.controlPoints.map(cp => cp ? { x: cp.x * imgWidth, y: cp.y * imgHeight } : null)
                console.time('generateDisplacementMap')
                const displacementMap = generateDisplacementMap(baseImg, imgWidth, imgHeight, foldExclusionImg)
                console.timeEnd('generateDisplacementMap')
                const displacementScale = config.transform.displacementScale || 0

                console.time(`Layer ${layers.indexOf(layer)} WebGL Transform`)
                // Denormalize warpBoxSplits control points (stored as 0-1, need pixels)
                const denormalizedSplits = (config.transform.warpBoxSplits || []).map(s => ({
                    ...s,
                    controlPoint: s.controlPoint ? { x: s.controlPoint.x * imgWidth, y: s.controlPoint.y * imgHeight } : null
                }))
                transformedCanvas = await transformEngine.applyTransform(layerProductCanvas, {
                    type: 'bend',
                    bendConfig: { points: denormalizedPoints, controlPoints: denormalizedControlPoints },
                    warpBox: config.transform.warpBox,
                    warpBoxSplits: denormalizedSplits,
                    canvasWidth: imgWidth, canvasHeight: imgHeight, fit, position, verticalAlign, horizontalAlign,
                    printArea: config.transform.printArea,
                    placement: config.transform.placement,
                    displacementMap,
                    displacementMapMask,
                    displacementScale,
                    offsets: config.transform.offsets
                })
                console.timeEnd(`Layer ${layers.indexOf(layer)} WebGL Transform`)
            } else {
                const sourcePoints = config.transform.sourcePoints || [0, 0, 1, 0, 1, 1, 0, 1]
                const targetPointsFlat = Array.isArray(config.mask.points[0]) ? config.mask.points : config.mask.points.reduce((acc, p) => [...acc, p.x, p.y], [])
                const denormalizedTargetPoints = targetPointsFlat.map((c, i) => (i % 2 === 0) ? c * imgWidth : c * imgHeight)

                let displacementMap = null
                let displacementScale = 0

                // 1. Generate Displacement Map (if needed)
                if (config.transform && (config.transform.displacementMap || (config.transform.displacementScale && config.transform.displacementScale !== 0))) {
                    console.time('generateDisplacementMap')

                    // Pre-blur the image to match Editor behavior (smooths folds)
                    // Dynamic blur based on mesh segments (100) to prevent aliasing (jagged triangles)
                    // Resolution = imgWidth / 100. Blur should be ~ half of resolution to satisfy Nyquist.
                    const segmentCount = 100;
                    const blurRadius = Math.max(1, Math.floor(imgWidth / (segmentCount * 2)));

                    const blurredCanvas = document.createElement('canvas');
                    blurredCanvas.width = imgWidth;
                    blurredCanvas.height = imgHeight;
                    const bCtx = blurredCanvas.getContext('2d');
                    bCtx.filter = `blur(${blurRadius}px)`;
                    bCtx.drawImage(baseImg, 0, 0, imgWidth, imgHeight);
                    bCtx.filter = 'none';

                    // Use WebGL version
                    try {
                        displacementMap = await transformEngine.generateDisplacementMapWebGL(blurredCanvas, imgWidth, imgHeight, foldExclusionImg)
                    } catch (e) {
                        console.error("WebGL Displacement Map failed", e)
                        displacementMap = generateDisplacementMap(blurredCanvas, imgWidth, imgHeight, foldExclusionImg)
                    }
                    displacementScale = config.transform.displacementScale || 0
                    console.timeEnd('generateDisplacementMap')
                }

                console.time(`Layer ${layers.indexOf(layer)} WebGL Transform`)
                // Denormalize warpBoxSplits control points for perspective transform
                const denormalizedSplitsPerspective = (config.transform.warpBoxSplits || []).map(s => ({
                    ...s,
                    controlPoint: s.controlPoint ? { x: s.controlPoint.x * imgWidth, y: s.controlPoint.y * imgHeight } : null
                }))
                const denormalizedPerspectiveSplits = (config.transform.perspectiveSplits || []).map(s => ({
                    ...s,
                    corners: s.corners ? {
                        start: { x: s.corners.start.x * imgWidth, y: s.corners.start.y * imgHeight },
                        end: { x: s.corners.end.x * imgWidth, y: s.corners.end.y * imgHeight }
                    } : null
                }))

                // Denormalize perspectiveCells (new cell-based architecture)
                const denormalizedPerspectiveCells = (config.transform.perspectiveCells || []).map(cell => ({
                    corners: cell.corners.map(c => ({ x: c.x * imgWidth, y: c.y * imgHeight })),
                    uv: { ...cell.uv }
                }))

                transformedCanvas = await transformEngine.applyTransform(layerProductCanvas, {
                    type: 'perspective',
                    sourcePoints, targetPoints: denormalizedTargetPoints,
                    warpBox: config.transform.warpBox,
                    warpBoxSplits: denormalizedSplitsPerspective,
                    perspectiveSplits: denormalizedPerspectiveSplits,
                    perspectiveCells: denormalizedPerspectiveCells.length > 0 ? denormalizedPerspectiveCells : null,
                    canvasWidth: imgWidth, canvasHeight: imgHeight, fit, position, verticalAlign, horizontalAlign,
                    printArea: config.transform.printArea,
                    placement: config.transform.placement,
                    displacementMap,
                    displacementMapMask,
                    displacementScale,
                    offsets: config.transform.offsets
                })
                console.timeEnd(`Layer ${layers.indexOf(layer)} WebGL Transform`)

                // Yield after heavy transform
                await yieldToMain()
            }

        } else if (config.mask && config.mask.points) {
            transformedCanvas = layerProductCanvas
        }

        if (transformedCanvas) {
            // 1.5 Apply Product Color (With Knockout)
            // 1.5 Unified Composite Layer (Product Color + Graphic)
            // 1.5 Unified Composite Layer (Product Color + Graphic)
            console.time('Composite Layer')
            const compositeCanvas = document.createElement('canvas')
            compositeCanvas.width = imgWidth
            compositeCanvas.height = imgHeight
            const cCtx = compositeCanvas.getContext('2d')
            cCtx.imageSmoothingEnabled = true
            cCtx.imageSmoothingQuality = 'high'

            // A. Fill Background (Product Color)
            if (config.transform && config.transform.productColor) {
                cCtx.fillStyle = config.transform.productColor
                cCtx.fillRect(0, 0, imgWidth, imgHeight)

                // Reverting Patch from here. We do it in Step E.
                // Just keep standard pure Product Color fill here.


                // Mask to Clipping Mask
            }

            // B. Draw Graphic on Top (Skip - integrated into Patch above)
            // But if no product color, we just draw standard.
            // Check logic flow: If no product color, we enter 'else' block below? 
            // No, the if checks (config.transform && config.transform.productColor).
            // If we have product color, we did the patch w/ graphic above.
            // So we DON'T need step B.

            // Wait, what if we didn't have product color? 
            // Then the block A is skipped.
            // We need to handle "Graphic Only" case.

            // Refactor slightly to ensure Graphic renders if A didn't handle it.
            // Actually, if ProductColor exists, we handled Graphic inside A (White Patch).
            // If we draw it again in B, we double draw.
            // Let's comment out B and ensure A handles it correct.
            // Or better: B should only run if A didn't *consume* the graphic.

            // Let's stick to the "User Suggestion" path which implies Product Color IS active.
            // If Product Color reduces to "White" (transparent), we might just use standard B?

            // Current code structure:
            // if (productColor) { ... A ... } 

            // Let's effectively DISABLE B if we did the Patch in A.
            // But wait, the original code had B *outside* the A block?
            // "if (transformedCanvas.width === imgWidth) cCtx.drawImage(transformedCanvas, 0, 0)" was Step B.
            // It was executed AFTER Step A.

            // I need to REMOVE Step B if I did the Patch.
            // I will replace the whole block (A and B) with the new logic.

            // B (Original)
            // cCtx.globalCompositeOperation = 'source-over'
            // if (transformedCanvas.width === imgWidth) cCtx.drawImage(transformedCanvas, 0, 0)
            // else cCtx.drawImage(transformedCanvas, 0, 0, imgWidth, imgHeight)

            // We SKIP B because Patch included the graphic.


            // C. Mask to Clipping Mask (Shirt Shape)
            // 1. Hard Mask (Dilated Source) - remove garbage outside, but keep sharp edge for erosion
            await maskLayer(compositeCanvas, maskImg, config, { threshold: 0.4, edgeSoftness: 0 })

            // C.1 ERODE (Choke) to prevent bleeding
            // Hard Cut (3px or as configured)
            let pcErosion = 0
            if (fit === 'cover') {
                pcErosion = 6
            }
            await erodeLayer(cCtx, imgWidth, imgHeight, maskImg, config, pcErosion)

            // C.2 Apply Smoothing (Explicitly AFTER Erosion)
            // This ensures the eroded edge gets softened/antialiased.
            const softness = (config.mask?.edgeSoftness !== undefined) ? config.mask.edgeSoftness : 1.1;
            if (softness > 0) {
                await applySmartSmoothing(cCtx, imgWidth, imgHeight, softness, 4, 0.5)
            }

            // D. Blend Combined Layer with Base (Multiply)
            // This applies shadows/texture from the Base Image to BOTH the Product Color and Graphic seamlessly.
            ctx.save()
            ctx.globalCompositeOperation = 'multiply'
            ctx.drawImage(compositeCanvas, 0, 0)
            ctx.restore()
            console.timeEnd('Composite Layer')

            // E. GRAPHIC PATCH (Direct Composition)
            // USER STRATEGY: "Paste previously copied part of base mockup image... on top... completely covers everything below"
            // We do this AFTER the product color multiply to avoid "Double Texture".
            // 1. Create Patch with Base Image (Fabric)
            // 2. Multiply Graphic (Ink)
            // 3. Mask to Graphic
            // 4. Paste over Final Canvas (Source-Over)
            if (true) {
                const patchCanvas = document.createElement('canvas')
                patchCanvas.width = imgWidth
                patchCanvas.height = imgHeight
                const pCtx = patchCanvas.getContext('2d')

                // 1. Fill with Base Image (The "Original Fabric")
                pCtx.drawImage(baseImg, 0, 0, imgWidth, imgHeight)

                // 2. Multiply Graphic (Ink)
                pCtx.globalCompositeOperation = 'multiply'
                if (transformedCanvas.width === imgWidth) pCtx.drawImage(transformedCanvas, 0, 0)
                else pCtx.drawImage(transformedCanvas, 0, 0, imgWidth, imgHeight)

                // 3. Mask to Graphic Shape (Cutout)
                pCtx.globalCompositeOperation = 'destination-in'
                if (transformedCanvas.width === imgWidth) pCtx.drawImage(transformedCanvas, 0, 0)
                else pCtx.drawImage(transformedCanvas, 0, 0, imgWidth, imgHeight)

                // 3.1 ERODE (Choke) the Patch to remove Bright Halo
                // The edge of the patch contains Bright Base pixels. 
                // We trim 1.5px (User Request) to forcefully hide the fringe.
                // 0.5px was insufficient, 1px left a subtle line. 1.5px should bury the edge.
                // SKIP FOR COVER MODE: Full bleed doesn't need this and it causes white edge stripes.
                if (fit !== 'cover') {
                    const erosionOffset = 1.5
                    pCtx.imageSmoothingEnabled = true // Ensure sub-pixel interpolation works
                    if (transformedCanvas.width === imgWidth) {
                        pCtx.drawImage(transformedCanvas, erosionOffset, 0)
                        pCtx.drawImage(transformedCanvas, -erosionOffset, 0)
                        pCtx.drawImage(transformedCanvas, 0, erosionOffset)
                        pCtx.drawImage(transformedCanvas, 0, -erosionOffset)
                    } else {
                        pCtx.drawImage(transformedCanvas, erosionOffset, 0, imgWidth, imgHeight)
                        pCtx.drawImage(transformedCanvas, -erosionOffset, 0, imgWidth, imgHeight)
                        pCtx.drawImage(transformedCanvas, 0, erosionOffset, imgWidth, imgHeight)
                        pCtx.drawImage(transformedCanvas, 0, -erosionOffset, imgWidth, imgHeight)
                    }
                }

                // 3.5 Mask to Clipping Mask (Shirt) - Strict
                if (maskImg) {
                    if (fit === 'cover') {
                        // Creates a smoothed version of the mask to prevent jagged edges on the graphic
                        const mCanvas = document.createElement('canvas')
                        mCanvas.width = imgWidth
                        mCanvas.height = imgHeight
                        const mCtx = mCanvas.getContext('2d')
                        mCtx.imageSmoothingEnabled = true
                        mCtx.imageSmoothingQuality = 'high'
                        mCtx.drawImage(maskImg, 0, 0, imgWidth, imgHeight)

                        const softness = (config.mask?.edgeSoftness !== undefined) ? config.mask.edgeSoftness : 1.1;
                        if (softness > 0) {
                            await applySmartSmoothing(mCtx, imgWidth, imgHeight, softness, 4, 0.5)
                        }

                        // Apply Smoothed Mask to Patch
                        pCtx.globalCompositeOperation = 'destination-in'
                        pCtx.drawImage(mCanvas, 0, 0)
                    } else {
                        // Standard Hard Masking
                        pCtx.drawImage(maskImg, 0, 0, imgWidth, imgHeight)
                    }
                }

                // 4. Composite onto Final Canvas
                ctx.globalCompositeOperation = 'source-over'
                ctx.drawImage(patchCanvas, 0, 0)

                // Debug the patch
                if (window._debugLayers) window._debugLayers.graphic_patch = patchCanvas
            }
        } else {
            // If no graphic, still render product color if set
            if (config.transform && config.transform.productColor) {
                const colorCanvas = document.createElement('canvas')
                colorCanvas.width = imgWidth
                colorCanvas.height = imgHeight
                const colorCtx = colorCanvas.getContext('2d')
                colorCtx.imageSmoothingEnabled = true
                colorCtx.imageSmoothingQuality = 'high'
                colorCtx.fillStyle = config.transform.productColor
                colorCtx.fillRect(0, 0, imgWidth, imgHeight)
                colorCtx.fillRect(0, 0, imgWidth, imgHeight)
                // Differential Masking: DILATE Product Color (0.4)
                await maskLayer(colorCanvas, maskImg, config, { threshold: 0.4, edgeSoftness: 0 })
                // ERODE (Choke)
                const pcErosion = 1
                await erodeLayer(colorCtx, imgWidth, imgHeight, maskImg, config, pcErosion)

                // Apply Smoothing (Explicitly AFTER Erosion)
                const softness = (config.mask?.edgeSoftness !== undefined) ? config.mask.edgeSoftness : 1.1;
                if (softness > 0) {
                    await applySmartSmoothing(colorCtx, imgWidth, imgHeight, softness, 1.1, 0.5)
                }

                ctx.save()
                ctx.globalCompositeOperation = 'multiply'
                ctx.drawImage(colorCanvas, 0, 0)
                ctx.restore()
            }
        }
        // 3. Shading & Blending (REMOVED: Integrated into Base Image Compositing)
        // User requested removal of explicit separate lighting layers as we now use 
        // the Base Image Patch to provide natural texture and shading.
        window._debugLayers.shading = null
        window._debugLayers.texture = null
        window._debugLayers.highlights = null

    }

    // Resize if requested
    let finalCanvas = canvas
    if (options.force512) {
        const resizedCanvas = document.createElement('canvas')
        let width = canvas.width
        let height = canvas.height
        const maxSize = 512

        if (width > height) {
            if (width > maxSize) {
                height *= maxSize / width
                width = maxSize
            }
        } else {
            if (height > maxSize) {
                width *= maxSize / height
                height = maxSize
            }
        }

        resizedCanvas.width = width
        resizedCanvas.height = height
        const rCtx = resizedCanvas.getContext('2d')
        rCtx.imageSmoothingEnabled = true
        rCtx.imageSmoothingQuality = 'high'
        rCtx.drawImage(canvas, 0, 0, width, height)
        finalCanvas = resizedCanvas
    }

    // 4. Resolution Override (Downscale if needed)
    if (!options.force512 && options.overrides && options.overrides.resolution) {
        let maxSize = 4096 // Default Max
        const res = options.overrides.resolution.toLowerCase()

        if (res.includes('4k')) maxSize = 4096
        else if (res.includes('2k')) maxSize = 2048
        else if (res.includes('1k')) maxSize = 1024
        else if (res.includes('medium')) maxSize = 2048
        else if (res.includes('high')) maxSize = 4096
        else {
            // Try parsing number
            const parsed = parseInt(res)
            if (!isNaN(parsed)) maxSize = parsed
        }

        // Only resize if current is larger than max
        if (finalCanvas.width > maxSize || finalCanvas.height > maxSize) {
            const resizedCanvas = document.createElement('canvas')
            let width = finalCanvas.width
            let height = finalCanvas.height

            if (width > height) {
                height *= maxSize / width
                width = maxSize
            } else {
                width *= maxSize / height
                height = maxSize
            }

            resizedCanvas.width = width
            resizedCanvas.height = height
            const rCtx = resizedCanvas.getContext('2d')
            rCtx.imageSmoothingEnabled = true
            rCtx.imageSmoothingQuality = 'high'
            rCtx.drawImage(finalCanvas, 0, 0, width, height)
            finalCanvas = resizedCanvas
        }
    }

    window._debugLayers.composition = finalCanvas
    console.log('DEBUG: Layers available in window._debugLayers', window._debugLayers)

    const tExportStart = performance.now()

    window._debugLayers.composition = finalCanvas
    console.log('DEBUG: Layers available in window._debugLayers', window._debugLayers)

    console.log('--- Start Export ---')
    console.log(`Output Dimensions: ${finalCanvas.width}x${finalCanvas.height}`)


    // === WATERMARK FOR FREE TIER ===
    // Check if user has watermark flag (Free tier)
    // Note: applyWatermark is passed inside overrides object from MockupGenerator
    const shouldApplyWatermark = options.applyWatermark || options.overrides?.applyWatermark
    console.log('[Renderer] Watermark check:', {
        'options.applyWatermark': options.applyWatermark,
        'options.overrides?.applyWatermark': options.overrides?.applyWatermark,
        shouldApplyWatermark
    })
    if (shouldApplyWatermark) {
        const wCtx = finalCanvas.getContext('2d')
        const w = finalCanvas.width
        const h = finalCanvas.height

        // Watermark - visible on all backgrounds with outline
        const fontSize = Math.max(24, Math.round(w * 0.036)) // 3.6% of width, min 24px
        const padding = fontSize * 0.8
        const text = 'vizu.ink'

        wCtx.save()
        wCtx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`
        wCtx.textAlign = 'right'
        wCtx.textBaseline = 'bottom'

        const x = w - padding
        const y = h - padding

        // Black outline (stroke) for visibility on light backgrounds
        wCtx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
        wCtx.lineWidth = fontSize * 0.12 // Outline thickness relative to font size
        wCtx.lineJoin = 'round'
        wCtx.strokeText(text, x, y)

        // White fill for visibility on dark backgrounds
        wCtx.fillStyle = 'rgba(255, 255, 255, 0.9)'
        wCtx.fillText(text, x, y)
        wCtx.restore()

        console.log('Watermark applied for Free tier')
    }

    // Output Config
    let format = 'image/jpeg'
    let quality = 0.96

    if (options.overrides) {
        if (options.overrides.format) {
            format = options.overrides.format.startsWith('image/') ? options.overrides.format : `image/${options.overrides.format}`
        }
        if (options.overrides.quality) quality = options.overrides.quality
    }

    let blob
    if (typeof OffscreenCanvas !== 'undefined' && finalCanvas.width > 0 && finalCanvas.height > 0) {
        try {
            const offscreen = new OffscreenCanvas(finalCanvas.width, finalCanvas.height)
            const oCtx = offscreen.getContext('2d')
            oCtx.drawImage(finalCanvas, 0, 0)
            blob = await offscreen.convertToBlob({ type: format, quality: quality })
        } catch (e) {
            console.warn('OffscreenCanvas export failed, falling back to standard', e)
        }
    }

    if (!blob) {
        blob = await new Promise((resolve) => finalCanvas.toBlob(resolve, format, quality))
    }

    console.log(`Export Time: ${performance.now() - tExportStart}ms`)
    console.timeEnd(`Total Render ${renderId}`)

    return {
        blob,
        url: URL.createObjectURL(blob)
    }
}

// --- LAYER CACHE HELPER ---
const layerCache = new Map()

async function getLightingLayers(lightingImg, maskImg, config, lightingWidth, lightingHeight, outputWidth, outputHeight, baseImg) {
    // Create unique key (include baseImg src if different to invalidate on swap, though baseImg usually static per mock)
    let key = `${lightingImg.src}-${maskImg ? maskImg.src : 'nomask'}-${outputWidth}x${outputHeight}`
    if (config.mask && config.mask.points) key += JSON.stringify(config.mask.points)
    key += '-v27' // Bump version for 1K source logic

    if (layerCache.has(key)) {
        // console.log('Using Cached Lighting Layers')
        const cached = layerCache.get(key)

        // Refresh key position (LRU)
        layerCache.delete(key)
        layerCache.set(key, cached)

        if (cached instanceof Promise) {
            // console.log('Waiting for pending Lighting Layers...')
        }
        return cached
    }

    // Cache Eviction (Max 5 items to prevent OOM in batch)
    if (layerCache.size > 5) {
        const firstKey = layerCache.keys().next().value
        layerCache.delete(firstKey)
    }

    const task = _computeLightingLayers(lightingImg, maskImg, config, lightingWidth, lightingHeight, outputWidth, outputHeight, baseImg)
    layerCache.set(key, task)

    try {
        const result = await task
        // We could replace the Promise with the value to save memory? 
        // But await handles values too. Keeping value is safer for GC?
        // layerCache.set(key, result) 
        return result
    } catch (e) {
        layerCache.delete(key)
        throw e
    }
}

async function _computeLightingLayers(lightingImg, maskImg, config, lightingWidth, lightingHeight, rawOutputWidth, rawOutputHeight, baseImg) {
    // console.log('Computing Lighting Layers...')

    // Use Source Resolution (lightingWidth/Height) for processing
    // If output is 4K but lighting source is 1K (to avoid artifacts), we process at 1K.
    // The main render loop handles upscaling the result.
    const outputWidth = lightingWidth;
    const outputHeight = lightingHeight;

    // Note: We ignore rawOutputWidth here for generation. 
    // This effectively forces the shading map to match the clean 1K source.

    // Padded Source (Lighting - from lightingImg)
    const paddingAmount = Math.max(8, Math.ceil(Math.min(lightingWidth, lightingHeight) / 100))
    // console.time('padImageEdges')
    const paddedLightingCanvas = padImageEdges(lightingImg, maskImg, config, paddingAmount, lightingWidth, lightingHeight)

    // Padded Source (Texture - from baseImg if provided, else lightingImg)
    // We want high-res texture details from baseImg
    const textureImg = baseImg || lightingImg;
    const texWidth = textureImg.naturalWidth || textureImg.width;
    const texHeight = textureImg.naturalHeight || textureImg.height;
    // Recalculate padding for texture image size
    const texPadding = Math.max(8, Math.ceil(Math.min(texWidth, texHeight) / 100));
    const paddedTextureCanvas = padImageEdges(textureImg, maskImg, config, texPadding, texWidth, texHeight);

    // console.timeEnd('padImageEdges')

    const tempCanvas = document.createElement('canvas')
    tempCanvas.width = lightingWidth
    tempCanvas.height = lightingHeight
    const tempCtx = tempCanvas.getContext('2d')

    // Blur for structure
    // console.time('Pre-Shading Sync')
    // Blur for structure - increased significantly to remove JPEG blocks/artifacts from source
    // For 4K image, width/300 is ~13px. We cap at 12px to avoid losing too much shadow shape.
    const preBlur = Math.max(2, Math.min(lightingWidth, lightingHeight) / 300)
    tempCtx.filter = `blur(${Math.min(12, preBlur)}px)`
    tempCtx.drawImage(paddedLightingCanvas, 0, 0)
    tempCtx.filter = 'none'

    const lightingData = tempCtx.getImageData(0, 0, lightingWidth, lightingHeight).data
    // console.timeEnd('Pre-Shading Sync')

    const avgLuminance = calculateAverageLuminance(lightingImg, maskImg, config)

    // --- 1. SHADING (Unified Shadow + Highlight) ---
    // Match Editor Logic exactly: (Gray - Avg) * 1.2 + 128
    // Use baseImg (High Res) for details

    // --- Shading Smoothing Step ---
    // Use Padded Texture Canvas (from baseImg/lightingImg) as source to ensure edges are clean.
    // Apply Low Pass Blur to remove texture artifacts, preventing double-texture application.
    // Texture Layer manages high-frequency details (High Pass); Shading Layer manages low-frequency form (Low Pass).

    // Blur Radius: Match Texture Layer's "Low Pass" cutoff (size/512)
    const shadingBlurRadius = Math.max(2, Math.min(outputWidth, outputHeight) / 512)

    const smoothCanvas = document.createElement('canvas')
    smoothCanvas.width = outputWidth
    smoothCanvas.height = outputHeight
    const smCtx = smoothCanvas.getContext('2d')

    smCtx.filter = `blur(${shadingBlurRadius}px)`
    // Use paddedTextureCanvas which handles edge dilation/halo removal and comes from high-res baseImg (if avail)
    smCtx.drawImage(paddedTextureCanvas, 0, 0, outputWidth, outputHeight)
    smCtx.filter = 'none'

    let effectiveShadingSource = smoothCanvas;
    if (window._debugLayers) window._debugLayers.shading_source_smooth = smoothCanvas;

    const shadingCanvas = document.createElement('canvas')
    shadingCanvas.width = outputWidth
    shadingCanvas.height = outputHeight
    const sCtx = shadingCanvas.getContext('2d')
    sCtx.drawImage(effectiveShadingSource, 0, 0)

    const shadingDataID = sCtx.getImageData(0, 0, outputWidth, outputHeight)
    const sData = shadingDataID.data

    // Recalculate Avg Luminance for this High Res source (masked)
    // We can reuse the passed avgLuminance if it's close enough, but for High Res it might differ?
    // Let's just use the avgLuminance we have (it's robust enough).

    const contrast = 1.0

    for (let i = 0; i < sData.length; i += 4) {
        const gray = sData[i] * 0.299 + sData[i + 1] * 0.587 + sData[i + 2] * 0.114
        const delta = gray - avgLuminance
        let val

        if (delta > 0) {
            // Highlights
            val = delta * 1.0 + 128
            if (val > 215) val = 215 + (val - 215) * 0.5
        } else {
            // Shadows: Soften
            val = delta * 0.7 + 128
        }

        val = Math.max(0, Math.min(255, val))
        sData[i] = val; sData[i + 1] = val; sData[i + 2] = val; sData[i + 3] = 255
    }
    sCtx.putImageData(shadingDataID, 0, 0)

    // Blur slightly to reduce noise? Editor doesn't blur Shading.
    // So we don't blur.

    // Mask Shading (Generic Mask)
    // Differential Masking: ERODE Shading (0.7) to prevent bright background halo.
    await maskLayer(shadingCanvas, maskImg, config, { threshold: 0.7 })


    // --- 2. TEXTURE (Band Pass: SlightlyBlurred - VeryBlurred) ---
    // Use FULL RESOLUTION for Texture to keep fine grain
    // (Decoupled from Lighting Resolution which is 1K)
    const textureCanvas = document.createElement('canvas')
    textureCanvas.width = texWidth
    textureCanvas.height = texHeight
    const texCtx = textureCanvas.getContext('2d', { willReadFrequently: true })

    console.log(`DEBUG: Texture Resolution: ${texWidth}x${texHeight} (Base: ${baseImg?.width}x${baseImg?.height}, Lighting: ${lightingWidth}x${lightingHeight})`)

    // Band-pass "High" Cutoff: REMOVED to match Editor.
    // Editor uses raw baseImg (sharp) vs blurred baseImg. Use 0 blur here to keep all fine grain.
    texCtx.filter = 'none'
    texCtx.drawImage(paddedTextureCanvas, 0, 0, texWidth, texHeight)
    if (window._debugLayers) window._debugLayers.tex_0_padded = paddedTextureCanvas

    const sharpData = texCtx.getImageData(0, 0, texWidth, texHeight)

    const blurCanvas = document.createElement('canvas')
    blurCanvas.width = texWidth
    blurCanvas.height = texHeight
    const blurCtx = blurCanvas.getContext('2d')

    // Band-pass "Low" Cutoff: Match Editor's scale factor logic.
    // Editor: blur(2 * (size/1024)) = blur(size/512).
    const texBlur = Math.max(2, Math.min(texWidth, texHeight) / 512)
    blurCtx.filter = `blur(${texBlur}px)`
    blurCtx.drawImage(paddedTextureCanvas, 0, 0, texWidth, texHeight)
    if (window._debugLayers) window._debugLayers.tex_1_blur_source = blurCanvas
    const blurData = blurCtx.getImageData(0, 0, texWidth, texHeight)

    const tData = sharpData.data
    const bData = blurData.data
    const textureContrast = 2.0

    // Performance Optimization: Use typed arrays if possible or chunk processing?
    // For 4K, this loop is 16M iterations. Might separate into chunks if sluggish.
    for (let i = 0; i < tData.length; i += 4) {
        const s = 0.299 * tData[i] + 0.587 * tData[i + 1] + 0.114 * tData[i + 2]
        const b = 0.299 * bData[i] + 0.587 * bData[i + 1] + 0.114 * bData[i + 2]
        let hp = (s - b) * textureContrast + 128

        hp = Math.max(0, Math.min(255, hp))
        tData[i] = hp; tData[i + 1] = hp; tData[i + 2] = hp; tData[i + 3] = 255;
    }
    texCtx.putImageData(sharpData, 0, 0)
    if (window._debugLayers) window._debugLayers.tex_2_highpass = textureCanvas // Clone if needed, but canvas state is current

    // Differential Masking: ERODE Texture (0.7) to prevent halo.
    await maskLayer(textureCanvas, maskImg, config, { threshold: 0.7 })

    // Clone for debug because refineEdge might mutate or return new
    if (window._debugLayers) {
        const dCanvas = document.createElement('canvas')
        dCanvas.width = texWidth; dCanvas.height = texHeight;
        dCanvas.getContext('2d').drawImage(textureCanvas, 0, 0)
        window._debugLayers.tex_3_masked = dCanvas
    }

    // Refine Edge (Final Polish for Texture)
    // Scale erosion/blur by resolution ratio to maintain visual consistency
    const resScale = texWidth / 1000
    const refinedTex = refineEdge(textureCanvas, 2 * resScale, 0.5 * resScale)
    if (window._debugLayers) window._debugLayers.tex_4_refined = refinedTex

    // --- 3. HIGHLIGHTS (Merged into Shading) ---
    // Return empty/null for highlights
    const softHlCanvas = null;

    // Note: We return softHlCanvas, refineEdge will happen in main loop after clipping to product

    const result = {
        shadingCanvas: shadingCanvas,
        textureCanvas: refinedTex,
        highlightCanvas: softHlCanvas
    }

    return result
}

async function maskLayer(layerCanvas, maskImg, config, opts = {}) {
    const ctx = layerCanvas.getContext('2d')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.globalCompositeOperation = 'destination-in'
    // Default to 1.0 (Standard), but allow override via opts
    const edgeSoftness = (opts.edgeSoftness !== undefined) ? opts.edgeSoftness : ((config.mask?.edgeSoftness !== undefined) ? config.mask.edgeSoftness : 1.1);

    // Override defaults with opts
    const contrast = opts.contrast !== undefined ? opts.contrast : 1.1
    const threshold = opts.threshold !== undefined ? opts.threshold : 0.4 // Default: Slight Dilation

    // Apply Smart Smoothing instead of simple blur
    if (edgeSoftness > 0) {
        // We need to draw the mask first to a temp canvas to apply smoothing?
        // Actually, maskLayer draws the mask ONTO the layerCanvas (destination-in).
        // So we should draw the mask, then smooth the alpha of layerCanvas?
        // Or smooth the mask before drawing?

        // Let's smooth the mask draw.
        const maskCanvas = document.createElement('canvas')
        maskCanvas.width = layerCanvas.width
        maskCanvas.height = layerCanvas.height
        const mCtx = maskCanvas.getContext('2d')
        mCtx.imageSmoothingEnabled = true
        mCtx.imageSmoothingQuality = 'high'

        if (maskImg) {
            mCtx.drawImage(maskImg, 0, 0, layerCanvas.width, layerCanvas.height)
        } else if (config.mask && config.mask.points) {
            mCtx.fill()
        }

        // console.time('applySmartSmoothing')
        await applySmartSmoothing(mCtx, layerCanvas.width, layerCanvas.height, edgeSoftness, contrast, threshold)
        // console.timeEnd('applySmartSmoothing')

        ctx.drawImage(maskCanvas, 0, 0)
    } else {
        // Standard draw
        if (maskImg) {
            ctx.drawImage(maskImg, 0, 0, layerCanvas.width, layerCanvas.height)
        } else if (config.mask && config.mask.points) {
            drawSmartClipPath(ctx, config, layerCanvas.width, layerCanvas.height)
            ctx.fill()
        }
    }

    ctx.globalCompositeOperation = 'source-over'
    return layerCanvas
}

function drawSmartClipPath(ctx, config, width, height) {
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

function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => resolve(img)
        img.onerror = reject
        img.src = url
    })
}

function generateDisplacementMap(img, width, height, exclusionImg) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, width, height)

    if (exclusionImg) {
        const dData = ctx.getImageData(0, 0, width, height)
        const eCanvas = document.createElement('canvas')
        eCanvas.width = width
        eCanvas.height = height
        const eCtx = eCanvas.getContext('2d')
        eCtx.imageSmoothingEnabled = true
        eCtx.imageSmoothingQuality = 'high'
        eCtx.drawImage(exclusionImg, 0, 0, width, height)
        const eData = eCtx.getImageData(0, 0, width, height).data

        for (let i = 0; i < dData.data.length; i += 4) {
            if (eData[i + 3] > 0) {
                dData.data[i] = 128
                dData.data[i + 1] = 128
                dData.data[i + 2] = 128
            }
        }
        ctx.putImageData(dData, 0, 0)
    }

    return ctx.getImageData(0, 0, width, height)
}



function refineEdge(canvas, erosion = 2, blur = 1) {
    const width = canvas.width
    const height = canvas.height

    // 1. Create Alpha Mask
    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = width
    maskCanvas.height = height
    const maskCtx = maskCanvas.getContext('2d')
    maskCtx.imageSmoothingEnabled = true
    maskCtx.imageSmoothingQuality = 'high'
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
    resultCtx.imageSmoothingEnabled = true
    resultCtx.imageSmoothingQuality = 'high'
    resultCtx.drawImage(canvas, 0, 0)

    resultCtx.globalCompositeOperation = 'destination-in'
    resultCtx.drawImage(blurCanvas, 0, 0)

    return resultCanvas
}

export async function applySmartSmoothing(ctx, width, height, radius, contrast = 1.1, threshold = 0.4) {
    // Scale radius based on resolution (relative to 1024px)
    // Revert to Linear Scaling: We need the blur radius to be proportionally large at 4K
    // so that the threshold/dilation has enough "gradient" to work with.
    // Sqrt scaling made the edge too tight/sharp at 4K, preventing effective dilation.
    const maxDim = Math.max(width, height)
    const scaleFactor = maxDim / 1024
    const effectiveRadius = radius * scaleFactor

    // 1. Apply Blur
    const tempCanvas = document.createElement('canvas')
    tempCanvas.width = width
    tempCanvas.height = height
    const tempCtx = tempCanvas.getContext('2d')
    tempCtx.imageSmoothingEnabled = true
    tempCtx.imageSmoothingQuality = 'high'
    tempCtx.drawImage(ctx.canvas, 0, 0)

    ctx.clearRect(0, 0, width, height)
    ctx.filter = `blur(${effectiveRadius}px)`
    ctx.drawImage(tempCanvas, 0, 0)
    ctx.filter = 'none'

    // 2. Apply Alpha Contrast (Tighten Edge) + Erosion (Threshold)
    // threshold: < 0.5 = Dilate (Expand), > 0.5 = Erode (Contract)

    // Use WebGL for performance
    try {
        const result = await transformEngine.applyAlphaSmoothingWebGL(ctx.canvas, contrast, threshold)
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(result, 0, 0)
    } catch (e) {
        console.warn("WebGL Smoothing failed, falling back to CPU", e)
        // Fallback or just skip
        const imgData = ctx.getImageData(0, 0, width, height)
        const data = imgData.data

        for (let i = 3; i < data.length; i += 4) {
            const alpha = data[i]
            if (alpha > 0 && alpha < 255) {
                // Normalize to 0-1
                let a = alpha / 255
                // Pivot around threshold
                let val = a - threshold
                val = val * contrast
                val = val + 0.5
                // Clamp
                a = Math.max(0, Math.min(1, val))
                data[i] = a * 255
            }
        }
        ctx.putImageData(imgData, 0, 0)
    }
}

export function getBrightnessCorrection(baseImg, maskImg, config) {
    // Simulation size
    const size = 64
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

    // Calculate Avg Luminance of Base (Masked)
    let totalLum = 0
    let count = 0
    for (let i = 0; i < baseData.length; i += 4) {
        // Check mask alpha
        if (maskData[i + 3] > 128) {
            const lum = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
            totalLum += lum
            count++
        }
    }
    const avgLuminance = count > 0 ? totalLum / count : 128

    // --- Simulate Shading Layers ---

    // 1. Shading (Hard Light)
    const shadingCanvas = document.createElement('canvas')
    shadingCanvas.width = size
    shadingCanvas.height = size
    const shadingCtx = shadingCanvas.getContext('2d')
    const shadingID = shadingCtx.createImageData(size, size)
    const sData = shadingID.data
    const contrast = 1.2

    for (let i = 0; i < baseData.length; i += 4) {
        const gray = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
        let val = (gray - avgLuminance) * contrast + 128
        val = Math.max(0, Math.min(255, val))
        sData[i] = val; sData[i + 1] = val; sData[i + 2] = val; sData[i + 3] = 255
    }
    shadingCtx.putImageData(shadingID, 0, 0)

    // 2. Texture (Hard Light) - Simplified (skip blur for speed/simplicity or do simple box blur)
    // For 64x64, simple averaging is fine.
    // Let's skip texture for brightness correction as it's high-frequency detail (avg ~ 128)
    // It shouldn't affect global brightness much.

    // 3. Highlights (Screen)
    const hlCanvas = document.createElement('canvas')
    hlCanvas.width = size
    hlCanvas.height = size
    const hlCtx = hlCanvas.getContext('2d')
    const hlID = hlCtx.createImageData(size, size)
    const hData = hlID.data
    const hlThreshold = Math.min(240, avgLuminance + 50)

    for (let i = 0; i < baseData.length; i += 4) {
        const gray = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
        let val = 0
        if (gray > hlThreshold) {
            val = (gray - hlThreshold) * 2
        }
        hData[i] = val; hData[i + 1] = val; hData[i + 2] = val; hData[i + 3] = 255
    }
    hlCtx.putImageData(hlID, 0, 0)

    // --- Composite Simulation ---
    // Start with Neutral Gray
    const simCanvas = document.createElement('canvas')
    simCanvas.width = size
    simCanvas.height = size
    const simCtx = simCanvas.getContext('2d')

    simCtx.fillStyle = '#808080' // 128 gray
    simCtx.fillRect(0, 0, size, size)

    // Apply Shading (Hard Light)
    simCtx.globalCompositeOperation = 'hard-light'
    simCtx.globalAlpha = 1.0
    simCtx.drawImage(shadingCanvas, 0, 0)

    // Apply Highlights (Screen)
    simCtx.globalCompositeOperation = 'screen'
    simCtx.globalAlpha = 0.4
    simCtx.drawImage(hlCanvas, 0, 0)

    // Measure Result
    const simData = simCtx.getImageData(0, 0, size, size).data
    let finalLumTotal = 0
    let finalCount = 0

    for (let i = 0; i < simData.length; i += 4) {
        if (maskData[i + 3] > 128) {
            const lum = simData[i] * 0.299 + simData[i + 1] * 0.587 + simData[i + 2] * 0.114
            finalLumTotal += lum
            finalCount++
        }
    }

    const finalAvg = finalCount > 0 ? finalLumTotal / finalCount : 128

    // Calculate Factor
    // If finalAvg is 100 (darker than 128), we need to brighten: 128 / 100 = 1.28
    // Limit factor to avoid extreme blowouts
    let factor = 128 / (finalAvg || 1)
    factor = Math.max(0.8, Math.min(1.5, factor)) // Limit range

    return factor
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

    console.time('calculateAverageLuminance')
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
        drawSmartClipPath(maskCtx, config, size, size)
        maskCtx.fill()
    }
    const maskData = maskCtx.getImageData(0, 0, size, size).data

    let lumList = []
    for (let i = 0; i < baseData.length; i += 4) {
        if (maskData[i + 3] > 128) {
            const lum = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
            lumList.push(lum)
        }
    }

    let avg = 128
    if (lumList.length > 0) {
        lumList.sort((a, b) => a - b)
        const idx = Math.floor(lumList.length * 0.75)
        avg = lumList[idx]
    }

    luminanceCache.set(key, avg)
    console.timeEnd('calculateAverageLuminance')
    return avg
}

const padCache = new Map()

function padImageEdges(img, maskImg, config, padding, width, height) {
    let key = `${img.src}-${width}x${height}-${padding}`
    if (maskImg) key += `-${maskImg.src}`

    if (padCache.has(key)) {
        return padCache.get(key)
    }

    // 1. Isolate the shirt (Hard Mask)
    const isolatedCanvas = document.createElement('canvas')
    isolatedCanvas.width = width
    isolatedCanvas.height = height
    const iCtx = isolatedCanvas.getContext('2d')
    iCtx.drawImage(img, 0, 0, width, height)

    // Hard Masking
    const iData = iCtx.getImageData(0, 0, width, height)

    // Load Mask Data
    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = width
    maskCanvas.height = height
    const mCtx = maskCanvas.getContext('2d')
    mCtx.imageSmoothingEnabled = true
    mCtx.imageSmoothingQuality = 'high'
    if (maskImg) {
        mCtx.drawImage(maskImg, 0, 0, width, height)
    } else if (config.mask && config.mask.points) {
        drawSmartClipPath(mCtx, config, width, height)
        mCtx.fill()
    }
    const mData = mCtx.getImageData(0, 0, width, height).data

    // Apply Thresholded Mask
    for (let i = 3; i < iData.data.length; i += 4) {
        // Jeśli maska nie jest w pełni kryjąca, usuwamy piksel.
        if (mData[i] < 254) {
            iData.data[i] = 0 // Transparent
        }
    }
    iCtx.putImageData(iData, 0, 0)

    // --- KLUCZOWA ZMIANA ---
    // Erozja źródła: Zmniejszamy wycięty obszar o 2px, aby pozbyć się
    // pikseli krawędziowych, które mogą zawierać domieszkę białego tła.
    // Używamy istniejącej funkcji refineEdge (bez rozmycia, tylko erozja).
    const cleanSourceCanvas = refineEdge(isolatedCanvas, 2, 0);

    // 2. Dilate (Smear edges outward)
    // Używamy "czystego" (zerodowanego) źródła do rozmazywania
    const smearCanvas = document.createElement('canvas')
    smearCanvas.width = width
    smearCanvas.height = height
    const sCtx = smearCanvas.getContext('2d')
    sCtx.imageSmoothingEnabled = true
    sCtx.drawImage(cleanSourceCanvas, 0, 0)

    // Iterative smear
    // Zwiększamy nieco liczbę przejść, aby pokryć lukę powstałą po erozji
    const passes = Math.ceil(padding / 2) + 2
    for (let i = 0; i < passes; i++) {
        sCtx.drawImage(sCtx.canvas, -2, 0)
        sCtx.drawImage(sCtx.canvas, 2, 0)
        sCtx.drawImage(sCtx.canvas, 0, -2)
        sCtx.drawImage(sCtx.canvas, 0, 2)
        sCtx.drawImage(sCtx.canvas, -2, -2)
        sCtx.drawImage(sCtx.canvas, 2, 2)
        sCtx.drawImage(sCtx.canvas, -2, 2)
        sCtx.drawImage(sCtx.canvas, 2, -2)
    }

    // 3. Composite Clean Source on top
    // Nakładamy z powrotem "czyste" źródło (zerodowane), a nie isolatedCanvas.
    // Dzięki temu krawędź tekstury będzie pochodzić z rozmazania (smear),
    // które teraz ma kolor wnętrza koszulki, a nie białej obwódki.
    sCtx.drawImage(cleanSourceCanvas, 0, 0)

    padCache.set(key, smearCanvas)
    return smearCanvas
}

// --- DEBUG HELPER ---
window.downloadDebugLayers = function () {
    if (!window._debugLayers) {
        console.warn('No debug layers found. Run a generation first.')
        return
    }
    Object.entries(window._debugLayers).forEach(([name, canvas]) => {
        if (!canvas) return
        try {
            canvas.toBlob(blob => {
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `debug_layer_${name}.png`
                document.body.appendChild(a)
                a.click()
                document.body.removeChild(a)
            })
        } catch (e) {
            console.error(`Failed to download ${name}`, e)
        }
    })

    // Also try to download the raw source blob if available
    if (window._debugBaseUrl) {
        fetch(window._debugBaseUrl).then(res => res.blob()).then(blob => {
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = `raw_source_fetched.webp`
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
        }).catch(e => console.error("Failed to download raw source", e))
    }
}

async function erodeLayer(ctx, width, height, maskImg, config, erosion = 1.5) {
    if (erosion <= 0) return

    ctx.save()
    // 1. Set composite to destination-in (Keep only intersection)
    ctx.globalCompositeOperation = 'destination-in'

    // 2. Helper to draw the mask shape
    const drawMask = (dx, dy) => {
        if (maskImg) {
            ctx.drawImage(maskImg, dx, dy, width, height)
        } else if (config.mask && config.mask.points) {
            ctx.save()
            ctx.translate(dx, dy)
            drawSmartClipPath(ctx, config, width, height)
            ctx.fill()
            ctx.restore()
        }
    }

    // 3. Draw mask at offsets (Up, Down, Left, Right)
    // This effectively "cuts away" pixels that aren't present in the shifted mask
    // Resulting in an eroded shape.
    drawMask(erosion, 0)
    drawMask(-erosion, 0)
    drawMask(0, erosion)
    drawMask(0, -erosion)

    ctx.restore()
}

export function clearLayerCache() {
    layerCache.clear()
    console.log('Layer Cache Cleared')
}