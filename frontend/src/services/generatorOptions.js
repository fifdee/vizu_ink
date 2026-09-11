const STORAGE_KEY = 'mockup_gen_options'
export const defaultGeneratorOptions = { color: '#c36dbe', colorChecked: false, placement: 'default', vertical: 'default', horizontal: 'default', resolution: '2k', format: 'jpeg', multiLayerMode: 'same', mixLimit: 20 }

export function loadGeneratorOptions() {
  try { return { ...defaultGeneratorOptions, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') } }
  catch { return { ...defaultGeneratorOptions } }
}
export function saveGeneratorOptions(value) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(value)) } catch { /* Settings still work without browser storage. */ }
}
export function generatorOverrides(value) {
  const result = {
    resolution: ['1k', '2k', '4k'].includes(value.resolution) ? value.resolution : '2k',
    format: ['jpeg', 'png', 'webp'].includes(value.format) ? value.format : 'jpeg',
    quality: 0.95, multiLayerMode: value.multiLayerMode === 'mix' ? 'mix' : 'same', mixLimit: Number(value.mixLimit) || 20,
  }
  if (value.colorChecked && /^#[0-9a-f]{6}$/i.test(value.color)) result.productColor = value.color
  if (['fit', 'cover'].includes(value.placement)) result.placement = value.placement
  if (['top', 'center', 'bottom'].includes(value.vertical)) result.verticalAlign = value.vertical
  if (['left', 'center', 'right'].includes(value.horizontal)) result.horizontalAlign = value.horizontal
  return result
}
