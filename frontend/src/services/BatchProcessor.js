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

    async start(processFn, concurrency = 1) {
        if (this.isProcessing) return
        this.isProcessing = true

        const activePromises = []
        let completedCount = 0

        const runNext = async () => {
            if (!this.isProcessing || this.currentIndex >= this.queue.length) return

            const index = this.currentIndex++
            const item = this.queue[index]

            try {
                const result = await processFn(item, index)
                if (this.onItemComplete) {
                    this.onItemComplete(item, result)
                }
            } catch (error) {
                if (this.onError) {
                    this.onError(error, index)
                }
            } finally {
                completedCount++
                if (this.onProgress) {
                    this.onProgress({
                        current: completedCount,
                        total: this.queue.length,
                        percent: Math.round((completedCount / this.queue.length) * 100)
                    })
                }
                // Trigger next
                await runNext()
            }
        }

        // Start initial batch
        const initialBatchSize = Math.min(concurrency, this.queue.length)
        for (let i = 0; i < initialBatchSize; i++) {
            activePromises.push(runNext())
        }

        await Promise.all(activePromises)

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
