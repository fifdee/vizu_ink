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

