/*
Mockups API service.
*/
import api from './api'

export const getPublicMockups = async (params = {}) => {
  const response = await api.get('/mockups/', { params })
  return response.data
}

export const getMockupDetail = async (id) => {
  const response = await api.get(`/mockups/${id}/`)
  return response.data
}

export const createMockup = async (formData) => {
  const token = localStorage.getItem('access_token')

  const response = await api.post('/admin/mockups/', formData, {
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

export const updateMockup = async (id, data) => {
  const response = await api.put(`/admin/mockups/${id}/`, data)
  return response.data
}

export const deleteMockup = async (id) => {
  await api.delete(`/admin/mockups/${id}/`)
}

export const getAllMockups = async (params = {}) => {
  const response = await api.get('/admin/mockups/', { params })
  return response.data
}
