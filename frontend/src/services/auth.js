/*
Authentication service with JWT.
*/
import api from './api'

export const login = async (email, password) => {
  // Try login (dj-rest-auth uses /login/)
  const response = await api.post('/auth/login/', { email, password })

  // dj-rest-auth with JWT returns keys directly
  const { access, refresh, user } = response.data
  localStorage.setItem('access_token', access)
  localStorage.setItem('refresh_token', refresh)
  localStorage.setItem('user', JSON.stringify(user))

  return user
}

export const register = async (userData) => {
  // dj-rest-auth registration endpoint
  const response = await api.post('/auth/registration/', userData)

  // Usually returns access/refresh if email verification is not mandatory,
  // OR just a success message if mandatory.
  // Since we set ACCOUNT_EMAIL_VERIFICATION = 'mandatory', it might not return tokens immediately.
  // But let's handle standard response or "Check email" flow.
  // If 'access' token is present, login. If not, return user data or message.

  if (response.data.access) {
    const { access, refresh, user } = response.data
    localStorage.setItem('access_token', access)
    localStorage.setItem('refresh_token', refresh)
    localStorage.setItem('user', JSON.stringify(user))
  }

  return response.data
}

export const logout = () => {
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
  localStorage.removeItem('user')
  localStorage.removeItem('user_session_active')

  // Also hit backend logout if using session/cookies?
  // dj-rest-auth /logout/ handles this usually.
  api.post('/auth/logout/').catch(() => { })
}

export const getCurrentUser = async () => {
  const response = await api.get('/auth/user/')
  localStorage.setItem('user', JSON.stringify(response.data))
  return response.data
}

export const isAuthenticated = () => {
  return !!localStorage.getItem('access_token') || !!localStorage.getItem('user_session_active')
}

export const checkAuth = async () => {
  // Only probe server if we have a token (JWT) or a session flag (Cookie flow)
  // OR if we are handling a redirect from AllAuth (signaled by confirmed=true or similar params)
  // This prevents 401 probes for purely anonymous users
  const hasToken = !!localStorage.getItem('access_token')
  const hasSessionFlag = !!localStorage.getItem('user_session_active')
  const isRedirect = window.location.hash.includes('confirmed=') || window.location.search.includes('confirmed=')

  if (!hasToken && !hasSessionFlag && !isRedirect) {
    return null // Assume anonymous without probing
  }

  try {
    const user = await getCurrentUser()
    localStorage.setItem('user_session_active', 'true')
    return user
  } catch (e) {
    localStorage.removeItem('user_session_active')
    localStorage.removeItem('user')
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    throw e
  }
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

export const passwordReset = async (email) => {
  return await api.post('/auth/password/reset/', { email })
}

export const passwordResetConfirm = async (uid, token, newPassword1, newPassword2) => {
  return await api.post('/auth/password/reset/confirm/', {
    uid,
    token,
    new_password1: newPassword1,
    new_password2: newPassword2
  })
}

export const resendVerification = async (email) => {
  return await api.post('/auth/registration/resend-email/', { email })
}
