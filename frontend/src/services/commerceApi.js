import api from './api.js'
import { getStoredUser } from './authStorage.js'
import { cachedListingAsset, rememberListingAsset, forgetListingAsset } from './listingAssetCache.js'

const root = '/commerce'
export const commerceApi = {
  driveConnect: () => api.post(`${root}/drive/connect/`).then(r => r.data),
  driveDisconnect: () => api.delete(`${root}/drive/`),
  status: () => api.get(`${root}/etsy/`).then(r => r.data),
  connect: () => api.post(`${root}/etsy/connect/`).then(r => r.data),
  disconnect: () => api.delete(`${root}/etsy/`),
  list: () => api.get(`${root}/listings/`).then(r => r.data),
  create: () => api.post(`${root}/listings/`, {}).then(r => r.data),
  get: id => api.get(`${root}/listings/${id}/`).then(r => r.data),
  save: (id, data) => api.patch(`${root}/listings/${id}/`, data).then(r => r.data),
  remove: id => api.delete(`${root}/listings/${id}/`),
  upload: async (id, file, kind, metadata = {}) => {
    if (kind === 'digital' && file.size > 20 * 1024 * 1024) {
      const session = await api.post(`${root}/listings/${id}/drive-upload/`, { name: file.name, size: file.size }).then(r => r.data)
      const result = await fetch(session.url, { method: 'PUT', body: file, headers: { 'Content-Type': 'application/octet-stream' } })
      if (!result.ok) throw new Error('The product upload failed. Please try again.')
      return api.post(`${root}/listings/${id}/drive-upload/${session.id}/complete/`, {}, { timeout: 15 * 60 * 1000 }).then(r => r.data)
    }
    const owner = getStoredUser()?.id
    const data = new FormData()
    data.append('file', file)
    data.append('kind', kind)
    for (const [key, value] of Object.entries(metadata)) data.append(key, key === 'preview_entries' ? JSON.stringify(value) : value)
    return api.post(`${root}/listings/${id}/assets/`, data, { timeout: 15 * 60 * 1000 }).then(async r => {
      if (getStoredUser()?.id === owner) await rememberListingAsset(owner, id, r.data.id, file)
      return r.data
    })
  },
  previewInventory: (id, assetId, entries) => api.patch(`${root}/listings/${id}/assets/${assetId}/previews/`, { preview_entries: entries }).then(r => r.data),
  asset: (id, assetId) => cachedListingAsset(getStoredUser()?.id, id, assetId, () => api.get(`${root}/listings/${id}/assets/${assetId}/content/`, { responseType: 'blob' }).then(r => r.data)),
  removeAsset: async (id, assetId) => {
    const owner = getStoredUser()?.id
    await api.delete(`${root}/listings/${id}/assets/${assetId}/`)
    await forgetListingAsset(owner, id, assetId)
  },
  suggest: (id, options = {}) => api.post(`${root}/listings/${id}/suggest/`, options).then(r => r.data),
  submit: (id, revision) => api.post(`${root}/listings/${id}/submit/`, { revision }).then(r => r.data),
  edit: (id, revision) => api.post(`${root}/listings/${id}/edit/`, { revision }).then(r => r.data),
  reconcile: (id, listingId) => api.post(`${root}/listings/${id}/reconcile/`, { listing_id: listingId }).then(r => r.data),
  taxonomy: () => api.get(`${root}/etsy/taxonomy/`).then(r => r.data),
  properties: id => api.get(`${root}/etsy/taxonomy/${id}/properties/`).then(r => r.data),
}

export function commerceError(error) {
  const data = error.response?.data
  if (typeof data?.detail === 'string') return data.detail
  if (Array.isArray(data)) return data.join(' ')
  if (data && typeof data === 'object') return Object.entries(data).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : JSON.stringify(value)}`).join(' · ')
  return 'The request could not be completed. Check your connection and try again.'
}
