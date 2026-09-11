/**
 * PricingPage - Subscription plans and pricing
 */
import api from '../../services/api.js'
import { isAuthenticated } from '../../services/auth.js'

export const PricingPage = () => {
  const container = document.createElement('div')
  container.className = 'h-full overflow-y-auto bg-gradient-to-br from-slate-50 to-indigo-50 py-16 px-4'

  container.innerHTML = `
    <div class="max-w-5xl mx-auto">
      <!-- Header -->
      <div class="text-center mb-16">
        <h1 class="text-4xl md:text-5xl font-bold text-slate-900 mb-4">
          Simple, Transparent Pricing
        </h1>
        <p class="text-xl text-slate-600 max-w-2xl mx-auto">
          Create Etsy digital listings with files and mockups on every plan. Start with 10 free AI generations per month for titles, descriptions, tags and listing details. Choose Community or PRO to continue beyond the Free allowance.
        </p>
      </div>

      <!-- Plans Grid -->
      <div class="grid md:grid-cols-3 gap-8 mb-16" id="plans-grid">
        <!-- Free Plan -->
        <div class="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm hover:shadow-lg transition-shadow" id="free-plan-card">
          <div class="mb-6">
            <h3 class="text-xl font-bold text-slate-900 mb-2">Free</h3>
            <div class="flex items-baseline">
              <span class="text-4xl font-bold text-slate-900">$0</span>
              <span class="text-slate-500 ml-2">/forever</span>
            </div>
          </div>
          
          <ul class="space-y-3 mb-8 text-slate-600">
            <li class="font-medium">Etsy digital download listings</li><li>Upload files, create mockups and send Etsy drafts</li><li class="font-medium">10 AI listing generations/month</li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-500 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              <span class="font-medium">Unlimited mockup generations</span>
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-500 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              1K & 2K Resolution
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-500 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              2 Custom Templates/day
            </li>
            <li class="flex items-center text-slate-500">
              <svg class="w-5 h-5 text-amber-500 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              <span>Watermark on exports</span>
            </li>
            <li class="flex items-center text-slate-400">
              <svg class="w-5 h-5 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
              <span>4K Resolution</span>
            </li>
          </ul>
          
          <button id="free-plan-btn" class="w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-700 font-semibold">
            <span class="flex items-center justify-center">
              <svg class="animate-spin h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
            </span>
          </button>
        </div>

        <!-- Community Plan -->
        <div class="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm hover:shadow-lg transition-shadow">
          <div class="mb-6">
            <h3 class="text-xl font-bold text-slate-900 mb-2">Community</h3>
            <div class="flex items-baseline">
              <span class="text-4xl font-bold text-slate-900">$4</span>
              <span class="text-slate-500 ml-2">/month</span>
            </div>
          </div>
          
          <ul class="space-y-3 mb-8 text-slate-600">
            <li class="font-medium">Etsy digital download listings</li><li>Upload files, create mockups and send Etsy drafts</li><li class="font-medium">AI listing suggestions included</li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-500 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              <span class="font-medium">Unlimited mockup generations</span>
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-500 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              1K & 2K Resolution
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-500 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              60 Custom Templates/month
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-500 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              <span class="font-medium">No Watermark</span>
            </li>
            <li class="flex items-center text-slate-400">
              <svg class="w-5 h-5 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
              <span>4K Resolution</span>
            </li>
          </ul>
          
          <button id="checkout-community" class="w-full py-3 px-4 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors">
            <span class="flex items-center justify-center">
              <svg class="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
            </span>
          </button>
        </div>

        <!-- PRO Plan -->
        <div class="bg-gradient-to-br from-primary-600 to-indigo-600 rounded-2xl p-8 shadow-xl text-white relative overflow-hidden">
          <div class="absolute top-4 right-4 bg-yellow-400 text-yellow-900 text-xs font-bold px-3 py-1 rounded-full">
            BEST VALUE
          </div>
          
          <div class="mb-6">
            <h3 class="text-xl font-bold mb-2">PRO</h3>
            <div class="flex items-baseline">
              <span class="text-4xl font-bold">$9</span>
              <span class="text-primary-200 ml-2">/month</span>
            </div>
          </div>
          
          <ul class="space-y-3 mb-8">
            <li class="font-medium">Etsy digital download listings</li><li>Upload files, create mockups and send Etsy drafts</li><li class="font-medium">AI listing suggestions included</li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-300 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              <span class="font-medium">Unlimited mockup generations</span>
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-300 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              <span class="font-medium">All Resolutions (1K, 2K, 4K)</span>
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-300 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              120 Custom Templates/month
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-300 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              No Watermark
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-300 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              <span class="font-medium">Private Templates</span>
            </li>
            <li class="flex items-center">
              <svg class="w-5 h-5 text-green-300 mr-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
              Priority Support
            </li>
          </ul>
          
          <button id="checkout-pro" class="w-full py-3 px-4 rounded-xl bg-white text-primary-700 font-semibold hover:bg-primary-50 transition-colors shadow-lg">
            <span class="flex items-center justify-center">
              <svg class="animate-spin h-4 w-4 text-primary-600" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
            </span>
          </button>
        </div>
      </div>

      <p class="text-center text-slate-600 mb-10">Every plan includes manual listing editing and an Etsy shop connection. You review each draft before publishing in Etsy. Etsy fees are separate. Free includes 10 successful AI generations per calendar month (UTC). Community and PRO are not subject to this Free allowance; usage rate limits still apply.</p>

      <!-- FAQ Section -->
      <div class="max-w-3xl mx-auto pb-16">
        <h2 class="text-2xl font-bold text-slate-900 text-center mb-8">Frequently Asked Questions</h2>
        <div class="space-y-4"><div class="bg-white rounded-xl p-6 border border-slate-200"><h3 class="font-semibold text-slate-900 mb-2">Can I create Etsy listings on Free?</h3><p class="text-slate-600">Yes. Add your digital files, generate mockups within your plan settings, fill in listing details manually and send a draft to Etsy. Free includes 10 successful AI generations each month. Failed requests do not use credits; regenerating a successful result uses another credit. Existing saved details remain editable if you return to Free.</p></div>
          <div class="bg-white rounded-xl p-6 border border-slate-200">
            <h3 class="font-semibold text-slate-900 mb-2">Can I cancel anytime?</h3>
            <p class="text-slate-600">Yes! You can cancel your subscription at any time. Your plan will remain active until the end of the billing period.</p>
          </div>
          <div class="bg-white rounded-xl p-6 border border-slate-200">
            <h3 class="font-semibold text-slate-900 mb-2">What payment methods do you accept?</h3>
            <p class="text-slate-600">We accept all major credit cards through Stripe, including Visa, Mastercard, and American Express.</p>
          </div>
          <div class="bg-white rounded-xl p-6 border border-slate-200">
            <h3 class="font-semibold text-slate-900 mb-2">Can I upgrade or downgrade my plan?</h3>
            <p class="text-slate-600">Absolutely! You can change your plan at any time through the billing portal. Changes take effect immediately.</p>
          </div>
        </div>
      </div>
    </div>
  `

  // Check URL for success/cancel from Stripe redirect FIRST (before any async operations)
  const urlParams = new URLSearchParams(window.location.search)
  const showSuccessBanner = urlParams.get('success') === 'true'
  const showCanceledBanner = urlParams.get('canceled') === 'true'

  // Clean URL immediately to prevent re-showing on reload
  if (showSuccessBanner || showCanceledBanner) {
    window.history.replaceState({}, '', window.location.pathname + '#pricing')
  }

  // Store current user plan for detecting upgrades
  let currentUserPlan = 'free'

  // Show upgrade confirmation modal
  const showUpgradeConfirmation = async (plan, button, onConfirm) => {
    const originalText = button.innerHTML
    button.disabled = true
    button.innerHTML = `<span class="flex items-center justify-center"><svg class="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg></span>`

    try {
      // Get proration preview
      const preview = await api.post('/subscriptions/preview-upgrade/', { plan })
      const { plan_name, credit_amount, charge_amount, total_due, remaining_days, currency } = preview.data

      // Create modal
      const modal = document.createElement('div')
      modal.className = 'fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4'
      modal.innerHTML = `
        <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl">
          <h3 class="text-xl font-bold text-slate-900 mb-4">Confirm Upgrade to ${plan_name}</h3>
          <div class="space-y-2 mb-6 text-sm">
            <div class="flex justify-between">
              <span class="text-slate-600">${plan_name} for ${remaining_days || 'remaining'} days</span>
              <span class="text-slate-700">$${charge_amount?.toFixed(2) || '0.00'}</span>
            </div>
            ${credit_amount > 0 ? `
              <div class="flex justify-between">
                <span class="text-slate-600">Credit for unused ${currentUserPlan} time</span>
                <span class="text-green-600 font-medium">-$${credit_amount.toFixed(2)}</span>
              </div>
            ` : ''}
            <div class="flex justify-between border-t pt-2 mt-2">
              <span class="text-slate-900 font-semibold">Amount due now</span>
              <span class="text-slate-900 font-bold">$${total_due?.toFixed(2) || '0.00'} ${currency}</span>
            </div>
          </div>
          <p class="text-xs text-slate-500 mb-6">This will be charged to your card on file. Your ${plan_name} access starts immediately.</p>
          <div class="flex gap-3">
            <button id="modal-cancel" class="flex-1 py-2.5 px-4 rounded-xl border-2 border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">Cancel</button>
            <button id="modal-confirm" class="flex-1 py-2.5 px-4 rounded-xl bg-primary-600 text-white font-semibold hover:bg-primary-700">Upgrade Now</button>
          </div>
        </div>
      `
      document.body.appendChild(modal)

      // Handle modal buttons
      modal.querySelector('#modal-cancel').onclick = () => {
        modal.remove()
        button.disabled = false
        button.innerHTML = originalText
      }

      modal.querySelector('#modal-confirm').onclick = async () => {
        modal.querySelector('#modal-confirm').innerHTML = '<svg class="animate-spin h-4 w-4 mx-auto" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>'
        modal.querySelector('#modal-confirm').disabled = true
        modal.querySelector('#modal-cancel').disabled = true
        await onConfirm()
        modal.remove()
      }

      // Close on backdrop click
      modal.onclick = (e) => {
        if (e.target === modal) {
          modal.remove()
          button.disabled = false
          button.innerHTML = originalText
        }
      }

    } catch (error) {
      console.error('Preview error:', error)
      button.disabled = false
      button.innerHTML = originalText
      alert('Failed to get upgrade details. Please try again.')
    }
  }

  // Open billing portal to update payment method
  const openPortalForPayment = async () => {
    try {
      const res = await api.post('/subscriptions/portal/')
      if (res.data.portal_url) window.location.href = res.data.portal_url
    } catch (err) {
      console.error('Failed to open portal', err)
    }
  }

  // Checkout handlers
  const handleCheckout = async (plan, button) => {
    if (!isAuthenticated()) {
      window.location.hash = '#register'
      return
    }

    const planHierarchy = { free: 0, community: 1, pro: 2 }
    const isUpgrade = planHierarchy[currentUserPlan] > 0 && planHierarchy[plan] > planHierarchy[currentUserPlan]

    // Show confirmation modal for upgrades
    if (isUpgrade) {
      showUpgradeConfirmation(plan, button, async () => {
        await executeCheckout(plan, button)
      })
      return
    }

    // Direct checkout for new subscriptions or downgrades
    await executeCheckout(plan, button)
  }

  const executeCheckout = async (plan, button) => {
    const originalText = button.innerHTML
    button.disabled = true
    button.innerHTML = `<span class="flex items-center justify-center"><svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>Loading...</span>`

    try {
      const response = await api.post('/subscriptions/checkout/', { plan })

      // Handle scheduled downgrade
      if (response.data.scheduled_change) {
        const plansGrid = container.querySelector('#plans-grid')
        const successBanner = document.createElement('div')
        successBanner.className = 'bg-green-50 border border-green-200 rounded-xl p-4 mb-8 flex items-center gap-3'
        successBanner.innerHTML = `
          <svg class="w-6 h-6 text-green-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <div>
            <p class="font-semibold text-green-800">Plan change scheduled!</p>
            <p class="text-sm text-green-600">${response.data.message}</p>
          </div>
        `
        plansGrid.before(successBanner)
        button.disabled = false
        button.innerHTML = originalText
        return
      }

      // Handle prorated upgrade
      if (response.data.upgraded) {
        const plansGrid = container.querySelector('#plans-grid')
        const successBanner = document.createElement('div')
        successBanner.className = 'bg-green-50 border border-green-200 rounded-xl p-4 mb-8 flex items-center gap-3'
        successBanner.innerHTML = `
          <svg class="w-6 h-6 text-green-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <div>
            <p class="font-semibold text-green-800">Upgrade successful!</p>
            <p class="text-sm text-green-600">${response.data.message}</p>
          </div>
        `
        plansGrid.before(successBanner)
        setTimeout(() => window.location.reload(), 1500)
        return
      }

      // Handle normal checkout redirect
      if (response.data.checkout_url) {
        window.location.href = response.data.checkout_url
      }
    } catch (error) {
      console.error('Checkout error:', error)

      // Handle payment failure with option to update card
      if (error.response?.data?.payment_failed) {
        const plansGrid = container.querySelector('#plans-grid')
        const errorBanner = document.createElement('div')
        errorBanner.className = 'bg-red-50 border border-red-200 rounded-xl p-4 mb-8 flex items-start gap-3'
        errorBanner.innerHTML = `
          <svg class="w-6 h-6 text-red-500 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <div>
            <p class="font-semibold text-red-800">Payment failed</p>
            <p class="text-sm text-red-600 mb-2">${error.response.data.error}</p>
            <button id="update-payment-btn" class="text-sm font-medium text-red-700 hover:text-red-900 underline">Update payment method →</button>
          </div>
        `
        plansGrid.before(errorBanner)
        errorBanner.querySelector('#update-payment-btn').onclick = openPortalForPayment
      } else {
        alert('Failed to process subscription. Please try again.')
      }

      button.disabled = false
      button.innerHTML = originalText
    }
  }

  container.querySelector('#checkout-community')?.addEventListener('click', (e) => handleCheckout('community', e.target))
  container.querySelector('#checkout-pro')?.addEventListener('click', (e) => handleCheckout('pro', e.target))

    // Fetch current subscription status and update UI
    ; (async () => {
      if (isAuthenticated()) {
        try {
          const response = await api.get('/subscriptions/status/')
          const status = response.data

          const freePlanBtn = container.querySelector('#free-plan-btn')
          const communityBtn = container.querySelector('#checkout-community')
          const proBtn = container.querySelector('#checkout-pro')
          const plansGrid = container.querySelector('#plans-grid')

          // Update currentUserPlan for upgrade detection
          currentUserPlan = status.plan

          // Show success/cancel banners (using pre-captured flags from before async)
          if (showSuccessBanner) {
            const successBanner = document.createElement('div')
            successBanner.className = 'bg-green-50 border border-green-200 rounded-xl p-4 mb-8 flex items-center gap-3'
            successBanner.innerHTML = `
              <svg class="w-6 h-6 text-green-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              <div>
                <p class="font-semibold text-green-800">Subscription activated successfully!</p>
                <p class="text-sm text-green-600">Thank you for subscribing. Your new plan is now active.</p>
              </div>
            `
            plansGrid.before(successBanner)
          } else if (showCanceledBanner) {
            const cancelBanner = document.createElement('div')
            cancelBanner.className = 'bg-amber-50 border border-amber-200 rounded-xl p-4 mb-8 flex items-center gap-3'
            cancelBanner.innerHTML = `
              <svg class="w-6 h-6 text-amber-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
              <div>
                <p class="font-semibold text-amber-800">Checkout canceled</p>
                <p class="text-sm text-amber-600">No changes were made to your subscription.</p>
              </div>
            `
            plansGrid.before(cancelBanner)
          }

          // Show pending downgrade banner
          if (status.pending_downgrade) {
            const endDate = status.subscription_end_date
              ? new Date(status.subscription_end_date).toLocaleDateString()
              : 'end of billing period'
            const downgradeBanner = document.createElement('div')
            downgradeBanner.className = 'bg-blue-50 border border-blue-200 rounded-xl p-4 mb-8 flex items-start gap-3'
            downgradeBanner.innerHTML = `
              <svg class="w-6 h-6 text-blue-500 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              <div>
                <p class="font-semibold text-blue-800">Plan change scheduled</p>
                <p class="text-sm text-blue-600">Your plan will change to ${status.pending_downgrade.charAt(0).toUpperCase() + status.pending_downgrade.slice(1)} on ${endDate}. You'll keep ${status.plan.toUpperCase()} access until then.</p>
                <p class="text-xs text-blue-500 mt-1">Note: If you cancel your subscription via the subscription portal, you'll switch to Free tier instead.</p>
              </div>
            `
            plansGrid.before(downgradeBanner)
          }

          // Admin users have PRO-level access
          if (status.plan === 'admin' || status.plan === 'pro') {
            // PRO/Admin - show PRO as current
            proBtn.textContent = 'Current Plan'
            proBtn.disabled = true
            proBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-primary-200 text-primary-300 font-semibold cursor-not-allowed bg-white/10'
            // Update Free button to show upgrade option is not available
            freePlanBtn.textContent = 'Free Tier'
            freePlanBtn.disabled = true
            freePlanBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-400 font-semibold cursor-not-allowed'
            // Show downgrade option for Community (only for pro, not admin)
            if (status.plan === 'pro') {
              // Check if there's already a pending downgrade
              if (status.pending_downgrade) {
                communityBtn.textContent = 'Downgrade Scheduled'
                communityBtn.disabled = true
                communityBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-400 font-semibold cursor-not-allowed'
              } else {
                communityBtn.textContent = 'Downgrade to Community'
                communityBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 transition-colors'
              }
            } else {
              // Admin - disable community too
              communityBtn.textContent = 'Community'
              communityBtn.disabled = true
              communityBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-400 font-semibold cursor-not-allowed'
            }
          } else if (status.plan === 'community') {
            communityBtn.textContent = 'Current Plan'
            communityBtn.disabled = true
            communityBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-500 font-semibold cursor-not-allowed'
            freePlanBtn.textContent = 'Free Tier'
            freePlanBtn.disabled = true
            freePlanBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-400 font-semibold cursor-not-allowed'
            // Enable PRO upgrade
            proBtn.textContent = 'Get PRO'
          } else {
            // Free plan - set default button states
            freePlanBtn.textContent = 'Current Plan'
            freePlanBtn.disabled = true
            freePlanBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-500 font-semibold cursor-not-allowed'
            communityBtn.textContent = 'Get Community'
            proBtn.textContent = 'Get PRO'
          }

          if (status.has_subscription) {
            const manageContainer = document.createElement('div')
            manageContainer.className = 'text-center mt-8 mb-4'
            manageContainer.innerHTML = `
              <button id="manage-subscription-btn" class="inline-flex items-center gap-2 px-6 py-3 bg-slate-900 text-white font-semibold rounded-xl hover:bg-slate-800 transition-colors">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                Manage Subscription
              </button>
              <p class="text-sm text-slate-500 mt-2">Update payment method, view invoices, or cancel</p>
            `
            plansGrid.after(manageContainer)

            const manageBtn = manageContainer.querySelector('#manage-subscription-btn')
            manageBtn.onclick = async () => {
              manageBtn.disabled = true
              manageBtn.innerHTML = '<svg class="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> Loading...'
              try {
                const res = await api.post('/subscriptions/portal/')
                if (res.data.portal_url) window.location.href = res.data.portal_url
              } catch (err) {
                manageBtn.disabled = false
                manageBtn.innerHTML = 'Manage Subscription'
              }
            }
          }

          // Show cancellation warning if subscription is scheduled to cancel
          if (status.cancel_at_period_end && status.subscription_end_date) {
            const endDate = new Date(status.subscription_end_date)
            const formattedDate = endDate.toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            })

            const cancelBanner = document.createElement('div')
            cancelBanner.className = 'bg-amber-50 border border-amber-200 rounded-xl p-4 mb-8 flex items-start gap-3'
            cancelBanner.innerHTML = `
              <svg class="w-6 h-6 text-amber-500 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
              <div>
                <p class="font-semibold text-amber-800">Your subscription is scheduled to cancel</p>
                <p class="text-sm text-amber-600">You'll have access until <strong>${formattedDate}</strong>. After that, you'll be downgraded to the Free plan.</p>
                <button id="reactivate-btn" class="mt-2 text-sm font-medium text-amber-700 hover:text-amber-900 underline">Reactivate subscription →</button>
              </div>
            `
            plansGrid.before(cancelBanner)

            // Reactivate button opens billing portal
            cancelBanner.querySelector('#reactivate-btn').onclick = async () => {
              try {
                const res = await api.post('/subscriptions/portal/')
                if (res.data.portal_url) window.location.href = res.data.portal_url
              } catch (err) {
                console.error('Failed to open portal', err)
              }
            }
          }
        } catch (e) {
          console.warn('Failed to get subscription status', e)
          // On error, show default states
          const freePlanBtn = container.querySelector('#free-plan-btn')
          const communityBtn = container.querySelector('#checkout-community')
          const proBtn = container.querySelector('#checkout-pro')
          freePlanBtn.textContent = 'Current Plan'
          freePlanBtn.disabled = true
          freePlanBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-500 font-semibold cursor-not-allowed'
          communityBtn.textContent = 'Get Community'
          proBtn.textContent = 'Get PRO'
        }
      } else {
        // Not authenticated - show default states for unauthenticated users
        const freePlanBtn = container.querySelector('#free-plan-btn')
        const communityBtn = container.querySelector('#checkout-community')
        const proBtn = container.querySelector('#checkout-pro')
        freePlanBtn.textContent = 'Current Plan'
        freePlanBtn.disabled = true
        freePlanBtn.className = 'w-full py-3 px-4 rounded-xl border-2 border-slate-200 text-slate-500 font-semibold cursor-not-allowed'
        communityBtn.textContent = 'Get Community'
        proBtn.textContent = 'Get PRO'
      }
    })()

  return container
}
