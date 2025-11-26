import { pipeline, env } from '@xenova/transformers';
import { CANDIDATE_LABELS } from './aiTags.js';

// Skip local model checks since we're running in browser
env.allowLocalModels = false;
env.useBrowserCache = true;

class AIService {
    constructor() {
        this.classifier = null;
        this.modelName = 'Xenova/clip-vit-base-patch32';
        this.isLoading = false;
    }

    /**
     * Initialize the classifier model.
     * @param {Function} progressCallback - Callback for download progress (data) => void
     */
    async init(progressCallback) {
        if (this.classifier) return;

        this.isLoading = true;
        try {
            this.classifier = await pipeline('zero-shot-image-classification', this.modelName, {
                progress_callback: progressCallback
            });
        } catch (error) {
            console.error('Failed to load AI model:', error);
            throw error;
        } finally {
            this.isLoading = false;
        }
    }

    /**
     * Generate tags for an image.
     * @param {string} imageUrl - URL of the image to analyze
     * @param {Function} progressCallback - Callback for download progress
     * @returns {Promise<string[]>} - List of suggested tags
     */
    async generateTags(imageUrl, progressCallback) {
        if (!this.classifier) {
            await this.init(progressCallback);
        }

        try {
            const results = await this.classifier(imageUrl, CANDIDATE_LABELS);
            // Results format: [{ label: 't-shirt', score: 0.9 }, ...]

            // Filter by score threshold (e.g., > 0.02) or take top K
            // With many labels, scores are distributed, so we need a lower threshold.
            return results
                .filter(result => result.score > 0.02)
                .slice(0, 10) // Take top 10
                .map(result => result.label);
        } catch (error) {
            console.error('Error generating tags:', error);
            throw error;
        }
    }
}

export const aiService = new AIService();
