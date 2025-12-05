import { transformEngine } from './transformEngine.js'

/**
 * Renders a mockup with the given configuration and product image.
 * Applies masking, shading, texture, and highlights.
 * 
 * @param {Object} mockup - The mockup object containing base_image_url, mask_image, config_json, etc.
 * @param {HTMLImageElement} productImg - The loaded product image element.
 * @param {Object} options - Optional parameters.
 * @param {HTMLImageElement} [options.baseImg] - Pre-loaded base image. If not provided, it will be loaded from mockup.base_image_url.
 * @param {HTMLImageElement} [options.maskImg] - Pre-loaded mask image. If not provided, it will be loaded from mockup.mask_image.
 * @param {boolean} [options.force512] - If true, resizes the output to max 512x512 (maintaining aspect ratio).
 * @returns {Promise<{blob: Blob, url: string}>} - The generated image as a Blob and Data URL.
 */
export async function renderMockup(mockup, productImg, options = {}) {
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

    // Load base image
    const baseImg = options.baseImg || await loadImage(mockup.base_image_url)
    const imgWidth = baseImg.naturalWidth || baseImg.width
    const imgHeight = baseImg.naturalHeight || baseImg.height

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

        // Load Mask
        let maskImg = null
        if (layer.maskUrl) {
            try {
                maskImg = await loadImage(layer.maskUrl)
            } catch (e) {
                console.error("Failed to load mask image", e)
            }
        }

        // Load Fold Exclusion
        let foldExclusionImg = null
        if (config.transform && config.transform.foldExclusionMask) {
            try {
                foldExclusionImg = await loadImage(config.transform.foldExclusionMask)
            } catch (e) {
                console.error("Failed to load fold exclusion mask", e)
            }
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
        try {
            const brightnessFactor = getBrightnessCorrection(baseImg, maskImg, config)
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
                const displacementMap = generateDisplacementMap(baseImg, imgWidth, imgHeight, foldExclusionImg)
                const displacementScale = config.transform.displacementScale || 0

                transformedCanvas = await transformEngine.applyTransform(layerProductCanvas, {
                    type: 'bend',
                    bendConfig: { points: denormalizedPoints, controlPoints: denormalizedControlPoints },
                    canvasWidth: imgWidth, canvasHeight: imgHeight, fit, position, verticalAlign, horizontalAlign,
                    printArea: config.transform.printArea,
                    warpVectors: config.transform.warpVectors,
                    placement: config.transform.placement,
                    displacementMap,
                    displacementScale,
                    offsets: config.transform.offsets
                })
            } else {
                const sourcePoints = config.transform.sourcePoints || [0, 0, 1, 0, 1, 1, 0, 1]
                const targetPointsFlat = Array.isArray(config.mask.points[0]) ? config.mask.points : config.mask.points.reduce((acc, p) => [...acc, p.x, p.y], [])
                const denormalizedTargetPoints = targetPointsFlat.map((c, i) => (i % 2 === 0) ? c * imgWidth : c * imgHeight)

                const displacementMap = generateDisplacementMap(baseImg, imgWidth, imgHeight, foldExclusionImg)
                const displacementScale = config.transform.displacementScale || 0

                transformedCanvas = await transformEngine.applyTransform(layerProductCanvas, {
                    type: 'perspective',
                    sourcePoints, targetPoints: denormalizedTargetPoints,
                    canvasWidth: imgWidth, canvasHeight: imgHeight, fit, position, verticalAlign, horizontalAlign,
                    printArea: config.transform.printArea,
                    warpVectors: config.transform.warpVectors,
                    placement: config.transform.placement,
                    displacementMap,
                    displacementScale,
                    offsets: config.transform.offsets
                })
            }

        } else if (config.mask && config.mask.points) {
            transformedCanvas = layerProductCanvas
        }

        if (transformedCanvas) {
            // 1.5 Apply Product Color (With Knockout)
            if (config.transform && config.transform.productColor) {
                const colorCanvas = document.createElement('canvas')
                colorCanvas.width = imgWidth
                colorCanvas.height = imgHeight
                const colorCtx = colorCanvas.getContext('2d')

                // Fill with color
                colorCtx.fillStyle = config.transform.productColor
                colorCtx.fillRect(0, 0, imgWidth, imgHeight)

                // KNOCKOUT: Remove color where graphic exists
                colorCtx.globalCompositeOperation = 'destination-out'

                if (fit === 'cover') {
                    // MODE: COVER -> Prioritize killing bleed (Dilation)
                    const scaleFactor = Math.max(imgWidth, imgHeight) / 1000
                    const dilationRadius = Math.max(2, Math.ceil(2 * scaleFactor))
                    for (let ox = -dilationRadius; ox <= dilationRadius; ox++) {
                        for (let oy = -dilationRadius; oy <= dilationRadius; oy++) {
                            if (transformedCanvas.width === imgWidth) colorCtx.drawImage(transformedCanvas, ox, oy)
                            else colorCtx.drawImage(transformedCanvas, ox, oy, imgWidth, imgHeight)
                        }
                    }
                } else {
                    // MODE: FIT/CONTAIN -> Prioritize clean edges (No Halo)
                    if (transformedCanvas.width === imgWidth) {
                        colorCtx.drawImage(transformedCanvas, 0, 0)
                        colorCtx.drawImage(transformedCanvas, 0, 0)
                        colorCtx.drawImage(transformedCanvas, 0, 0)
                    } else {
                        colorCtx.drawImage(transformedCanvas, 0, 0, imgWidth, imgHeight)
                        colorCtx.drawImage(transformedCanvas, 0, 0, imgWidth, imgHeight)
                        colorCtx.drawImage(transformedCanvas, 0, 0, imgWidth, imgHeight)
                    }
                }

                // Mask to Clipping Mask
                maskLayer(colorCanvas, maskImg, config)

                // Blend with Base (Multiply)
                ctx.save()
                ctx.globalCompositeOperation = 'multiply'
                ctx.drawImage(colorCanvas, 0, 0)
                ctx.restore()
            }

            // Refine Edges
            const erosion = fit === 'cover' ? 1 : 0
            transformedCanvas = refineEdge(transformedCanvas, erosion, 1)

            const productLayer = document.createElement('canvas')
            productLayer.width = canvas.width
            productLayer.height = canvas.height
            const pCtx = productLayer.getContext('2d')

            if (transformedCanvas.width === canvas.width) pCtx.drawImage(transformedCanvas, 0, 0)
            else pCtx.drawImage(transformedCanvas, 0, 0, canvas.width, canvas.height)

            maskLayer(productLayer, maskImg, config)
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
                maskLayer(colorCanvas, maskImg, config)
                ctx.save()
                ctx.globalCompositeOperation = 'multiply'
                ctx.drawImage(colorCanvas, 0, 0)
                ctx.restore()
            }
        }

        // 3. Shading & Blending
        if ((config.mask && config.mask.points) || maskImg) {
            const tempCanvas = document.createElement('canvas')
            tempCanvas.width = canvas.width
            tempCanvas.height = canvas.height
            const tempCtx = tempCanvas.getContext('2d')
            tempCtx.drawImage(baseImg, 0, 0)
            const baseData = tempCtx.getImageData(0, 0, canvas.width, canvas.height).data

            // Auto-Exposure (Re-calc for shading logic if needed, or reuse)
            const avgLuminance = calculateAverageLuminance(baseImg, maskImg, config)

            // Volume (Shading)
            const shadingCanvas = document.createElement('canvas')
            shadingCanvas.width = canvas.width
            shadingCanvas.height = canvas.height
            const shadingCtx = shadingCanvas.getContext('2d')
            shadingCtx.imageSmoothingEnabled = true
            shadingCtx.imageSmoothingQuality = 'high'
            const shadingID = shadingCtx.createImageData(canvas.width, canvas.height)
            const sData = shadingID.data
            const contrast = 1.2;

            for (let i = 0; i < baseData.length; i += 4) {
                const gray = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
                let val = (gray - avgLuminance) * contrast + 128;
                val = Math.max(0, Math.min(255, val));
                sData[i] = val; sData[i + 1] = val; sData[i + 2] = val; sData[i + 3] = 255;
            }
            shadingCtx.putImageData(shadingID, 0, 0)

            if (transformedCanvas) {
                shadingCtx.globalCompositeOperation = 'destination-in'
                if (transformedCanvas.width === canvas.width) shadingCtx.drawImage(transformedCanvas, 0, 0)
                else shadingCtx.drawImage(transformedCanvas, 0, 0, canvas.width, canvas.height)
            }

            maskLayer(shadingCanvas, maskImg, config)

            ctx.save()
            ctx.globalCompositeOperation = 'hard-light'
            ctx.globalAlpha = 1.0
            ctx.drawImage(shadingCanvas, 0, 0)
            ctx.restore()

            // Texture
            const texCanvas = document.createElement('canvas')
            texCanvas.width = canvas.width
            texCanvas.height = canvas.height
            const texCtx = texCanvas.getContext('2d')
            texCtx.imageSmoothingEnabled = true
            texCtx.imageSmoothingQuality = 'high'
            const blurCanvas = document.createElement('canvas')
            blurCanvas.width = canvas.width
            blurCanvas.height = canvas.height
            const blurCtx = blurCanvas.getContext('2d')
            blurCtx.filter = 'blur(2px)'
            blurCtx.drawImage(baseImg, 0, 0)
            const blurData = blurCtx.getImageData(0, 0, canvas.width, canvas.height).data
            const texID = texCtx.createImageData(canvas.width, canvas.height)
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
                if (transformedCanvas.width === canvas.width) texCtx.drawImage(transformedCanvas, 0, 0)
                else texCtx.drawImage(transformedCanvas, 0, 0, canvas.width, canvas.height)
            }

            maskLayer(texCanvas, maskImg, config)

            ctx.save()
            ctx.globalCompositeOperation = 'hard-light'
            ctx.globalAlpha = 0.6
            ctx.drawImage(texCanvas, 0, 0)
            ctx.restore()

            // Highlights
            const hlCanvas = document.createElement('canvas')
            hlCanvas.width = canvas.width
            hlCanvas.height = canvas.height
            const hlCtx = hlCanvas.getContext('2d')
            hlCtx.imageSmoothingEnabled = true
            hlCtx.imageSmoothingQuality = 'high'
            const hlID = hlCtx.createImageData(canvas.width, canvas.height)
            const hData = hlID.data
            const hlThreshold = Math.min(240, avgLuminance + 50);

            for (let i = 0; i < baseData.length; i += 4) {
                const gray = baseData[i] * 0.299 + baseData[i + 1] * 0.587 + baseData[i + 2] * 0.114
                let val = 0;
                if (gray > hlThreshold) {
                    val = (gray - hlThreshold) * 2;
                }
                hData[i] = val; hData[i + 1] = val; hData[i + 2] = val; hData[i + 3] = 255;
            }
            hlCtx.putImageData(hlID, 0, 0)

            const softHlCanvas = document.createElement('canvas')
            softHlCanvas.width = canvas.width
            softHlCanvas.height = canvas.height
            const softHlCtx = softHlCanvas.getContext('2d')
            softHlCtx.filter = 'blur(5px)'
            softHlCtx.drawImage(hlCanvas, 0, 0)

            if (transformedCanvas) {
                softHlCtx.globalCompositeOperation = 'destination-in'
                if (transformedCanvas.width === canvas.width) softHlCtx.drawImage(transformedCanvas, 0, 0)
                else softHlCtx.drawImage(transformedCanvas, 0, 0, canvas.width, canvas.height)
            }

            maskLayer(softHlCanvas, maskImg, config)

            ctx.save()
            ctx.globalCompositeOperation = 'screen'
            ctx.globalAlpha = 0.4
            ctx.drawImage(softHlCanvas, 0, 0)
            ctx.restore()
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

    return new Promise((resolve) => {
        finalCanvas.toBlob((blob) => {
            resolve({
                blob,
                url: finalCanvas.toDataURL('image/png')
            })
        }, 'image/png')
    })
}

function maskLayer(layerCanvas, maskImg, config) {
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
            drawSmartClipPath(mCtx, config, layerCanvas.width, layerCanvas.height)
            mCtx.fill()
        }

        applySmartSmoothing(mCtx, layerCanvas.width, layerCanvas.height, edgeSoftness)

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
    const ctx = canvas.getContext('2d')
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

export function applySmartSmoothing(ctx, width, height, radius) {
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
    const imgData = ctx.getImageData(0, 0, width, height)
    const data = imgData.data
    const contrast = 2.5 // Increased for tighter edges (was 1.5)

    for (let i = 3; i < data.length; i += 4) {
        const alpha = data[i]
        if (alpha > 0 && alpha < 255) {
            // Map 0-255 to -128 to 128
            let val = alpha - 128
            // Apply contrast
            val = val * contrast
            // Map back
            val = val + 128
            // Clamp
            data[i] = Math.max(0, Math.min(255, val))
        }
    }
    ctx.putImageData(imgData, 0, 0)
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

export function calculateAverageLuminance(baseImg, maskImg, config) {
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
    return count > 0 ? totalLum / count : 128
}
