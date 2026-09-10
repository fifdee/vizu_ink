export const keywordGroups = {
  'Intended use': ['T-shirt', 'Mug', 'Tote bag', 'Wall art', 'Sticker', 'Invitation'],
  'Included formats': ['PNG', 'JPG', 'PDF', 'SVG', 'ZIP'],
  Style: ['Watercolor', 'Minimalist', 'Vintage', 'Botanical', 'Typography'],
}

export const designAssets = assets => {
  const references = assets.filter(a => a.kind === 'reference')
  const names = new Set(references.map(a => a.name))
  return [...references, ...assets.filter(a => a.kind === 'digital' && ['image/png', 'image/jpeg'].includes(a.content_type) && !names.has(a.name))]
}

export const fileKeywords = files => [...new Set(files.map(f => f.name.split('.').at(-1).toUpperCase().replace('JPEG', 'JPG')).filter(f => keywordGroups['Included formats'].includes(f)))]

const aliases = {
  't-shirt': ['shirt', 't-shirt', 'tee', 'apparel'], mug: ['mug', 'cup'], 'tote bag': ['tote', 'bag'],
  'wall art': ['frame', 'poster', 'canvas', 'print'], sticker: ['sticker', 'decal'], invitation: ['card', 'invitation', 'stationery'],
}
export function templateQueries(draft) {
  const keywords = (draft.product_keywords || []).join(' ').toLowerCase()
  const text = `${keywords} ${draft.product_notes || ''} ${draft.assets.filter(a => a.kind === 'digital').map(a => a.name).join(' ')}`.toLowerCase()
  const queries = Object.entries(aliases).filter(([key, values]) => text.includes(key) || values.some(value => text.includes(value))).map(([, values]) => values[0])
  return queries.length ? queries.slice(0, 3) : ['frame', 'card']
}

export function rankTemplates(templates, draft) {
  const queries = templateQueries(draft)
  const terms = [...queries, ...(draft.product_keywords || []).map(k => k.toLowerCase())]
  const normalized = value => value.toLowerCase().replace(/[-_]/g, ' ')
  const matches = (tag, term) => ` ${normalized(tag)} `.includes(` ${normalized(term)} `)
  // Product tags come first; incidental props or style tags must not outrank them.
  const score = t => terms.reduce((sum, term) => sum + ((t.tags || []).slice(0, 3).some(tag => matches(tag, term)) ? 100 : 0)
    + ((t.tags || []).some(tag => matches(tag, term)) ? 1 : 0), 0)
  return [...new Map(templates.map(t => [t.id, t])).values()].sort((a, b) => score(b) - score(a))
}
