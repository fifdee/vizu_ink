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
        this.initPromise = null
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

    async save(mockup, blob, productSignature, metadata = {}) {
        if (metadata.source === 'etsy' && metadata.ownerId == null) throw new Error('Listing history requires an account')
        await (this.initPromise ||= this.init())
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readwrite')
            const store = transaction.objectStore(STORE_NAME)

            const item = {
                mockupId: mockup.id,
                source: metadata.source || 'generator',
                ownerId: metadata.ownerId == null ? null : String(metadata.ownerId),
                listingId: metadata.listingId || null,
                tags: mockup.tags || [],
                blob: blob,
                timestamp: Date.now(),
                productSignature: productSignature,
                fileName: metadata.fileName || `mockup_${mockup.id}_${Date.now()}.png`
            }

            const request = store.add(item)

            request.onsuccess = async () => {
                try {
                    await this.enforceLimit(1000)
                    resolve(request.result)
                } catch (e) {
                    console.error('Error enforcing limit:', e)
                    resolve(request.result) // Resolve anyway
                }
            }
            request.onerror = () => reject(request.error)
        })
    }

    matches(item, filters = {}) {
        const source = item.source || 'generator'
        if (source === 'etsy' && String(item.ownerId) !== String(filters.ownerId)) return false
        return !filters.source || filters.source === 'all' || source === filters.source
    }

    async getAll(limit = 50, filters = {}) {
        return this.getPaginated(1, limit, filters)
    }

    async getPaginated(page = 1, pageSize = 50, filters = {}) {
        await (this.initPromise ||= this.init())
        return new Promise((resolve, reject) => {
            const request = this.db.transaction([STORE_NAME], 'readonly').objectStore(STORE_NAME).index('timestamp').openCursor(null, 'prev')
            const results = []
            let matched = 0
            const skip = page <= 1 ? 0 : (page - 1) * pageSize
            request.onsuccess = event => {
                const cursor = event.target.result
                if (!cursor || results.length >= pageSize) { resolve(results); return }
                if (this.matches(cursor.value, filters) && matched++ >= skip) results.push(cursor.value)
                cursor.continue()
            }
            request.onerror = () => reject(request.error)
        })
    }

    async count(filters = null) {
        await (this.initPromise ||= this.init())
        if (filters) return (await this.getAll(Infinity, filters)).length
        return new Promise((resolve, reject) => {
            const request = this.db.transaction([STORE_NAME], 'readonly').objectStore(STORE_NAME).count()
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
        })
    }

    async enforceLimit(limit) {
        const count = await this.count()
        if (count <= limit) return

        const deleteCount = count - limit
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readwrite')
            const store = transaction.objectStore(STORE_NAME)
            const index = store.index('timestamp')
            const request = index.openCursor(null, 'next') // Oldest first

            let deleted = 0

            request.onsuccess = (event) => {
                const cursor = event.target.result
                if (cursor && deleted < deleteCount) {
                    cursor.delete()
                    deleted++
                    cursor.continue()
                } else {
                    resolve()
                }
            }

            request.onerror = () => reject(request.error)
        })
    }

    async delete(id) {
        await (this.initPromise ||= this.init())
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readwrite')
            const store = transaction.objectStore(STORE_NAME)
            const request = store.delete(id)

            request.onsuccess = () => resolve()
            request.onerror = () => reject(request.error)
        })
    }

    async clear(filters) {
        if (filters) {
            for (const item of await this.getAll(Infinity, filters)) await this.delete(item.id)
            return
        }
        await (this.initPromise ||= this.init())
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
