/*
Mockups API service.
*/
import api from './api'
import { isAdmin } from './auth'

const getBaseUrl = () => isAdmin() ? '/admin/mockups/' : '/my-mockups/'

export const getPublicMockups = async (params = {}) => {
  const response = await api.get('/mockups/', { params })
  return response.data
}

export const getMockupDetail = async (id) => {
  const response = await api.get(`${getBaseUrl()}${id}/`)
  return response.data
}

export const createMockup = async (formData) => {
  const token = localStorage.getItem('access_token')

  const response = await api.post(getBaseUrl(), formData, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'multipart/form-data'
    },
    onUploadProgress: (progressEvent) => {
      const progress = Math.round(
        (progressEvent.loaded * 100) / progressEvent.total
      )
      console.log(`Upload progress: ${progress}%`)
    }
  })

  return response.data
}

export const createTemplate = async (data) => {
  const response = await api.post(getBaseUrl(), data)
  return response.data
}

export const updateMockup = async (id, data) => {
  const response = await api.put(`${getBaseUrl()}${id}/`, data)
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
