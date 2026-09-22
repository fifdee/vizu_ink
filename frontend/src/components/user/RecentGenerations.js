import { getUser } from '../../services/auth.js'
import { escapeHtml } from '../commerce/shared.js'
import { generationHistory } from '../../services/GenerationHistoryService.js'
import JSZip from 'jszip'
import { showToast } from '../../utils/toast.js'
import { showConfirm } from '../../utils/confirm.js'

export const RecentGenerations = () => {
    const container = document.createElement('div')
    container.className = 'w-full px-4 sm:px-6 lg:px-8 py-8 h-full overflow-y-auto'

    // Header
    const header = document.createElement('div')
    header.className = 'flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4'
    header.innerHTML = `
    <div>
        <h1 class="text-2xl font-bold text-gray-900">Recently Generated</h1>
        <p class="text-sm text-gray-500 mt-1">
            Files are stored on this device only. Clearing browser data will remove them.
            <span class="text-xs bg-gray-100 px-2 py-0.5 rounded ml-2">Limit: 1000 items</span>
        </p>
    </div>
    <div class="flex items-center space-x-4">
        <button id="download-page-btn" class="text-primary-600 hover:text-primary-800 text-sm font-medium flex items-center">
            <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
            Download Page (50)
        </button>
        <button id="download-all-btn" class="text-primary-600 hover:text-primary-800 text-sm font-medium flex items-center">
            <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
            Download All
        </button>
        <button id="clear-history-btn" class="text-red-600 hover:text-red-800 text-sm font-medium flex items-center">
            <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            Clear History
        </button>
    </div>
  `

    const sourceFilter = document.createElement('select')
    sourceFilter.setAttribute('aria-label', 'Mockup source')
    sourceFilter.className = 'border rounded-md px-3 py-2 mb-6'
    sourceFilter.innerHTML = '<option value="all">All sources</option><option value="etsy">Etsy listings</option><option value="generator">Mockup generator</option>'
    const filters = () => ({ source: sourceFilter.value, ownerId: getUser()?.pk ?? getUser()?.id })
    sourceFilter.onchange = () => { currentPage = 1; loadHistory() }
    const urls = new Set()
    let loadVersion = 0
    const releaseUrls = () => { for (const url of urls) URL.revokeObjectURL(url); urls.clear() }
    container.dispose = () => { loadVersion++; releaseUrls() }

    // Grid
    const grid = document.createElement('div')
    grid.className = 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6'

    container.appendChild(header)
    container.appendChild(sourceFilter)
    container.appendChild(grid)

    // Pagination Controls
    const pagination = document.createElement('div')
    pagination.className = 'flex justify-between items-center mt-8 pt-4 border-t border-gray-200 hidden'
    pagination.innerHTML = `
        <span class="text-sm text-gray-700" id="page-info">
            Showing <span class="font-medium" id="page-start">1</span> to <span class="font-medium" id="page-end">10</span> of <span class="font-medium" id="total-items">20</span> results
        </span>
        <div class="flex space-x-3">
            <button id="prev-btn" class="relative inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed">
                Previous
            </button>
            <button id="next-btn" class="relative inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed">
                Next
            </button>
        </div>
    `
    container.appendChild(pagination)

    // State
    let currentPage = 1
    const pageSize = 50
    let totalItems = 0

    // Load Data
    loadHistory()

    async function loadHistory() {
        const version = ++loadVersion
        const selected = filters()
        releaseUrls()
        grid.innerHTML = '<div class="col-span-full text-center py-12"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto"></div></div>'
        pagination.classList.add('hidden')

        try {
            totalItems = await generationHistory.count(selected)
            if (version !== loadVersion) return
            currentPage = Math.min(currentPage, Math.max(1, Math.ceil(totalItems / pageSize)))
            const items = await generationHistory.getPaginated(currentPage, pageSize, selected)
            if (version !== loadVersion) return

            grid.innerHTML = ''

            if (items.length === 0) {
                grid.innerHTML = `
            <div class="col-span-full text-center py-16 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                <svg class="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <h3 class="mt-2 text-sm font-medium text-gray-900">No recent generations</h3>
                <p class="mt-1 text-sm text-gray-500">Generate some mockups to see them here.</p>
            </div>
        `
                return
            }

            items.forEach(item => {
                const card = createCard(item)
                grid.appendChild(card)
            })

            // Update Pagination
            if (totalItems > pageSize) {
                pagination.classList.remove('hidden')
                const start = (currentPage - 1) * pageSize + 1
                const end = Math.min(currentPage * pageSize, totalItems)

                pagination.querySelector('#page-start').textContent = start
                pagination.querySelector('#page-end').textContent = end
                pagination.querySelector('#total-items').textContent = totalItems

                const prevBtn = pagination.querySelector('#prev-btn')
                const nextBtn = pagination.querySelector('#next-btn')

                prevBtn.disabled = currentPage === 1
                nextBtn.disabled = end >= totalItems

                // Remove old listeners to prevent duplicates (simple way: clone node or re-assign)
                // Since we re-create pagination HTML on init but this function runs multiple times...
                // Wait, pagination HTML is created once. We need to handle listeners carefully.
                // Better to assign listeners once outside or use onclick property.
                prevBtn.onclick = () => {
                    if (currentPage > 1) {
                        currentPage--
                        loadHistory()
                    }
                }

                nextBtn.onclick = () => {
                    if (end < totalItems) {
                        currentPage++
                        loadHistory()
                    }
                }
            }

        } catch (error) {
            if (version !== loadVersion) return
            console.error('Failed to load history:', error)
            grid.innerHTML = `<div class="col-span-full text-center text-red-600">Failed to load history.</div>`
        }
    }

    function createCard(item) {
        const card = document.createElement('div')
        card.className = 'group bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm hover:shadow-md transition-all relative'

        const url = URL.createObjectURL(item.blob)
        urls.add(url)

        card.innerHTML = `
        <div class="aspect-square bg-gray-100 relative overflow-hidden">
            <img src="${url}" class="w-full h-full object-contain" />
            <div class="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-40 transition-all flex items-center justify-center space-x-2 opacity-0 group-hover:opacity-100">
                <button class="download-btn p-2 bg-white rounded-full text-gray-900 hover:bg-gray-100 shadow-lg transform hover:scale-110 transition-transform" title="Download">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                </button>
                <button class="delete-btn p-2 bg-red-500 rounded-full text-white hover:bg-red-600 shadow-lg transform hover:scale-110 transition-transform" title="Delete">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                </button>
            </div>
        </div>
        <div class="p-3">
            <p class="text-xs font-medium mb-1">${item.source === 'etsy' ? 'Etsy listing' : 'Mockup generator'}</p>
            <p class="text-xs text-gray-500 mb-1">${new Date(item.timestamp).toLocaleString()}</p>
            <div class="flex flex-wrap gap-1">
                ${(item.tags || []).slice(0, 5).map(t => `<span class="px-1.5 py-0.5 bg-gray-100 text-gray-600 text-[10px] rounded">${escapeHtml(t)}</span>`).join('')}
            </div>
        </div>
    `

        card.querySelector('.download-btn').onclick = () => {
            const link = document.createElement('a')
            link.href = url
            link.download = item.fileName || `mockup_${item.mockupId}.png`
            link.click()
        }

        card.querySelector('.delete-btn').onclick = async () => {
            if (await showConfirm('Delete this file?', 'Delete Generation', 'Delete')) {
                await generationHistory.delete(item.id) // IndexedDB key is 'id' (auto-increment) but we saved it? No, keyPath is 'id'.
                // Wait, we didn't save 'id' in the object, IndexedDB generates it.
                // But we need it to delete.
                // getAll() returns objects with their keys if keyPath is set? Yes.
                // Let's verify if 'id' is present in item.
                // If autoIncrement is true, the key generator provides the value.
                // If keyPath is set, the value is stored in the object.
                await loadHistory()
            }
        }

        return card
    }

    // Clear History
    const clearBtn = header.querySelector('#clear-history-btn')
    clearBtn.onclick = async () => {
        if (await showConfirm('Clear history for the selected source? Files attached to Etsy listings will not be deleted.', 'Clear History', 'Clear Selected')) {
            await generationHistory.clear(filters())
            loadHistory()
        }
    }

    // Bulk Download Logic
    const downloadPageBtn = header.querySelector('#download-page-btn')
    const downloadAllBtn = header.querySelector('#download-all-btn')

    downloadPageBtn.onclick = async (e) => {
        const items = await generationHistory.getPaginated(currentPage, pageSize, filters())
        if (items.length === 0) {
            showToast('No items to download.', 'info', 3000, { x: e.clientX, y: e.clientY })
            return
        }
        await downloadZip(items, `mockups_page_${currentPage}.zip`)
    }

    downloadAllBtn.onclick = async (e) => {
        if (!confirm('Download all items from the selected source? This might take a while.')) return

        // Fetch all items (we might need a getAll method or iterate)
        // Since we have getAll in service (even if legacy), let's use it or implement a proper getAll
        // Service has getAll(limit), let's assume we can pass a large limit or add a true getAll
        // Actually, getAll(limit) defaults to 50. Let's use count to get total and then getAll(total)
        const selected = filters()
        const total = await generationHistory.count(selected)
        const items = await generationHistory.getAll(total, selected)

        if (items.length === 0) {
            showToast('No items to download.', 'info', 3000, { x: e.clientX, y: e.clientY })
            return
        }
        await downloadZip(items, `all_mockups_${new Date().toISOString().slice(0, 10)}.zip`)
    }

    async function downloadZip(items, filename) {
        // Show Progress Overlay
        const overlay = document.createElement('div')
        overlay.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50'
        overlay.innerHTML = `
            <div class="bg-white p-6 rounded-lg shadow-xl text-center">
                <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600 mx-auto mb-4"></div>
                <h3 class="text-lg font-medium text-gray-900">Creating ZIP...</h3>
                <p class="text-sm text-gray-500 mt-2" id="zip-progress">Processing 0/${items.length}</p>
            </div>
        `
        document.body.appendChild(overlay)

        try {
            const zip = new JSZip()
            const progressText = overlay.querySelector('#zip-progress')

            items.forEach((item, index) => {
                const name = item.fileName || `mockup_${item.mockupId}_${index}.png`
                zip.file(`${index + 1}_${name}`, item.blob)
                if (index % 10 === 0) {
                    progressText.textContent = `Processing ${index + 1}/${items.length}`
                }
            })

            progressText.textContent = 'Compressing...'

            const content = await zip.generateAsync({ type: 'blob' })

            // Trigger Download
            const link = document.createElement('a')
            link.href = URL.createObjectURL(content)
            link.download = filename
            link.click()
            setTimeout(() => URL.revokeObjectURL(link.href), 1000)

        } catch (error) {
            console.error('ZIP Error:', error)
            showToast('Failed to create ZIP file.', 'error')
        } finally {
            document.body.removeChild(overlay)
        }
    }

    return container
}
