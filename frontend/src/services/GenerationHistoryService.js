/**
 * Service to manage recently generated mockups using IndexedDB.
 * Stores large image blobs client-side.
 */

const DB_NAME = 'MockupGeneratorDB'
const DB_VERSION = 1
const STORE_NAME = 'generated_mockups'

class GenerationHistoryService {
    constructor() {
        this.db = null
        this.initPromise = this.init()
    }

    init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION)

            request.onerror = (event) => {
                console.error('IndexedDB error:', event.target.error)
                reject(event.target.error)
            }

            request.onsuccess = (event) => {
                this.db = event.target.result
                resolve(this.db)
            }

            request.onupgradeneeded = (event) => {
                const db = event.target.result
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true })
                    store.createIndex('timestamp', 'timestamp', { unique: false })
                }
            }
        })
    }

    async save(mockup, blob, productSignature) {
        await this.initPromise
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readwrite')
            const store = transaction.objectStore(STORE_NAME)

            const item = {
                mockupId: mockup.id,
                tags: mockup.tags || [],
                blob: blob,
                timestamp: Date.now(),
                productSignature: productSignature,
                fileName: `mockup_${mockup.id}_${Date.now()}.webp`
            }

            const request = store.add(item)

            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
        })
    }

    async getAll(limit = 50) {
        await this.initPromise
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readonly')
            const store = transaction.objectStore(STORE_NAME)
            const index = store.index('timestamp')
            const request = index.openCursor(null, 'prev') // Newest first
            const results = []

            request.onsuccess = (event) => {
                const cursor = event.target.result
                if (cursor && results.length < limit) {
                    results.push(cursor.value)
                    cursor.continue()
                } else {
                    resolve(results)
                }
            }

            request.onerror = () => reject(request.error)
        })
    }

    async delete(id) {
        await this.initPromise
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readwrite')
            const store = transaction.objectStore(STORE_NAME)
            const request = store.delete(id)

            request.onsuccess = () => resolve()
            request.onerror = () => reject(request.error)
        })
    }

    async clear() {
        await this.initPromise
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readwrite')
            const store = transaction.objectStore(STORE_NAME)
            const request = store.clear()

            request.onsuccess = () => resolve()
            request.onerror = () => reject(request.error)
        })
    }
}

export const generationHistory = new GenerationHistoryService()
