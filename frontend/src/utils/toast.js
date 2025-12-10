export function showToast(message, type = 'info', duration = 3000, options = {}) {
    // If exact coordinates are provided, create a standalone toast at that position
    if (options.x !== undefined && options.y !== undefined) {
        const toast = createToastElement(message, type)
        toast.style.position = 'fixed'
        toast.style.left = `${options.x}px`
        toast.style.top = `${options.y - 20}px`
        toast.style.zIndex = '100'
        toast.style.transform = 'translate(-50%, -100%)' // Center horizontally, place above cursor

        document.body.appendChild(toast)

        // Remove after duration
        setTimeout(() => {
            toast.classList.add('opacity-0')
            setTimeout(() => {
                if (toast.parentNode) toast.parentNode.removeChild(toast)
            }, 300)
        }, duration)
        return
    }

    // Default behavior: Central container
    let container = document.getElementById('toast-container')
    if (!container) {
        container = document.createElement('div')
        container.id = 'toast-container'
        container.className = 'fixed top-4 left-1/2 transform -translate-x-1/2 z-50 flex flex-col space-y-2 pointer-events-none'
        document.body.appendChild(container)
    }

    const toast = createToastElement(message, type)
    container.appendChild(toast)

    // Remove after duration
    setTimeout(() => {
        toast.classList.add('opacity-0')
        setTimeout(() => {
            if (toast.parentNode) toast.parentNode.removeChild(toast)
            if (container.children.length === 0 && container.parentNode) {
                container.parentNode.removeChild(container)
            }
        }, 300)
    }, duration)
}

function createToastElement(message, type) {
    const toast = document.createElement('div')
    const baseClasses = 'px-4 py-2 rounded-md shadow-lg text-white text-sm font-medium flex items-center space-x-2 animate-fade-in-down pointer-events-auto transition-opacity duration-300'

    let bgClass = 'bg-blue-600'
    let icon = ''

    if (type === 'warning') {
        bgClass = 'bg-yellow-500'
        icon = `<svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>`
    } else if (type === 'error') {
        bgClass = 'bg-red-500'
        icon = `<svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
    } else if (type === 'success') {
        bgClass = 'bg-green-500'
        icon = `<svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>`
    } else {
        icon = `<svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
    }

    toast.className = `${baseClasses} ${bgClass}`
    toast.innerHTML = `${icon}<span>${message}</span>`

    return toast
}
