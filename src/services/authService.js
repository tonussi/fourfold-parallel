import api from './api'

/** Fired on `window` when the server rejects the stored token (expired or invalid). */
export const SESSION_EXPIRED_EVENT = 'auth:session-expired'
export const notifySessionExpired = () =>
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))

/**
 * Authentication Service
 */
const authService = {
  /**
   * Register a new user
   * @param {string} username 
   * @param {string} password 
   */
  async register(username, password) {
    const response = await api.post('/api/auth/register', { username, password })
    return response.data
  },

  /**
   * Login and store token
   * @param {string} username 
   * @param {string} password 
   */
  async login(username, password) {
    const response = await api.post('/api/auth/login', { username, password })
    if (response.data.token) {
      localStorage.setItem('token', response.data.token)
      localStorage.setItem('user', JSON.stringify(response.data.user))
    }
    return response.data
  },

  /**
   * Logout and clear storage
   */
  logout() {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
  },

  /**
   * Get current user
   */
  getCurrentUser() {
    try {
      const user = localStorage.getItem('user')
      return user ? JSON.parse(user) : null
    } catch (e) {
      console.error('Error parsing user from localStorage:', e)
      return null
    }
  },

  /**
   * Refresh the current token
   * @returns {object} { token }
   */
  async refreshToken() {
    const response = await api.post('/api/auth/refresh')
    if (response.data.token) {
      localStorage.setItem('token', response.data.token)
    }
    return response.data
  },

  /**
   * True when there is no stored token or its `exp` has passed.
   * Only reads the payload; the server still verifies the signature.
   */
  isTokenExpired() {
    const token = localStorage.getItem('token')
    if (!token) return true
    try {
      const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
      const { exp } = JSON.parse(atob(payload))
      return typeof exp === 'number' && exp * 1000 <= Date.now()
    } catch {
      return true
    }
  },

  /**
   * Check if user is authenticated
   */
  isAuthenticated() {
    return !!localStorage.getItem('token')
  }
}

export default authService
