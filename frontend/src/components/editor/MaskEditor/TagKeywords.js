/**
 * Keywords to partial-match against mockup tags to determine the best fit strategy.
 * 
 * Strategy:
 * - SCREEN_KEYWORDS: Implies hard corners, perspective distortion allowed, "rubber band" fit (Convex Hull).
 * - APPAREL_KEYWORDS: Implies organic shapes, folds, "enclosing box" fit (OBB/AABB).
 * 
 * Note: If a tag matches BOTH (ambiguous), we might default to one or check overlap.
 */

export const SCREEN_KEYWORDS = [
    // Devices
    'phone', 'smartphone', 'mobile',
    'iphone', 'android', 'samsung', 'pixel',
    'tablet', 'ipad',
    'laptop', 'macbook', 'computer', 'monitor', 'screen', 'display',
    'tv', 'television',
    'watch', 'smartwatch', 'clock',

    // Generic
    'device', 'electronic', 'digital', 'tech',
    'frame', 'poster', 'billboard', 'sign', 'canvas', 'painting',
    'card', 'business card', 'paper', 'flyer', 'stationery',
    'book', 'magazine', 'cover', 'page',

    // Abstract
    'hard', 'rigid', 'box', 'packaging', 'carton'
]

export const APPAREL_KEYWORDS = [
    // Tops
    'shirt', 't-shirt', 'tee', 'tshirt',
    'hoodie', 'sweatshirt', 'sweater', 'jumper', 'pullover',
    'jacket', 'coat', 'blazer', 'vest', 'waistcoat',
    'polo', 'top', 'blouse', 'crop top', 'tank', 'singlet',

    // Bottoms
    'pants', 'trousers', 'jeans', 'shorts', 'leggings', 'joggers', 'sweatpants',
    'skirt',

    // Full Body
    'dress', 'gown', 'suit', 'onesie', 'romper', 'jumpsuit',

    // Accessories (Soft)
    'hat', 'cap', 'beanie', 'scraf', 'bandana',
    'sock', 'socks', 'shoe', 'sneaker', 'footwear', // Shoes are semi-rigid but often organic mask
    'bag', 'tote', 'backpack', 'duffle',
    'pillow', 'cushion', 'fabric', 'cloth', 'textile',

    // Abstract
    'soft', 'clothing', 'apparel', 'wear', 'fashion', 'garment'
]

/**
 * Helper to determine category from tags array.
 * @param {string[]} tags 
 * @returns {'screen' | 'apparel' | null}
 */
export function classifyTags(tags) {
    if (!tags || !Array.isArray(tags) || tags.length === 0) return null

    // Normalize tags
    const lowerTags = tags.map(t => t.toLowerCase().trim())

    let screenScore = 0
    let apparelScore = 0

    for (const tag of lowerTags) {
        if (SCREEN_KEYWORDS.some(k => tag.includes(k))) screenScore++
        if (APPAREL_KEYWORDS.some(k => tag.includes(k))) apparelScore++
    }

    if (screenScore > apparelScore) return 'screen'
    if (apparelScore > screenScore) return 'apparel'

    // Tie or zero
    if (screenScore > 0) return 'screen' // Default to screen if tie (stricter fit needed usually)
    return null
}
