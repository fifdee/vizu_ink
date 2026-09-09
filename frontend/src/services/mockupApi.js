/*
Mockups API service.
*/
import api from './api'
import { isAdmin } from './auth'
import { paginationPath } from './pagination.js'

const getBaseUrl = () => isAdmin() ? '/admin/mockups/' : '/my-mockups/'

export const getPublicMockups = async (params = {}) => {
  // Support direct URL for pagination (next page)
  if (params.url) {
    const response = await api.get(paginationPath(params.url, '/mockups/'))
    return response.data
  }
  const response = await api.get('/mockups/', { params })
  return response.data
}

export const getPublicMockupDetail = async (id) => {
  const response = await api.get(`/mockups/${id}/`)
  return response.data
}

export const getMockupDetail = async (id) => {
  const response = await api.get(`${getBaseUrl()}${id}/`)
  return response.data
}

export const toggleFavorite = async (id) => {
  const response = await api.post(`/mockups/${id}/toggle_favorite/`)
  return response.data
}

export const upscaleMockup = async (id) => {
  const response = await api.post(`/mockups/${id}/upscale/`)
  return response.data
}

export const getUploadUrl = async (filename, fileType, folder = 'misc') => {
  const response = await api.get('/upload-url/', {
    params: { filename, file_type: fileType, folder }
  })
  return response.data
}

const uploadFileToR2 = async (file, folder) => {
  const { url, key } = await getUploadUrl(file.name, file.type, folder)

  await fetch(url, {
    method: 'PUT',
    body: file,
    headers: {
      'Content-Type': file.type
    }
  })

  return key
}

const uploadFields = {
  base_image: 'base',
  mask_image: 'masks',
  thumbnail: 'thumbnails',
  preview_thumbnail: 'previews'
}

async function prepareMockupPayload(data) {
  const payload = { ...data }
  for (const [field, folder] of Object.entries(uploadFields)) {
    if (data[field] instanceof File) {
      payload[`${field}_path`] = await uploadFileToR2(data[field], folder)
      delete payload[field]
    }
  }
  return payload
}

export const createMockup = async (data) => {
  const payload = await prepareMockupPayload(data)
  const response = await api.post(getBaseUrl(), payload)
  return response.data
}

export const createTemplate = async (data) => {
  const response = await api.post(getBaseUrl(), data)
  return response.data
}

export const updateMockup = async (id, data) => {
  const payload = await prepareMockupPayload(data)
  const response = await api.patch(`${getBaseUrl()}${id}/`, payload)
  return response.data
}

export const deleteMockup = async (id) => {
  await api.delete(`${getBaseUrl()}${id}/`)
}

export const getAllMockups = async (params = {}) => {
  if (params.url) {
    const response = await api.get(paginationPath(params.url, getBaseUrl()))
    return response.data
  }

  const response = await api.get(getBaseUrl(), { params })
  return response.data
}

export const approveMockup = async (id) => {
  const response = await api.patch(`/admin/mockups/${id}/`, { status: 'approved' })
  return response.data
}

export const rejectMockup = async (id) => {
  const response = await api.patch(`/admin/mockups/${id}/`, { status: 'rejected' })
  return response.data
}
