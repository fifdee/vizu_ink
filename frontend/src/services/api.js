/*
API client for HTTP requests with JWT authentication.
*/
import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

const api = axios.create({
  baseURL: API_URL,
  headers: {
    // 'Content-Type': 'application/json', // Let Axios set this automatically
  },
})

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    if (error.response?.status === 401) {
      // If we haven't retried yet
      if (!originalRequest._retry) {
        originalRequest._retry = true

        const refreshToken = localStorage.getItem('refresh_token')
        if (refreshToken) {
          try {
            const response = await axios.post(`${API_URL}/auth/token/refresh/`, {
              refresh: refreshToken,
            })

            const { access } = response.data
            localStorage.setItem('access_token', access)
            originalRequest.headers.Authorization = `Bearer ${access}`

            return api(originalRequest)
          } catch (refreshError) {
            // Refresh failed (token expired/invalid) -> Fallback to Anonymous
            localStorage.removeItem('access_token')
            localStorage.removeItem('refresh_token')
            localStorage.removeItem('user')
            localStorage.removeItem('user_session_active')

            // Retry original request without token
            delete originalRequest.headers.Authorization
            return api(originalRequest)
          }
        } else {
          // No refresh token available -> Fallback to Anonymous
          localStorage.removeItem('access_token')
          localStorage.removeItem('refresh_token')
          localStorage.removeItem('user')
          localStorage.removeItem('user_session_active')

          // Retry original request without token
          delete originalRequest.headers.Authorization
          return api(originalRequest)
        }
      } else {
        // We already retried and got 401 again -> This endpoint REQUIRES auth
        // Now we can reject or optional redirect, but for Generator we prefer to stay.
        // Let's just reject and let the UI handle the error.
        return Promise.reject(error)
      }
    }

    return Promise.reject(error)
  }
)

export default api
