import axios from 'axios'

const getBaseUrl = () => {
  const host = import.meta.env.VITE_BIBLE_API_URL
  const port = import.meta.env.VITE_BIBLE_API_PORT
  const url = `${host}:${port}`
  return url
}

const api = axios.create({
  baseURL: getBaseUrl(),
})

// Add a request interceptor to include the JWT token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Add a response interceptor to handle 401/403 errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response &&
      (error.response.status === 401 || error.response.status === 403)
    ) {
      // The stored token was rejected: let AuthContext log the user out (-> login page).
      // A failed login is a wrong password, not an expired session.
      if (!error.config?.url?.includes('/api/auth/login')) {
        window.dispatchEvent(new Event('auth:session-expired'))
      }
    }
    return Promise.reject(error)
  }
)

export default api
