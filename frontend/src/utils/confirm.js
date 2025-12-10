export const showConfirm = (message, title = 'Confirm Action', confirmText = 'Confirm', cancelText = 'Cancel') => {
    return new Promise((resolve) => {
        // Create Modal Backdrop
        const backdrop = document.createElement('div')
        backdrop.className = 'fixed inset-0 bg-black bg-opacity-50 z-[9999] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in'

        // Create Modal Content
        const modal = document.createElement('div')
        modal.className = 'bg-white rounded-xl shadow-2xl max-w-sm w-full transform scale-95 opacity-0 transition-all duration-200 p-6'

        // Animate in
        requestAnimationFrame(() => {
            modal.classList.remove('scale-95', 'opacity-0')
            modal.classList.add('scale-100', 'opacity-100')
        })

        modal.innerHTML = `
      <div class="mb-4">
        <h3 class="text-lg font-bold text-gray-900">${title}</h3>
        <p class="mt-2 text-gray-600 text-sm">${message}</p>
      </div>
      <div class="flex justify-end space-x-3">
        <button id="confirm-cancel-btn" class="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition-colors">
          ${cancelText}
        </button>
        <button id="confirm-ok-btn" class="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium transition-colors shadow-sm">
          ${confirmText}
        </button>
      </div>
    `

        backdrop.appendChild(modal)
        document.body.appendChild(backdrop)

        const cleanup = () => {
            modal.classList.add('scale-95', 'opacity-0')
            setTimeout(() => {
                if (backdrop.parentNode) document.body.removeChild(backdrop)
            }, 200)
        }

        const handleConfirm = () => {
            cleanup()
            resolve(true)
        }

        const handleCancel = () => {
            cleanup()
            resolve(false)
        }

        const cancelBtn = modal.querySelector('#confirm-cancel-btn')
        const okBtn = modal.querySelector('#confirm-ok-btn')

        cancelBtn.onclick = handleCancel
        okBtn.onclick = handleConfirm

        // Close on backdrop click ? Maybe risky for destructive actions if accidentally clicked. 
        // Let's allow ESC key though.
        const handleKeydown = (e) => {
            if (e.key === 'Escape') {
                document.removeEventListener('keydown', handleKeydown)
                handleCancel()
            } else if (e.key === 'Enter') {
                document.removeEventListener('keydown', handleKeydown)
                handleConfirm()
            }
        }
        document.addEventListener('keydown', handleKeydown)

        // Ensure we clean up listener if clicked
        cancelBtn.addEventListener('click', () => document.removeEventListener('keydown', handleKeydown))
        okBtn.addEventListener('click', () => document.removeEventListener('keydown', handleKeydown))
    })
}
