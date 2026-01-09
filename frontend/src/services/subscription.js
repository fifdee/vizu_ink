/**
 * Subscription service - handles user subscription status and feature checks
 */
import api from './api.js'

let cachedStatus = null
let lastFetch = 0
const CACHE_DURATION = 60000 // 1 minute

export const getSubscriptionStatus = async (forceRefresh = false) => {
    const now = Date.now()

    if (!forceRefresh && cachedStatus && (now - lastFetch) < CACHE_DURATION) {
        return cachedStatus
    }

    try {
        const response = await api.get('/subscriptions/status/')
        cachedStatus = response.data
        lastFetch = now
        return cachedStatus
    } catch (error) {
        console.error('Failed to get subscription status:', error)
        // Return default free tier status
        return {
            plan: 'free',
            plan_name: 'Free',
            can_generate_4k: false,
            can_create_private: false,
            has_watermark: true,
            template_usage: {
                used: 0,
                limit: 2,
                remaining: 2,
                period: 'day',
                can_create: true
            },
            has_subscription: false
        }
    }
}

export const clearSubscriptionCache = () => {
    cachedStatus = null
    lastFetch = 0
}

export const canGenerate4K = async () => {
    const status = await getSubscriptionStatus()
    return status.can_generate_4k
}

export const canCreatePrivate = async () => {
    const status = await getSubscriptionStatus()
    return status.can_create_private
}

export const hasWatermark = async () => {
    const status = await getSubscriptionStatus()
    return status.has_watermark
}

export const getTemplateUsage = async () => {
    const status = await getSubscriptionStatus()
    return status.template_usage
}

export const getPlanName = async () => {
    const status = await getSubscriptionStatus()
    return status.plan_name
}

export const openBillingPortal = async () => {
    try {
        const response = await api.post('/subscriptions/portal/')
        if (response.data.portal_url) {
            window.location.href = response.data.portal_url
        }
    } catch (error) {
        console.error('Failed to open billing portal:', error)
        alert('Failed to open billing portal. Please try again.')
    }
}
