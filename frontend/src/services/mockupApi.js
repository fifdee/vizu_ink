/*
Mockups API service.
*/
import api from './api'
import { isAdmin } from './auth'

const getBaseUrl = () => isAdmin() ? '/admin/mockups/' : '/my-mockups/'

export const getPublicMockups = async (params = {}) => {
  // Support direct URL for pagination (next page)
  if (params.url) {
    const response = await api.get(params.url)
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

export const createMockup = async (data) => {
  // data is an object, not FormData (unless we convert it)
  // We need to handle file uploads here if passed as files

  const payload = { ...data }

  // Upload Base Image
  if (data.base_image instanceof File) {
    payload.base_image_path = await uploadFileToR2(data.base_image, 'base')
    delete payload.base_image
  }

  // Upload Mask Image (if exists)
  if (data.mask_image instanceof File) {
    payload.mask_image_path = await uploadFileToR2(data.mask_image, 'masks')
    delete payload.mask_image
  }

  // Upload Thumbnail (if exists) - usually generated on client
  // Wait, backend doesn't generate thumbnails anymore? 
  // The user prompt said "Django should use presigned URLs approach (for both download and upload where applicable)".
  // It didn't explicitly say we must generate thumbnails on client, but usually with direct upload we do.
  // The MockupCreator/Editor seems to generate thumbnails.

  if (data.thumbnail instanceof File) {
    payload.thumbnail_path = await uploadFileToR2(data.thumbnail, 'thumbnails')
    delete payload.thumbnail
  }

  if (data.preview_thumbnail instanceof File) {
    payload.preview_thumbnail_path = await uploadFileToR2(data.preview_thumbnail, 'previews')
    delete payload.preview_thumbnail
  }

  const response = await api.post(getBaseUrl(), payload)
  return response.data
}

export const createTemplate = async (data) => {
  const response = await api.post(getBaseUrl(), data)
  return response.data
}

export const updateMockup = async (id, data) => {
  const payload = { ...data }

  if (data.base_image instanceof File) {
    payload.base_image_path = await uploadFileToR2(data.base_image, 'base')
    delete payload.base_image
  }

  if (data.mask_image instanceof File) {
    payload.mask_image_path = await uploadFileToR2(data.mask_image, 'masks')
    delete payload.mask_image
  }

  if (data.thumbnail instanceof File) {
    payload.thumbnail_path = await uploadFileToR2(data.thumbnail, 'thumbnails')
    delete payload.thumbnail
  }

  if (data.preview_thumbnail instanceof File) {
    payload.preview_thumbnail_path = await uploadFileToR2(data.preview_thumbnail, 'previews')
    delete payload.preview_thumbnail
  }

  const response = await api.patch(`${getBaseUrl()}${id}/`, payload)
  return response.data
}

export const deleteMockup = async (id) => {
  await api.delete(`${getBaseUrl()}${id}/`)
}

export const getAllMockups = async (params = {}) => {
  if (params.url) {
    const response = await api.get(params.url)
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
