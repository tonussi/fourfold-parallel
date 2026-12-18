import React, { createContext, useContext, useState, useEffect } from 'react'
import authService, { SESSION_EXPIRED_EVENT } from '../services/authService'

const AuthContext = createContext()

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const currentUser = authService.getCurrentUser()
    if (currentUser && !authService.isTokenExpired()) {
      setUser(currentUser)
    } else if (currentUser) {
      // Saved session from an earlier run whose token has expired: ask to sign in again
      // instead of showing a signed-in app where every request is rejected.
      authService.logout()
    }
    setLoading(false)
  }, [])

  // The server rejected the token (api 401/403 or socket auth error): back to the login page
  useEffect(() => {
    const onExpired = () => {
      authService.logout()
      setUser(null)
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [])

  // Refresh the auth token every hour
  useEffect(() => {
    if (!user) return

    const REFRESH_INTERVAL_MS = 60 * 60 * 1000 // 1 hour
    const intervalId = setInterval(async () => {
      try {
        await authService.refreshToken()
      } catch (err) {
        console.error('Token refresh failed:', err)
        logout()
      }
    }, REFRESH_INTERVAL_MS)

    return () => clearInterval(intervalId)
  }, [user])

  const login = async (username, password) => {
    const data = await authService.login(username, password)
    setUser(data.user)
    return data
  }

  const register = async (username, password) => {
    const data = await authService.register(username, password)
    return data
  }

  const logout = () => {
    authService.logout()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, register, loading, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
