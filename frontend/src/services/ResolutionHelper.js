/*
 * ResolutionHelper.js
 * Handles logic for ensuring the correct resolution image is available.
 */
import { updateMockup, getUploadUrl } from './mockupApi.js'

/**
 * Ensures the mockup has the required resolution image available.
 * If 2K is requested but missing:
 * 1. Checks if Upscaled (4K) exists.
 * 2. If 4K exists: Downloads 4K, resizes to 2K, uploads to R2, updates Mockup.
 * 3. If 4K missing: Falls back to Original (1K) (returns original URL).
 * 
 * @param {Object} mockup - The mockup object
 * @param {String} resolution - '1k', '2k', '4k'
 * @returns {Promise<String>} - The URL of the image to use for rendering
 */
export async function ensureResolution(mockup, resolution) {
    // 1. Easy cases
    if (resolution === '1k') {
        return mockup.base_image_url
    }

    if (resolution === '4k') {
        // If upscaled exists, use it. If not, fallback to base.
        return mockup.upscaled_base_image_url || mockup.base_image_url
    }

    if (resolution === '2k') {
        // Check if we already have medium
        if (mockup.medium_base_image_url) {
            return mockup.medium_base_image_url
        }

        // Logic: active generation of 2K asset
        // Requirement: "If 2K version is absent, it should use the 4K version, downscale it to 2K, then upload and store"
        // Update: "If upscaled MISSING (or same as base): Skip generation/upload. Fallback to using base_image_path"

        const hasUpscaled = mockup.upscaled_base_image_path && mockup.upscaled_base_image_path !== mockup.base_image_path

        if (!hasUpscaled) {
            console.log(`[ResolutionHelper] 2K requested but no 4K source. Fallback to 1K for Mockup ${mockup.id}`)
            return mockup.base_image_url
        }

        console.log(`[ResolutionHelper] Generating 2K asset for Mockup ${mockup.id}...`)

        try {
            // 1. Download 4K
            // We use the URL which should be a presigned GET
            const img = await loadImage(mockup.upscaled_base_image_url)

            // 2. Resize to 2K (max dimension 2048)
            const canvas = document.createElement('canvas')
            const maxDim = 2048
            let w = img.naturalWidth
            let h = img.naturalHeight

            if (w > maxDim || h > maxDim) {
                if (w > h) {
                    h = Math.round(h * (maxDim / w))
                    w = maxDim
                } else {
                    w = Math.round(w * (maxDim / h))
                    h = maxDim
                }
            }

            canvas.width = w
            canvas.height = h
            const ctx = canvas.getContext('2d')
            ctx.imageSmoothingEnabled = true
            ctx.imageSmoothingQuality = 'high'
            ctx.drawImage(img, 0, 0, w, h)

            // 3. Export to Blob
            // Preserve original format if possible, but canvas export usually defaults to png or jpeg.
            // Let's use JPEG 95% for efficiency unless it was PNG (transparency).
            // But base images are usually JPEGs in this system.
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.95))
            const file = new File([blob], `medium_${mockup.id}.webp`, { type: 'image/webp' })

            // 4. Upload to R2 (Direct Put)
            // We need to implement a helper for this similar to createMockup
            // We'll reuse the logic from mockupApi but we need to do it here or expose it.
            // Let's assume we can use the `getUploadUrl` from api.

            const folder = 'base'
            // Construct filename with .webp extension
            const baseName = mockup.base_image_path.split('/').pop().split('.')[0]
            const filename = `medium_${baseName}.webp`
            const { url, key } = await getUploadUrl(filename, file.type, folder)

            await fetch(url, {
                method: 'PUT',
                body: file,
                headers: { 'Content-Type': file.type }
            })

            // 5. Update Mockup Record
            // We update ONLY the medium_base_image_path.
            await updateMockup(mockup.id, { medium_base_image_path: key })

            // 6. Return new URL (we can construct it or just use the object URL for now to be fast)
            // But the system expects a URL that might be used for caching or whatever.
            // `updateMockup` returns the updated object, but sometimes we just want to proceed.
            // Let's return the blob URL for immediate use to avoid waiting for S3 consistency?
            // Actually, we should probably just return the URL we just uploaded TO? No, that's a PUT url.
            // We need a GET url. The backend `updateMockup` response will have the new `medium_base_image_url` (presigned).

            // Let's refetch/use response
            // const updatedMockup = await updateMockup(...)
            // return updatedMockup.medium_base_image_url

            // Re-fetch to be safe and get fresh presigned URL
            // Or just return URL.createObjectURL(blob) for this session's render to save bandwidth?
            // "it should use the medium version to models.py so it can store medium resolution filename"
            // We did store it.

            console.log(`[ResolutionHelper] 2K asset generated and saved.`)
            return URL.createObjectURL(blob)

        } catch (e) {
            console.error("[ResolutionHelper] Failed to generate 2K asset", e)
            return mockup.base_image_url // Fallback
        }
    }
}

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image()
        img.crossOrigin = "Anonymous" // Important for canvas export
        img.onload = () => resolve(img)
        img.onerror = reject
        img.src = src
    })
}
