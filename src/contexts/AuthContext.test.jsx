import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { AuthProvider, useAuth } from './AuthContext'
import { SESSION_EXPIRED_EVENT } from '../services/authService'

vi.mock('../services/api', () => ({ default: { post: vi.fn() } }))

const tokenExpiringIn = (seconds) => {
  const payload = btoa(JSON.stringify({ id: 1, exp: Math.floor(Date.now() / 1000) + seconds }))
  return `header.${payload}.signature`
}

const Status = () => {
  const { isAuthenticated, loading } = useAuth()
  return <p>{loading ? 'loading' : isAuthenticated ? 'signed-in' : 'signed-out'}</p>
}
const renderAuth = () => render(<AuthProvider><Status /></AuthProvider>)

describe('AuthContext session expiry', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('user', JSON.stringify({ id: 1, username: 'tester' }))
  })

  it('keeps a saved session whose token is still valid', () => {
    localStorage.setItem('token', tokenExpiringIn(3600))
    renderAuth()
    expect(screen.getByText('signed-in')).toBeTruthy()
  })

  it('signs out a saved session whose token has expired', () => {
    localStorage.setItem('token', tokenExpiringIn(-60))
    renderAuth()
    expect(screen.getByText('signed-out')).toBeTruthy()
    expect(localStorage.getItem('token')).toBeNull()
    expect(localStorage.getItem('user')).toBeNull()
  })

  it('signs out when the server rejects the token', () => {
    localStorage.setItem('token', tokenExpiringIn(3600))
    renderAuth()
    act(() => {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    })
    expect(screen.getByText('signed-out')).toBeTruthy()
    expect(localStorage.getItem('token')).toBeNull()
  })
})
