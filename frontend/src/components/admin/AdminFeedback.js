/**
 * Admin Feedback Page
 * Page for admins to view. filter, and respond to user support messages.
 */
import api from '../../services/api.js'

export function AdminFeedback() {
  const container = document.createElement('div')
  container.className = 'h-full overflow-auto bg-slate-50 p-6'

  container.innerHTML = `
    <div class="max-w-6xl mx-auto">
      <!-- Header -->
      <div class="mb-6">
        <h1 class="text-2xl font-bold text-slate-800">Support Messages</h1>
        <p class="text-slate-500 mt-1">View and respond to user feedback</p>
      </div>
      
      <!-- Filters -->
      <div class="flex gap-2 mb-6">
        <button data-filter="all" class="filter-btn active px-4 py-2 rounded-lg font-medium transition-colors">
          All
        </button>
        <button data-filter="unanswered" class="filter-btn px-4 py-2 rounded-lg font-medium transition-colors">
          Unanswered
        </button>
        <button data-filter="answered" class="filter-btn px-4 py-2 rounded-lg font-medium transition-colors">
          Answered
        </button>
      </div>
      
      <!-- Messages List -->
      <div id="messages-container" class="space-y-4">
        <div class="text-center py-12 text-slate-400">
          <svg class="w-8 h-8 animate-spin mx-auto mb-2" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          Loading messages...
        </div>
      </div>
    </div>
  `

  let currentFilter = 'all'
  let messages = []

  // Fetch messages
  async function loadMessages(filter = 'all') {
    const messagesContainer = container.querySelector('#messages-container')

    try {
      const params = filter !== 'all' ? `?status=${filter}` : ''
      const response = await api.get(`/admin/support/${params}`)
      messages = response.data.results || response.data

      renderMessages(messages)
    } catch (error) {
      console.error('Failed to load messages:', error)
      messagesContainer.innerHTML = `
        <div class="text-center py-12 text-red-500">
          <p>Failed to load messages. Make sure you have admin permissions.</p>
        </div>
      `
    }
  }

  // Render messages
  function renderMessages(msgs) {
    const messagesContainer = container.querySelector('#messages-container')

    if (msgs.length === 0) {
      messagesContainer.innerHTML = `
        <div class="text-center py-12 text-slate-400">
          <svg class="w-12 h-12 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
          </svg>
          <p>No messages found</p>
        </div>
      `
      return
    }

    messagesContainer.innerHTML = msgs.map(msg => `
      <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden" data-message-id="${msg.id}">
        <!-- Message Header -->
        <div class="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="px-2.5 py-1 text-xs font-medium rounded-full ${getCategoryClass(msg.category)}">
              ${getCategoryIcon(msg.category)} ${msg.category_display}
            </span>
            <span class="px-2.5 py-1 text-xs font-medium rounded-full ${getStatusClass(msg.status)}">
              ${msg.status_display}
            </span>
          </div>
          <div class="flex items-center gap-3">
            <span class="text-sm text-slate-400">${formatDate(msg.created_at)}</span>
            <button class="delete-btn p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" data-id="${msg.id}" title="Delete message">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </div>
        
        <!-- Message Content -->
        <div class="px-6 py-4">
          <h3 class="font-semibold text-slate-800 mb-1">${escapeHtml(msg.subject)}</h3>
          <p class="text-sm text-slate-500 mb-3">${escapeHtml(msg.email)}</p>
          <p class="text-slate-700 whitespace-pre-wrap">${escapeHtml(msg.message)}</p>
          
          ${msg.admin_response ? `
            <div class="mt-4 p-4 bg-green-50 rounded-lg border border-green-200">
              <p class="text-sm font-medium text-green-700 mb-1">Your Response:</p>
              <p class="text-green-800 whitespace-pre-wrap">${escapeHtml(msg.admin_response)}</p>
              <p class="text-xs text-green-600 mt-2">Sent on ${formatDate(msg.responded_at)}</p>
            </div>
          ` : `
            <div class="mt-4">
              <button class="respond-btn px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors font-medium text-sm" data-id="${msg.id}">
                Reply
              </button>
            </div>
          `}
        </div>
        
        <!-- Response Form (hidden by default) -->
        <div id="response-form-${msg.id}" class="hidden px-6 py-4 bg-slate-50 border-t border-slate-200">
          <textarea 
            id="response-text-${msg.id}" 
            rows="4" 
            placeholder="Type your response..."
            class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 resize-none"
          ></textarea>
          <div class="flex gap-2 mt-3">
            <button class="send-response-btn px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors font-medium text-sm" data-id="${msg.id}">
              Send Response
            </button>
            <button class="cancel-response-btn px-4 py-2 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 transition-colors font-medium text-sm" data-id="${msg.id}">
              Cancel
            </button>
          </div>
        </div>
      </div>
    `).join('')

    // Attach event listeners
    attachEventListeners()
  }

  function attachEventListeners() {
    // Respond buttons
    container.querySelectorAll('.respond-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id
        const form = container.querySelector(`#response-form-${id}`)
        if (form) {
          form.classList.toggle('hidden')
        }
      })
    })

    // Cancel buttons
    container.querySelectorAll('.cancel-response-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id
        const form = container.querySelector(`#response-form-${id}`)
        if (form) {
          form.classList.add('hidden')
        }
      })
    })

    // Send response buttons
    container.querySelectorAll('.send-response-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id
        const textarea = container.querySelector(`#response-text-${id}`)
        const responseText = textarea?.value?.trim()

        if (!responseText) {
          alert('Please enter a response')
          return
        }

        btn.disabled = true
        btn.textContent = 'Sending...'

        try {
          await api.post(`/admin/support/${id}/respond/`, { response: responseText })

          // Reload messages
          await loadMessages(currentFilter)

        } catch (error) {
          console.error('Failed to send response:', error)
          alert('Failed to send response. Please try again.')
          btn.disabled = false
          btn.textContent = 'Send Response'
        }
      })
    })

    // Delete buttons
    container.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id

        if (!confirm('Are you sure you want to delete this message?')) {
          return
        }

        btn.disabled = true

        try {
          await api.delete(`/admin/support/${id}/`)

          // Reload messages
          await loadMessages(currentFilter)

        } catch (error) {
          console.error('Failed to delete message:', error)
          alert('Failed to delete message. Please try again.')
          btn.disabled = false
        }
      })
    })
  }

  // Helper functions
  function getCategoryClass(category) {
    const classes = {
      bug: 'bg-red-100 text-red-700',
      feature: 'bg-blue-100 text-blue-700',
      other: 'bg-slate-100 text-slate-700'
    }
    return classes[category] || classes.other
  }

  function getCategoryIcon(category) {
    const icons = { bug: '🐛', feature: '✨', other: '💬' }
    return icons[category] || icons.other
  }

  function getStatusClass(status) {
    return status === 'answered'
      ? 'bg-green-100 text-green-700'
      : 'bg-amber-100 text-amber-700'
  }

  function formatDate(dateStr) {
    if (!dateStr) return ''
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  function escapeHtml(text) {
    if (!text) return ''
    const div = document.createElement('div')
    div.textContent = text
    return div.innerHTML
  }

  // Filter buttons
  setTimeout(() => {
    container.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        // Update active state
        container.querySelectorAll('.filter-btn').forEach(b => {
          b.classList.remove('bg-primary-500', 'text-white')
          b.classList.add('bg-slate-200', 'text-slate-700')
        })
        btn.classList.remove('bg-slate-200', 'text-slate-700')
        btn.classList.add('bg-primary-500', 'text-white')

        // Load with filter
        currentFilter = btn.dataset.filter
        loadMessages(currentFilter)
      })

      // Initialize button styles
      if (btn.dataset.filter === 'all') {
        btn.classList.add('bg-primary-500', 'text-white')
      } else {
        btn.classList.add('bg-slate-200', 'text-slate-700')
      }
    })

    // Initial load
    loadMessages()
  }, 0)

  return container
}
