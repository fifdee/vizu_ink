import { env, SamModel, AutoProcessor, RawImage } from '@xenova/transformers';

// Skip local model checks since we're running in browser
env.allowLocalModels = false;

class SegmentationService {
    constructor() {
        this.model = null;
        this.processor = null;
        this.isInitializing = false;
        this.initPromise = null;

        // Cache for embeddings
        this.lastImageSrc = null;
        this.imageEmbeddings = null;
        this.imagePositionalEmbeddings = null;
        this.imageInputs = null;
        this.rawImage = null; // Cache the RawImage object
        this.lastImageInput = null; // Cache the input object reference
    }

    async initialize() {
        if (this.model) return;
        if (this.isInitializing) return this.initPromise;

        this.isInitializing = true;
        this.initPromise = (async () => {
            try {
                console.log('Loading SAM model...');
                // Use a smaller quantized model for better performance in browser
                const model_id = 'Xenova/slimsam-77-uniform';

                // Try to use WebGPU if available, otherwise fall back to WASM (CPU)
                // Note: WebGPU requires COOP/COEP headers to be set on the server.
                this.model = await SamModel.from_pretrained(model_id, {
                    quantized: true,
                    // device: 'webgpu', // Uncomment to force WebGPU if supported and headers are set
                });

                this.processor = await AutoProcessor.from_pretrained(model_id);
                console.log('SAM model loaded successfully');
            } catch (error) {
                console.error('Failed to load SAM model:', error);
                throw error;
            } finally {
                this.isInitializing = false;
            }
        })();

        return this.initPromise;
    }

    /**
     * Check if embeddings are cached for the given image.
     * @param {string|File|Blob|HTMLImageElement} imageInput - The image to check.
     * @returns {boolean} - True if embeddings are cached.
     */
    isCached(imageInput) {
        const imageSrc = imageInput instanceof HTMLImageElement ? imageInput.src : imageInput;
        const isSameImageObject = this.lastImageInput === imageInput;
        const isSameImageSrc = this.lastImageSrc === imageSrc;
        return (isSameImageObject || isSameImageSrc) && !!this.imageEmbeddings;
    }

    /**
     * Segment an image based on a point prompt.
     * @param {string|File|Blob|HTMLImageElement} imageInput - The image to segment.
     * @param {Array<number>} point - [x, y] coordinates of the click.
     * @param {number} threshold - Sensitivity threshold (0-100), default 50.
     * @returns {Promise<HTMLCanvasElement>} - The generated mask as a canvas.
     */
    async segment(imageInput, point, threshold = 50) {
        if (!this.model || !this.processor) {
            await this.initialize();
        }

        const startTime = performance.now();
        try {
            const imageSrc = imageInput instanceof HTMLImageElement ? imageInput.src : imageInput;
            const isSameImageObject = this.lastImageInput === imageInput;
            const isSameImageSrc = this.lastImageSrc === imageSrc;

            console.log(`[MagicWand] Segmenting at point: ${point[0]}, ${point[1]}, Threshold: ${threshold}`);
            console.log(`[MagicWand] Image Source: ${imageSrc.substring(0, 50)}...`);
            console.log(`[MagicWand] Cache Check: Object=${isSameImageObject}, Src=${isSameImageSrc}, Embeddings=${!!this.imageEmbeddings}`);

            // 1. Compute or retrieve image embeddings
            if ((!isSameImageObject && !isSameImageSrc) || !this.imageEmbeddings) {
                console.log('[MagicWand] Cache miss. Computing embeddings...');
                const t0 = performance.now();

                this.rawImage = await RawImage.fromURL(imageSrc);
                console.log(`[MagicWand] RawImage loaded (${this.rawImage.width}x${this.rawImage.height}) in ${performance.now() - t0}ms`);

                const t1 = performance.now();
                this.imageInputs = await this.processor(this.rawImage);
                console.log(`[MagicWand] Preprocessing done in ${performance.now() - t1}ms`);

                const t2 = performance.now();
                const embeddings = await this.model.get_image_embeddings(this.imageInputs);
                this.imageEmbeddings = embeddings.image_embeddings;
                this.imagePositionalEmbeddings = embeddings.image_positional_embeddings;
                console.log(`[MagicWand] Embeddings computed in ${performance.now() - t2}ms`);

                this.lastImageSrc = imageSrc;
                this.lastImageInput = imageInput;
            } else {
                console.log('[MagicWand] Using cached embeddings.');
            }

            // 2. Prepare prompt inputs
            const roundedPoint = [Math.round(point[0]), Math.round(point[1])];
            const input_points = [[[roundedPoint]]];
            const input_labels = [[[1]]];

            console.log(`[MagicWand] Processing prompt for point: ${roundedPoint}`);
            const t3 = performance.now();
            // Reuse cached rawImage
            const promptInputs = await this.processor(this.rawImage, input_points, input_labels);
            console.log(`[MagicWand] Prompt processed in ${performance.now() - t3}ms`);

            // CRITICAL: Remove pixel_values from promptInputs to force model to use image_embeddings
            delete promptInputs.pixel_values;

            console.log('[MagicWand] Prompt Inputs:', {
                input_points: promptInputs.input_points ? promptInputs.input_points.data : 'missing',
                original_sizes: promptInputs.original_sizes ? promptInputs.original_sizes.data : 'missing',
                reshaped_input_sizes: promptInputs.reshaped_input_sizes ? promptInputs.reshaped_input_sizes.data : 'missing'
            });

            // 3. Run inference with cached embeddings
            const t4 = performance.now();
            const outputs = await this.model({
                ...promptInputs,
                image_embeddings: this.imageEmbeddings,
                image_positional_embeddings: this.imagePositionalEmbeddings,
            });
            console.log(`[MagicWand] Inference done in ${performance.now() - t4}ms`);

            console.log('[MagicWand] Output Scores:', outputs.iou_scores.data);

            // 4. Post-process to get high-quality mask
            const t5 = performance.now();
            // Pass the original rounded point for connected component filtering
            const result = await this.processOutputToCanvas(outputs, this.imageInputs.original_sizes[0], threshold, roundedPoint);
            console.log(`[MagicWand] Post-processing done in ${performance.now() - t5}ms`);
            console.log(`[MagicWand] Total time: ${performance.now() - startTime}ms`);

            return result;

        } catch (error) {
            console.error('Segmentation failed:', error);
            throw error;
        }
    }

    /**
     * Process the output tensor to a binary mask canvas
     * @param {object} outputs - The outputs from the model.
     * @param {Array<number>} originalSize - [height, width] of the original image.
     * @param {number} threshold - Sensitivity threshold (0-100).
     * @param {Array<number>} clickPoint - [x, y] coordinates of the click point.
     * @returns {Promise<HTMLCanvasElement>} - A canvas element containing the binary mask.
     */
    async processOutputToCanvas(outputs, originalSize, threshold, clickPoint) {
        // outputs.pred_masks shape: [1, 3, 256, 256] (3 masks)
        // outputs.iou_scores shape: [1, 3] (scores for each mask)

        console.log('[MagicWand] Output shapes:', {
            pred_masks: outputs.pred_masks.dims,
            iou_scores: outputs.iou_scores.dims
        });

        const scores = outputs.iou_scores.data;
        // Find index of max score
        let bestIndex = 0;
        let maxScore = -Infinity;
        for (let i = 0; i < scores.length; i++) {
            if (scores[i] > maxScore) {
                maxScore = scores[i];
                bestIndex = i;
            }
        }

        console.log(`[MagicWand] Best index: ${bestIndex}, Score: ${maxScore}`);

        // outputs.pred_masks shape is [batch, point_batch, num_masks, height, width]
        // e.g. [1, 1, 3, 256, 256]
        // We want the mask corresponding to bestIndex (0, 1, or 2)
        const maskTensor = outputs.pred_masks[0][0][bestIndex]; // [256, 256]

        const maskWidth = maskTensor.dims[1];
        const maskHeight = maskTensor.dims[0];

        // Create a canvas for the low-res mask
        const canvas = document.createElement('canvas');
        canvas.width = maskWidth;
        canvas.height = maskHeight;
        const ctx = canvas.getContext('2d');
        const imageData = ctx.createImageData(maskWidth, maskHeight);

        const data = maskTensor.data;
        for (let i = 0; i < data.length; i++) {
            // Sigmoid function to convert logits to probability (0-1)
            // 1 / (1 + exp(-x))
            const prob = 1 / (1 + Math.exp(-data[i]));

            // Map probability to 0-255 grayscale value
            const val = Math.round(prob * 255);

            // Set pixel data
            // Use the value for Alpha to create a soft mask
            imageData.data[i * 4] = 0;       // R (Black)
            imageData.data[i * 4 + 1] = 0;   // G (Black)
            imageData.data[i * 4 + 2] = 0;   // B (Black)
            imageData.data[i * 4 + 3] = val; // A (0-255)
        }
        ctx.putImageData(imageData, 0, 0);

        // Scale up to original size
        const [origHeight, origWidth] = originalSize;
        const finalCanvas = document.createElement('canvas');
        finalCanvas.width = origWidth;
        finalCanvas.height = origHeight;
        const finalCtx = finalCanvas.getContext('2d');

        // Calculate scale factor to determine blur radius
        // The low-res mask is 256x256. If we upscale to 1024x1024, each mask pixel is 4x4.
        // We want to blur enough to merge these 4x4 blocks into a smooth curve, but not so much that we lose detail.
        // A radius of scale/2 is a good starting point.
        const scaleX = origWidth / maskWidth;
        const scaleY = origHeight / maskHeight;
        const scale = Math.max(scaleX, scaleY);
        const blurRadius = Math.max(2, scale / 2); // Ensure at least 2px blur

        // Use high quality smoothing for the upscale
        finalCtx.imageSmoothingEnabled = true;
        finalCtx.imageSmoothingQuality = 'high';
        finalCtx.filter = `blur(${blurRadius}px)`;

        // Draw the soft mask scaled up with blur
        finalCtx.drawImage(canvas, 0, 0, origWidth, origHeight);
        finalCtx.filter = 'none'; // Reset filter

        // Apply thresholding to sharpen the edges at high resolution
        // This converts the interpolated soft edges back to sharp (but anti-aliased) edges
        const finalImageData = finalCtx.getImageData(0, 0, origWidth, origHeight);
        const finalData = finalImageData.data;

        // Map 0-100 threshold to alpha range
        // Default was 80-175.
        // If threshold is 100 (high sensitivity), we want to include MORE (lower cutoff).
        // If threshold is 0 (low sensitivity), we want to include LESS (higher cutoff).

        // Let's define a "center" point for the threshold.
        // 50 -> Center 127
        // 100 -> Center 50 (More inclusive)
        // 0 -> Center 200 (Less inclusive)

        // Invert logic: Higher threshold = More inclusive = Lower alpha cutoff
        const center = 200 - (threshold * 1.5); // 0->200, 50->125, 100->50

        // Width of the transition window (smoothness)
        // Increased from 10 to 25 to provide slightly softer edges as requested
        const width = 25;

        const lowerBound = Math.max(0, center - width / 2);
        const upperBound = Math.min(255, center + width / 2);

        console.log(`[MagicWand] Threshold: ${threshold}, Range: ${lowerBound.toFixed(0)}-${upperBound.toFixed(0)}`);

        for (let i = 0; i < finalData.length; i += 4) {
            const alpha = finalData[i + 3];

            let newAlpha = alpha;
            if (alpha < lowerBound) {
                newAlpha = 0;
            } else if (alpha > upperBound) {
                newAlpha = 255;
            } else {
                // Linear interpolation for anti-aliasing at the very edge
                newAlpha = ((alpha - lowerBound) / (upperBound - lowerBound)) * 255;
            }

            finalData[i + 3] = newAlpha;
        }

        // --- Connected Components Filtering ---
        if (clickPoint) {
            const [cx, cy] = clickPoint;
            // Ensure click point is within bounds
            if (cx >= 0 && cx < origWidth && cy >= 0 && cy < origHeight) {
                const startIdx = (cy * origWidth + cx) * 4;

                // Only proceed if the start pixel is actually part of the mask (alpha > 0.4)
                // 0.4 * 255 = 102
                const bfsThreshold = 102;

                if (finalData[startIdx + 3] > bfsThreshold) {
                    console.log('[MagicWand] Filtering mask to keep connected component...');

                    const visited = new Uint8Array(origWidth * origHeight); // 0 = unvisited, 1 = visited
                    const queue = [cx, cy];
                    visited[cy * origWidth + cx] = 1;

                    // Helper to check bounds and mask presence
                    // We treat any pixel with alpha > 0.4 as part of the mask
                    const isValid = (x, y) => {
                        if (x < 0 || x >= origWidth || y < 0 || y >= origHeight) return false;
                        const idx = (y * origWidth + x);
                        if (visited[idx]) return false;
                        return finalData[idx * 4 + 3] > bfsThreshold;
                    };

                    let pixelCount = 0;

                    while (queue.length > 0) {
                        const y = queue.pop();
                        const x = queue.pop();
                        pixelCount++;

                        // Check 4 neighbors
                        // Right
                        if (isValid(x + 1, y)) {
                            visited[y * origWidth + (x + 1)] = 1;
                            queue.push(x + 1, y);
                        }
                        // Left
                        if (isValid(x - 1, y)) {
                            visited[y * origWidth + (x - 1)] = 1;
                            queue.push(x - 1, y);
                        }
                        // Down
                        if (isValid(x, y + 1)) {
                            visited[(y + 1) * origWidth + x] = 1;
                            queue.push(x, y + 1);
                        }
                        // Up
                        if (isValid(x, y - 1)) {
                            visited[(y - 1) * origWidth + x] = 1;
                            queue.push(x, y - 1);
                        }
                    }

                    console.log(`[MagicWand] Connected component size: ${pixelCount} pixels`);

                    // Zero out all pixels that were not visited
                    for (let i = 0; i < visited.length; i++) {
                        if (visited[i] === 0) {
                            finalData[i * 4 + 3] = 0;
                        }
                    }
                } else {
                    console.warn('[MagicWand] Click point is not in the generated mask (or below threshold). Returning empty mask.');
                    // Zero out everything
                    for (let i = 0; i < finalData.length; i += 4) {
                        finalData[i + 3] = 0;
                    }
                }
            }
        }

        finalCtx.putImageData(finalImageData, 0, 0);

        return finalCanvas;
    }
}

export const segmentationService = new SegmentationService();
