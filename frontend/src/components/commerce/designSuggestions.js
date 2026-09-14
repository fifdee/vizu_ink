export const keywordGroups = {
  'Intended use': ['Clipart', 'Digital paper', 'T-shirt', 'Mug', 'Tote bag', 'Wall art', 'Sticker', 'Invitation',
    'Greeting card', 'Scrapbooking', 'Planner', 'Journal', 'Sublimation', 'Cutting design', 'Embroidery', 'Social media'],
}

const legacyKeywords = new Set(['PNG', 'JPG', 'JPEG', 'PDF', 'SVG', 'ZIP', 'Watercolor', 'Minimalist', 'Vintage', 'Botanical', 'Typography'].map(value => value.toLowerCase()))
export const intendedUses = keywords => (keywords || []).filter(value => !legacyKeywords.has(value.toLowerCase()))

export const designAssets = assets => {
  const references = assets.filter(a => a.kind === 'reference')
  const names = new Set(references.map(a => a.name))
  return [...references, ...assets.filter(a => a.kind === 'digital' && !(a.size > 20 * 1024 * 1024) && ['image/png', 'image/jpeg'].includes(a.content_type) && !names.has(a.name))]
}


const aliases = {
  't-shirt': ['shirt', 't-shirt', 'tee', 'apparel'], mug: ['mug', 'cup'], 'tote bag': ['tote', 'bag'],
  clipart: ['card', 'sticker'], 'digital paper': ['paper', 'scrapbook'], 'greeting card': ['card', 'stationery'],
  scrapbooking: ['scrapbook', 'paper'], planner: ['planner', 'notebook'], journal: ['journal', 'notebook'],
  sublimation: ['shirt', 'mug'], 'cutting design': ['decal', 'shirt'], embroidery: ['embroidery', 'shirt'],
  'social media': ['screen', 'phone'],
  'wall art': ['frame', 'poster', 'canvas', 'print'], sticker: ['sticker', 'decal'], invitation: ['card', 'invitation', 'stationery'],
}
export function templateQueries(draft) {
  const keywords = intendedUses(draft.product_keywords).join(' ').toLowerCase()
  const aiTags = draft.ai_suggestions?.mockup_tags || []
  const text = `${keywords} ${aiTags.length ? '' : draft.product_notes || ''} `.toLowerCase()
  const queries = Object.entries(aliases).filter(([key, values]) => text.includes(key) || values.some(value => text.includes(value))).map(([, values]) => values[0])
  const combined = [...new Set([...queries, ...aiTags])]
  return combined.length ? combined.slice(0, 4) : ['frame', 'card']
}

export function rankTemplates(templates, draft) {
  const queries = templateQueries(draft)
  const terms = [...queries, ...intendedUses(draft.product_keywords).map(k => k.toLowerCase())]
  const normalized = value => value.toLowerCase().replace(/[-_]/g, ' ')
  const matches = (tag, term) => ` ${normalized(tag)} `.includes(` ${normalized(term)} `)
  // Product tags come first; incidental props or style tags must not outrank them.
  const score = t => terms.reduce((sum, term) => sum + ((t.tags || []).slice(0, 3).some(tag => matches(tag, term)) ? 100 : 0)
    + ((t.tags || []).some(tag => matches(tag, term)) ? 1 : 0), 0)
  return [...new Map(templates.map(t => [t.id, t])).values()].sort((a, b) => score(b) - score(a))
}
