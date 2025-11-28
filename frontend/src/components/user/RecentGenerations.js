import { generationHistory } from '../../services/GenerationHistoryService.js'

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
        </p>
    </div>
    <button id="clear-history-btn" class="text-red-600 hover:text-red-800 text-sm font-medium flex items-center">
        <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
        Clear History
    </button>
  `

    // Grid
    const grid = document.createElement('div')
    grid.className = 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6'

    container.appendChild(header)
    container.appendChild(grid)

    // Load Data
    loadHistory()

    async function loadHistory() {
        grid.innerHTML = '<div class="col-span-full text-center py-12"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto"></div></div>'

        try {
            const items = await generationHistory.getAll()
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

        } catch (error) {
            console.error('Failed to load history:', error)
            grid.innerHTML = `<div class="col-span-full text-center text-red-600">Failed to load history.</div>`
        }
    }

    function createCard(item) {
        const card = document.createElement('div')
        card.className = 'group bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm hover:shadow-md transition-all relative'

        const url = URL.createObjectURL(item.blob)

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
            <p class="text-xs text-gray-500 mb-1">${new Date(item.timestamp).toLocaleString()}</p>
            <div class="flex flex-wrap gap-1">
                ${(item.tags || []).slice(0, 2).map(t => `<span class="px-1.5 py-0.5 bg-gray-100 text-gray-600 text-[10px] rounded">${t}</span>`).join('')}
            </div>
        </div>
    `

        card.querySelector('.download-btn').onclick = () => {
            const link = document.createElement('a')
            link.href = url
            link.download = item.fileName || `mockup_${item.mockupId}.webp`
            link.click()
        }

        card.querySelector('.delete-btn').onclick = async () => {
            if (confirm('Delete this file?')) {
                await generationHistory.delete(item.id) // IndexedDB key is 'id' (auto-increment) but we saved it? No, keyPath is 'id'.
                // Wait, we didn't save 'id' in the object, IndexedDB generates it.
                // But we need it to delete.
                // getAll() returns objects with their keys if keyPath is set? Yes.
                // Let's verify if 'id' is present in item.
                // If autoIncrement is true, the key generator provides the value.
                // If keyPath is set, the value is stored in the object.
                card.remove()
            }
        }

        return card
    }

    // Clear History
    const clearBtn = header.querySelector('#clear-history-btn')
    clearBtn.onclick = async () => {
        if (confirm('Are you sure you want to clear all history? This cannot be undone.')) {
            await generationHistory.clear()
            loadHistory()
        }
    }

    return container
}
