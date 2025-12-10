import { transformEngine } from './transformEngine.js'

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
    const renderId = `[${mockup.id}]`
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


    tick('Canvas Init')
    const canvas = document.createElement('canvas')
    canvas.width = imgWidth
    canvas.height = imgHeight
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    // 1. Background
    ctx.drawImage(baseImg, 0, 0, imgWidth, imgHeight)

    // Prepare Clean Product Canvas
    const cleanProductImgCanvas = document.createElement('canvas');
    cleanProductImgCanvas.width = productImg.width;
    cleanProductImgCanvas.height = productImg.height;
    const cleanCtx = cleanProductImgCanvas.getContext('2d');
    cleanCtx.imageSmoothingEnabled = true;
    cleanCtx.imageSmoothingQuality = 'high';
    cleanCtx.drawImage(productImg, 0, 0);
    tock('Canvas Init')

    // Iterate Layers
    for (const layer of layers) {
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

        // Copy clean product for this layer (to apply brightness/transform independently if needed)
        // Note: Brightness correction is global-ish but heavily dependent on the mask area.
        // We probably want to calculate brightness correction PER LAYER based on that layer's mask/lighting.
        const layerProductCanvas = document.createElement('canvas')
        layerProductCanvas.width = cleanProductImgCanvas.width
        layerProductCanvas.height = cleanProductImgCanvas.height
        const layerProductCtx = layerProductCanvas.getContext('2d')
        layerProductCtx.drawImage(cleanProductImgCanvas, 0, 0)

        // --- Brightness Optimization (Per Layer) ---
        console.time(`Layer ${layers.indexOf(layer)} Brightness`)
        try {
            // Use lightingImg for brightness calculations to match the lighting logic
            const brightnessFactor = getBrightnessCorrection(lightingImg, maskImg, config)
            if (brightnessFactor !== 1) {
                const tempC = document.createElement('canvas')
                tempC.width = layerProductCanvas.width
                tempC.height = layerProductCanvas.height
                const tempCtx = tempC.getContext('2d')
                tempCtx.filter = `brightness(${brightnessFactor})`
                tempCtx.drawImage(layerProductCanvas, 0, 0)

                layerProductCtx.clearRect(0, 0, layerProductCanvas.width, layerProductCanvas.height)
                layerProductCtx.filter = 'none'
                layerProductCtx.drawImage(tempC, 0, 0)
            }
        } catch (e) {
            console.warn("Brightness correction failed", e)
        }
        console.timeEnd(`Layer ${layers.indexOf(layer)} Brightness`)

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
                transformedCanvas = await transformEngine.applyTransform(layerProductCanvas, {
                    type: 'bend',
                    bendConfig: { points: denormalizedPoints, controlPoints: denormalizedControlPoints },
                    canvasWidth: imgWidth, canvasHeight: imgHeight, fit, position, verticalAlign, horizontalAlign,
                    printArea: config.transform.printArea,
                    placement: config.transform.placement,
                    displacementMap,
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
                if (config.transform && config.transform.displacementMap) {
                    console.time('generateDisplacementMap')
                    // Use WebGL version
                    try {
                        displacementMap = await transformEngine.generateDisplacementMapWebGL(lightingImg, imgWidth, imgHeight, foldExclusionImg)
                    } catch (e) {
                        console.error("WebGL Displacement Map failed", e)
                        displacementMap = generateDisplacementMap(lightingImg, imgWidth, imgHeight, foldExclusionImg)
                    }
                    displacementScale = config.transform.displacementScale || 0
                    console.timeEnd('generateDisplacementMap')
                }

                console.time(`Layer ${layers.indexOf(layer)} WebGL Transform`)
                transformedCanvas = await transformEngine.applyTransform(layerProductCanvas, {
                    type: 'perspective',
                    sourcePoints, targetPoints: denormalizedTargetPoints,
                    canvasWidth: imgWidth, canvasHeight: imgHeight, fit, position, verticalAlign, horizontalAlign,
                    printArea: config.transform.printArea,
                    placement: config.transform.placement,
                    displacementMap,
                    displacementScale,
                    offsets: config.transform.offsets
                })
                console.timeEnd(`Layer ${layers.indexOf(layer)} WebGL Transform`)
            }

        } else if (config.mask && config.mask.points) {
            transformedCanvas = layerProductCanvas
        }

        if (transformedCanvas) {
            // 1.5 Apply Product Color (With Knockout)
            if (config.transform && config.transform.productColor) {
                console.time('Product Color')
                const colorCanvas = document.createElement('canvas')
                colorCanvas.width = imgWidth
                colorCanvas.height = imgHeight
                const colorCtx = colorCanvas.getContext('2d')

                // Fill with color
                colorCtx.fillStyle = config.transform.productColor
                colorCtx.fillRect(0, 0, imgWidth, imgHeight)

                if (fit === 'cover') {
                    // KNOCKOUT: Remove color where graphic exists
                    colorCtx.globalCompositeOperation = 'destination-out'

                    // MODE: COVER -> Prioritize killing bleed (Dilation)
                    // MODE: COVER -> Prioritize killing bleed (Dilation)
                    const scaleFactor = Math.max(imgWidth, imgHeight) / 1000
                    const dilationRadius = Math.max(2, Math.ceil(2 * scaleFactor))

                    // Optimization: Use shadowBlur for dilation instead of O(N^2) drawImage loop
                    colorCtx.shadowColor = 'black'
                    colorCtx.shadowBlur = dilationRadius

                    // Draw a few times to ensure the shadow is dense enough to knockout cleanly
                    const passes = 4
                    for (let i = 0; i < passes; i++) {
                        if (transformedCanvas.width === imgWidth) colorCtx.drawImage(transformedCanvas, 0, 0)
                        else colorCtx.drawImage(transformedCanvas, 0, 0, imgWidth, imgHeight)
                    }

                    // Reset shadow
                    colorCtx.shadowBlur = 0
                    colorCtx.shadowColor = 'transparent'
                }

                // Mask to Clipping Mask
                await maskLayer(colorCanvas, maskImg, config)

                // Blend with Base (Multiply)
                ctx.save()
                ctx.globalCompositeOperation = 'multiply'
                ctx.drawImage(colorCanvas, 0, 0)
                ctx.restore()
                console.timeEnd('Product Color')
            }

            // Refine Edges
            const erosion = fit === 'cover' ? 1 : 0
            console.time('refineEdge Product')
            transformedCanvas = refineEdge(transformedCanvas, erosion, 1)
            console.timeEnd('refineEdge Product')

            const productLayer = document.createElement('canvas')
            productLayer.width = canvas.width
            productLayer.height = canvas.height
            const pCtx = productLayer.getContext('2d')

            if (transformedCanvas.width === canvas.width) pCtx.drawImage(transformedCanvas, 0, 0)
            else pCtx.drawImage(transformedCanvas, 0, 0, canvas.width, canvas.height)

            await maskLayer(productLayer, maskImg, config)
            ctx.drawImage(productLayer, 0, 0)
        } else {
            // If no graphic, still render product color if set
            if (config.transform && config.transform.productColor) {
                const colorCanvas = document.createElement('canvas')
                colorCanvas.width = imgWidth
                colorCanvas.height = imgHeight
                const colorCtx = colorCanvas.getContext('2d')
                colorCtx.fillStyle = config.transform.productColor
                colorCtx.fillRect(0, 0, imgWidth, imgHeight)
                await maskLayer(colorCanvas, maskImg, config)
                ctx.save()
                ctx.globalCompositeOperation = 'multiply'
                ctx.drawImage(colorCanvas, 0, 0)
                ctx.restore()
            }
        }
        // 3. Shading & Blending
        if ((config.mask && config.mask.points) || maskImg) {
            tick('Get Lighting Layers (Cache)')
            const { shadingCanvas: baseShading, textureCanvas: baseTexture, highlightCanvas: baseHighlight } = await getLightingLayers(lightingImg, maskImg, config, lightingWidth, lightingHeight, canvas.width, canvas.height)
            tock('Get Lighting Layers (Cache)')

            // --- A. SHADING ---
            console.time('Shading Blend')
            const shadingCanvas = document.createElement('canvas')
            shadingCanvas.width = canvas.width
            shadingCanvas.height = canvas.height
            const sCtx = shadingCanvas.getContext('2d')
            sCtx.drawImage(baseShading, 0, 0)

            if (transformedCanvas) {
                sCtx.globalCompositeOperation = 'destination-in'
                if (transformedCanvas.width === canvas.width) sCtx.drawImage(transformedCanvas, 0, 0)
                else sCtx.drawImage(transformedCanvas, 0, 0, canvas.width, canvas.height)
            }

            ctx.save()
            ctx.globalCompositeOperation = 'multiply'
            ctx.globalAlpha = 1.0
            ctx.drawImage(shadingCanvas, 0, 0)
            ctx.restore()
            console.timeEnd('Shading Blend')

            // --- B. TEXTURE ---
            // Texture is already fully prepared (masked to shirt + refineEdge) in the cache
            console.time('Texture Blend')
            ctx.save()
            ctx.globalCompositeOperation = 'hard-light'
            ctx.globalAlpha = 0.6
            ctx.drawImage(baseTexture, 0, 0)
            ctx.restore()
            console.timeEnd('Texture Blend')

            // --- C. HIGHLIGHTS ---
            console.time('Highlights Blend')
            const hlCanvas = document.createElement('canvas')
            hlCanvas.width = canvas.width
            hlCanvas.height = canvas.height
            const hlCtx = hlCanvas.getContext('2d')
            hlCtx.drawImage(baseHighlight, 0, 0)

            if (transformedCanvas) {
                hlCtx.globalCompositeOperation = 'destination-in'
                if (transformedCanvas.width === canvas.width) hlCtx.drawImage(transformedCanvas, 0, 0)
                else hlCtx.drawImage(transformedCanvas, 0, 0, canvas.width, canvas.height)
            }

            // Note: Highlights in cache are NOT refineEdged yet because that depends on the clip?
            // Actually original code did refineEdge(softHlCanvas) which was clipped to transformedCanvas in the original code? 
            // Original:
            // 1. Draw HL
            // 2. Clip to transformedCanvas (if exists)
            // 3. Mask to maskImg
            // 4. refineEdge
            //
            // If we cache the HL layer, it's only masked to maskImg. 
            // Prior clipping to transformedCanvas happens *before* refineEdge in original logic (lines 535-538, then 545 refineEdge).
            // So we must refineEdge AFTER clipping to transformedCanvas.
            // But refineEdge affects the *alpha* edge.

            // HYBRID: We perform the clipping above. Now we refine the edge of the *result*.
            // console.time('refineEdge Highlights')
            const refinedHl = refineEdge(hlCanvas, 2, 0.5)
            // console.timeEnd('refineEdge Highlights')

            ctx.save()
            ctx.globalCompositeOperation = 'screen'
            ctx.globalAlpha = 0.6
            ctx.drawImage(refinedHl, 0, 0)
            ctx.restore()
            console.timeEnd('Highlights Blend')

            // --- DEBUG HOOKS ---
            window._debugLayers.shading = shadingCanvas
            window._debugLayers.texture = baseTexture
            window._debugLayers.highlights = refinedHl
        }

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

async function getLightingLayers(lightingImg, maskImg, config, lightingWidth, lightingHeight, outputWidth, outputHeight) {
    // Create unique key
    let key = `${lightingImg.src}-${maskImg ? maskImg.src : 'nomask'}-${outputWidth}x${outputHeight}`
    if (config.mask && config.mask.points) key += JSON.stringify(config.mask.points)
    key += '-v1'

    if (layerCache.has(key)) {
        // console.log('Using Cached Lighting Layers')
        const cached = layerCache.get(key)
        if (cached instanceof Promise) {
            // console.log('Waiting for pending Lighting Layers...')
        }
        return cached
    }

    const task = _computeLightingLayers(lightingImg, maskImg, config, lightingWidth, lightingHeight, outputWidth, outputHeight)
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

async function _computeLightingLayers(lightingImg, maskImg, config, lightingWidth, lightingHeight, outputWidth, outputHeight) {
    // console.log('Computing Lighting Layers...')

    // Padded Source
    const paddingAmount = Math.max(8, Math.ceil(Math.min(lightingWidth, lightingHeight) / 100))
    // console.time('padImageEdges')
    const paddedLightingCanvas = padImageEdges(lightingImg, maskImg, config, paddingAmount, lightingWidth, lightingHeight)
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

    // --- 1. SHADING (Shadows) ---
    // console.time('Shading Loop')
    const shadingCanvasLowRes = document.createElement('canvas')
    shadingCanvasLowRes.width = lightingWidth
    shadingCanvasLowRes.height = lightingHeight
    const shadingCtxLowRes = shadingCanvasLowRes.getContext('2d')
    const shadingID = shadingCtxLowRes.createImageData(lightingWidth, lightingHeight)
    const sData = shadingID.data
    const shadowStrength = 1.8;
    const maxShadowOpacity = 0.85;

    for (let i = 0; i < lightingData.length; i += 4) {
        const gray = lightingData[i] * 0.299 + lightingData[i + 1] * 0.587 + lightingData[i + 2] * 0.114
        let val = 255;
        if (gray < avgLuminance) {
            const diff = (avgLuminance - gray);
            let shadow = diff * shadowStrength;
            shadow += (Math.random() - 0.5) * 4;
            val = 255 - shadow;
        }
        val = Math.max(255 * (1 - maxShadowOpacity), Math.min(255, val));
        sData[i] = val; sData[i + 1] = val; sData[i + 2] = val; sData[i + 3] = 255;
    }
    // console.timeEnd('Shading Loop')
    shadingCtxLowRes.putImageData(shadingID, 0, 0)

    // Upscale / Smooth Shading
    const shadingCanvas = document.createElement('canvas')
    shadingCanvas.width = outputWidth
    shadingCanvas.height = outputHeight
    const shadingCtx = shadingCanvas.getContext('2d')
    shadingCtx.imageSmoothingEnabled = true
    shadingCtx.imageSmoothingQuality = 'high'

    // Always apply at least a slight blur to smooth out pixel/block artifacts from shadows
    const upscaleRatio = outputWidth / lightingWidth
    // If upscaling, blur more. If 1:1, still blur slightly (e.g. 1px) to hide JPEG noise amplification.
    const blurRadius = Math.max(1.5, upscaleRatio > 1.1 ? upscaleRatio : 0)

    if (blurRadius > 0) shadingCtx.filter = `blur(${blurRadius}px)`
    shadingCtx.drawImage(shadingCanvasLowRes, 0, 0, outputWidth, outputHeight)
    shadingCtx.filter = 'none'

    // Mask Shading (Generic Mask)
    await maskLayer(shadingCanvas, maskImg, config)


    // --- 2. TEXTURE (Band Pass: SlightlyBlurred - VeryBlurred) ---
    // We treat the "Sharp" source as slightly blurred to remove high-frequency noise/artifacts (like JPEG blocks)
    // while keeping the texture grain which is mid-high frequency.
    const texCanvas = document.createElement('canvas')
    texCanvas.width = outputWidth
    texCanvas.height = outputHeight
    const texCtx = texCanvas.getContext('2d', { willReadFrequently: true })

    // Band-pass "High" Cutoff: Blur radius to kill artifacts (e.g. 0.5px - 1.5px)
    // We cap this at 2.5px to aggressively kill 8px block edges in 4K.
    const artifactBlur = Math.max(0.5, Math.min(2.5, Math.min(outputWidth, outputHeight) / 1500))
    texCtx.filter = `blur(${artifactBlur}px)`
    texCtx.drawImage(paddedLightingCanvas, 0, 0, outputWidth, outputHeight)
    texCtx.filter = 'none'

    const sharpData = texCtx.getImageData(0, 0, outputWidth, outputHeight)

    const blurCanvas = document.createElement('canvas')
    blurCanvas.width = outputWidth
    blurCanvas.height = outputHeight
    const blurCtx = blurCanvas.getContext('2d')

    // Band-pass "Low" Cutoff: Defines the "size" of details we keep.
    // Reducing to width/600 (~7px) targets strictly fine grain.
    const texBlur = Math.max(2, Math.min(outputWidth, outputHeight) / 600)
    blurCtx.filter = `blur(${texBlur}px)`
    blurCtx.drawImage(paddedLightingCanvas, 0, 0, outputWidth, outputHeight)
    const blurData = blurCtx.getImageData(0, 0, outputWidth, outputHeight)

    // Get Shading Data (for masking texture in shadows)
    const shadingData = shadingCtx.getImageData(0, 0, outputWidth, outputHeight).data

    const tData = sharpData.data
    const bData = blurData.data
    const textureContrast = 2.0
    // console.time('Texture Loop')
    for (let i = 0; i < tData.length; i += 4) {
        const s = 0.299 * tData[i] + 0.587 * tData[i + 1] + 0.114 * tData[i + 2]
        const b = 0.299 * bData[i] + 0.587 * bData[i + 1] + 0.114 * bData[i + 2]
        let hp = (s - b) * textureContrast + 128

        // Suppress texture in dark shadows to hide noise/artifacts
        const brightness = shadingData[i] / 255.0

        // Aggressive Suppression: Start fading early (0.95) to cover mid-tone blocks.
        if (brightness < 0.95) {
            // Ramp: 0.5 -> 0.0 (flat), 0.95 -> 1.0 (full)
            const preserveFactor = Math.max(0, (brightness - 0.5) / 0.45)
            // Apply easing
            const smoothFactor = preserveFactor * preserveFactor * (3 - 2 * preserveFactor)
            hp = 128 + (hp - 128) * smoothFactor
        }

        hp = Math.max(0, Math.min(255, hp))
        tData[i] = hp; tData[i + 1] = hp; tData[i + 2] = hp; tData[i + 3] = 255;
    }
    // console.timeEnd('Texture Loop')
    texCtx.putImageData(sharpData, 0, 0)

    await maskLayer(texCanvas, maskImg, config)

    // Refine Edge (Final Polish for Texture)
    // console.time('refineEdge Texture')
    const refinedTex = refineEdge(texCanvas, 2, 0.5)
    // console.timeEnd('refineEdge Texture')


    // --- 3. HIGHLIGHTS ---
    const hlCanvasLowRes = document.createElement('canvas')
    hlCanvasLowRes.width = lightingWidth
    hlCanvasLowRes.height = lightingHeight
    const hlCtxLowRes = hlCanvasLowRes.getContext('2d')
    const hlID = hlCtxLowRes.createImageData(lightingWidth, lightingHeight)
    const hData = hlID.data
    const hlStrength = 0.8;

    console.time('Highlights Loop')
    for (let i = 0; i < lightingData.length; i += 4) {
        const gray = lightingData[i] * 0.299 + lightingData[i + 1] * 0.587 + lightingData[i + 2] * 0.114
        let val = 0;
        if (gray > avgLuminance) {
            val = (gray - avgLuminance) * hlStrength;
            val += (Math.random() - 0.5) * 4;
        }
        val = Math.max(0, Math.min(255, val));
        hData[i] = val; hData[i + 1] = val; hData[i + 2] = val; hData[i + 3] = 255;
    }
    console.timeEnd('Highlights Loop')
    hlCtxLowRes.putImageData(hlID, 0, 0)

    const hlCanvas = document.createElement('canvas')
    hlCanvas.width = outputWidth
    hlCanvas.height = outputHeight
    const hlCtx = hlCanvas.getContext('2d')
    hlCtx.imageSmoothingEnabled = true
    hlCtx.imageSmoothingQuality = 'high'
    if (blurRadius > 0) hlCtx.filter = `blur(${blurRadius}px)`
    hlCtx.drawImage(hlCanvasLowRes, 0, 0, outputWidth, outputHeight)
    hlCtx.filter = 'none'

    await maskLayer(hlCanvas, maskImg, config)

    const softHlCanvas = document.createElement('canvas')
    softHlCanvas.width = outputWidth
    softHlCanvas.height = outputHeight
    const softHlCtx = softHlCanvas.getContext('2d')
    const hiScaleFactor = Math.max(outputWidth, outputHeight) / 1024
    softHlCtx.filter = `blur(${5 * hiScaleFactor}px)`
    softHlCtx.drawImage(hlCanvas, 0, 0)

    await maskLayer(softHlCanvas, maskImg, config)

    // Note: We return softHlCanvas, refineEdge will happen in main loop after clipping to product

    const result = {
        shadingCanvas: shadingCanvas,
        textureCanvas: refinedTex,
        highlightCanvas: softHlCanvas
    }

    return result
}

async function maskLayer(layerCanvas, maskImg, config) {
    const ctx = layerCanvas.getContext('2d')
    ctx.globalCompositeOperation = 'destination-in'
    const edgeSoftness = config.mask?.edgeSoftness || 0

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

        if (maskImg) {
            mCtx.drawImage(maskImg, 0, 0, layerCanvas.width, layerCanvas.height)
        } else if (config.mask && config.mask.points) {
            mCtx.fill()
        }

        // console.time('applySmartSmoothing')
        await applySmartSmoothing(mCtx, layerCanvas.width, layerCanvas.height, edgeSoftness)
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
    ctx.drawImage(img, 0, 0, width, height)

    if (exclusionImg) {
        const dData = ctx.getImageData(0, 0, width, height)
        const eCanvas = document.createElement('canvas')
        eCanvas.width = width
        eCanvas.height = height
        const eCtx = eCanvas.getContext('2d')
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

export async function applySmartSmoothing(ctx, width, height, radius) {
    // Scale radius based on resolution (relative to 1024px)
    // This ensures that "1px" looks the same on a 4k image as it does on a 1k image.
    const maxDim = Math.max(width, height)
    const scaleFactor = maxDim / 1024
    const effectiveRadius = radius * scaleFactor

    // 1. Apply Blur
    const tempCanvas = document.createElement('canvas')
    tempCanvas.width = width
    tempCanvas.height = height
    const tempCtx = tempCanvas.getContext('2d')
    tempCtx.drawImage(ctx.canvas, 0, 0)

    ctx.clearRect(0, 0, width, height)
    ctx.filter = `blur(${effectiveRadius}px)`
    ctx.drawImage(tempCanvas, 0, 0)
    ctx.filter = 'none'

    // 2. Apply Alpha Contrast (Tighten Edge)
    // Use WebGL for performance
    try {
        const result = await transformEngine.applyAlphaSmoothingWebGL(ctx.canvas, 2.5)
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(result, 0, 0)
    } catch (e) {
        console.warn("WebGL Smoothing failed, falling back to CPU", e)
        // Fallback or just skip
        const imgData = ctx.getImageData(0, 0, width, height)
        const data = imgData.data
        const contrast = 2.5

        for (let i = 3; i < data.length; i += 4) {
            const alpha = data[i]
            if (alpha > 0 && alpha < 255) {
                let val = alpha - 128
                val = val * contrast
                val = val + 128
                data[i] = Math.max(0, Math.min(255, val))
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

    let totalLum = 0
    let count = 0
    for (let i = 0; i < baseData.length; i += 4) {
        if (maskData[i + 3] > 128) {
            const lum = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
            totalLum += lum
            count++
        }
    }
    const avg = count > 0 ? totalLum / count : 128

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
}