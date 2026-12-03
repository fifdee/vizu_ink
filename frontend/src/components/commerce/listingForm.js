export const steps = ['Product files', 'Mockups & photos', 'Listing video', 'Listing details', 'Review & send']
export const languages = { en: 'English', pl: 'Polish', de: 'German', fr: 'French', es: 'Spanish', it: 'Italian', nl: 'Dutch', pt: 'Portuguese' }
export const madeBy = { i_did: 'I did', collective: 'A member of my shop', someone_else: 'Another person or company' }
export const madeWhen = { '2020_2026': '2020–2026', '2010_2019': '2010–2019', '2007_2009': '2007–2009', before_2007: 'Before 2007', '2000_2006': '2000–2006', '1990s': '1990s', '1980s': '1980s', '1970s': '1970s', '1960s': '1960s', '1950s': '1950s', '1940s': '1940s', '1930s': '1930s', '1920s': '1920s', '1910s': '1910s', '1900s': '1900s', '1800s': '1800s', '1700s': '1700s', before_1700: 'Before 1700' }
export const splitTags = value => value.split(',').map(tag => tag.trim()).filter(Boolean)
export const fileSize = bytes => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`
export function submissionIssues(draft, shop, drive) {
  const details = draft.details || {}
  const issues = []
  if (draft.delivery_method === 'google_drive' && (!drive?.configured || !drive?.account)) issues.push('Connect Google Drive for file delivery.')
  if (!shop) issues.push('Connect your Etsy shop.')
  if (!draft.assets.some(a => a.kind === 'digital')) issues.push('Add the files buyers will download.')
  if (!draft.assets.some(a => a.kind === 'image')) issues.push('Add at least one listing photo.')
  if (!details.title?.trim() || details.title.length > 140) issues.push('Enter a title of up to 140 characters.')
  if (/[^\p{L}\p{Nd}\p{P}\p{Sm}\p{Zs}™©®]/u.test(details.title || '')) issues.push('Remove emoji and unsupported symbols from the title.')
  if ([...'%:&+'].some(char => (details.title || '').split(char).length > 2)) issues.push('Use each of %, :, & and + at most once in the title.')
  if ((details.materials || []).some(value => /[^\p{L}\p{Nd}\p{Zs}]/u.test(value))) issues.push('Use only letters, numbers and spaces in materials. Enter file formats separately, for example PNG, JPG.')
  if (!details.description?.trim()) issues.push('Add a product description.')
  if (!details.price || Number(details.price) < 0.2) issues.push('Confirm a price of at least 0.20 in your shop currency.')
  if (!details.taxonomy_id) issues.push('Choose an Etsy category.')
  if (!details.who_made || !details.when_made) issues.push('Confirm who made the product and when.')
  if (!Number.isInteger(Number(details.quantity)) || Number(details.quantity) < 1 || Number(details.quantity) > 999) issues.push('Set the available quantity between 1 and 999.')
  if ((details.tags || []).length > 13 || (details.tags || []).some(t => t.length > 20)) issues.push('Use up to 13 tags, each up to 20 characters.')
  if (shop && draft.currency && shop.currency !== draft.currency) issues.push('Review the price in your connected shop currency.')
  return issues
}
