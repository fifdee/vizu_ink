/*
Authentication service with JWT.
*/
import api from './api'

export const login = async (username, password) => {
  const response = await api.post('/auth/token/', { username, password })

  const { access, refresh, user } = response.data
  localStorage.setItem('access_token', access)
  localStorage.setItem('refresh_token', refresh)
  localStorage.setItem('user', JSON.stringify(user))

  return user
}

export const register = async (userData) => {
  const response = await api.post('/auth/register/', userData)

  const { access, refresh, user } = response.data
  localStorage.setItem('access_token', access)
  localStorage.setItem('refresh_token', refresh)
  localStorage.setItem('user', JSON.stringify(user))

  return user
}

export const logout = () => {
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
  localStorage.removeItem('user')
}

export const getCurrentUser = async () => {
  const response = await api.get('/auth/user/')
  localStorage.setItem('user', JSON.stringify(response.data))
  return response.data
}

export const isAuthenticated = () => {
  return !!localStorage.getItem('access_token')
}

export const getUserRole = () => {
  const userStr = localStorage.getItem('user')
  if (userStr) {
    try {
      const user = JSON.parse(userStr)
      return user.profile?.role || 'user'
    } catch {
      return 'user'
    }
  }
  return 'user'
}

export const isAdmin = () => {
  return getUserRole() === 'admin'
}

export const getUser = () => {
  const userStr = localStorage.getItem('user')
  if (userStr) {
    try {
      return JSON.parse(userStr)
    } catch {
      return null
    }
  }
  return null
}
