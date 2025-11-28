/**
 * BatchProcessor - Manages queue-based mockup generation
 */
export class BatchProcessor {
    constructor() {
        this.queue = []
        this.currentIndex = 0
        this.isProcessing = false
        this.onProgress = null
        this.onComplete = null
        this.onError = null
        this.onItemComplete = null
    }

    addToQueue(items) {
        this.queue = items
        this.currentIndex = 0
    }

    async start(processFn) {
        if (this.isProcessing) return
        this.isProcessing = true

        for (let i = 0; i < this.queue.length; i++) {
            if (!this.isProcessing) break;
            this.currentIndex = i

            if (this.onProgress) {
                this.onProgress({
                    current: i + 1,
                    total: this.queue.length,
                    percent: Math.round(((i + 1) / this.queue.length) * 100)
                })
            }

            try {
                const result = await processFn(this.queue[i], i)
                if (this.onItemComplete) {
                    this.onItemComplete(this.queue[i], result)
                }
            } catch (error) {
                if (this.onError) {
                    this.onError(error, i)
                }
            }
        }

        this.isProcessing = false
        if (this.onComplete) {
            this.onComplete()
        }
    }

    stop() {
        this.isProcessing = false
    }

    reset() {
        this.queue = []
        this.currentIndex = 0
        this.isProcessing = false
    }
}
