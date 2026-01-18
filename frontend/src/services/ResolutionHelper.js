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

        let blobUrl = null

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

            // Create blob URL immediately - we'll use this if upload fails
            blobUrl = URL.createObjectURL(blob)

            const file = new File([blob], `medium_${mockup.id}.webp`, { type: 'image/webp' })

            // 4. Try to upload to R2 (may fail for anonymous users)
            try {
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
                await updateMockup(mockup.id, { medium_base_image_path: key })
                console.log(`[ResolutionHelper] 2K asset generated and saved to R2.`)
            } catch (uploadError) {
                // Upload failed (likely 401 for anonymous users) - but we still have the blob
                console.log('[ResolutionHelper] Could not upload 2K to R2 (user may not be logged in). Using client-side generated 2K.')
            }

            // 6. Return blob URL (works regardless of whether upload succeeded)
            return blobUrl

        } catch (e) {
            console.error("[ResolutionHelper] Failed to generate 2K asset from 4K source", e)
            // If we have a blobUrl, use it. Otherwise fall back to base.
            if (blobUrl) {
                return blobUrl
            }
            return mockup.base_image_url // Fallback to 1K only if 4K download failed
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
