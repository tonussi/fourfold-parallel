import { io } from 'socket.io-client'

/**
 * Resolve the bible-api WebSocket URL from environment variables.
 * Uses the same env vars the REST layer already relies on.
 */
function getSocketUrl() {
  const host = import.meta.env.VITE_BIBLE_API_URL || 'http://localhost'
  const port = import.meta.env.VITE_BIBLE_API_PORT
  return `${host}:${port}`
}

/** Singleton socket instance — auto-connects on import. */
const socket = io(getSocketUrl(), {
  autoConnect: true,
  auth: (sendAuth) => sendAuth({ token: localStorage.getItem('token') }),
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: Infinity,
  transports: ['websocket'], // Force WebSocket to avoid polling noise
})

socket.on('connect', () => {
  console.log('[ws] connected', socket.id)
})

socket.on('disconnect', (reason) => {
  console.log('[ws] disconnected', reason)
})

socket.on('connect_error', (err) => {
  console.warn('[ws] connection error', err.message)
  // bible-api rejects an expired or invalid token with this message. Retrying with the same
  // token cannot work, so stop and send the user back to the login page.
  if (err.message === 'AuthenticationError' && localStorage.getItem('token')) {
    socket.disconnect()
    window.dispatchEvent(new Event('auth:session-expired'))
  }
})

/**
 * Connects unless a connection is already up or under way.
 * Calling socket.connect() again while the handshake is in flight sends a second CONNECT
 * packet; the server then closes the transport and every result sent until the automatic
 * reconnect (about a second later) is lost.
 */
export function connectSocket() {
  if (!socket.connected && !socket.active) socket.connect()
}

// Keep track of active job IDs that we are waiting for.
const activeJobs = new Set()

/**
 * Register a job ID that is currently active.
 * Ensures the socket is connected.
 */
export function registerJob(jobId) {
  if (!jobId) return
  activeJobs.add(String(jobId))
  console.log(`[ws] Registered job ${jobId}. Active jobs:`, Array.from(activeJobs))
  connectSocket()
}

/**
 * Deregister a job ID when it finishes or fails.
 * Disconnects the socket if no active jobs remain.
 */
export function deregisterJob(jobId) {
  if (!jobId) return
  activeJobs.delete(String(jobId))
  console.log(`[ws] Deregistered job ${jobId}. Active jobs:`, Array.from(activeJobs))
  if (activeJobs.size === 0 && socket.connected) {
    console.log('[ws] All jobs completed. Disconnecting socket.')
    socket.disconnect()
  }
}

/**
 * Inactivity Tracker: Disconnects the socket after 3 hours of inactivity.
 * Reconnects automatically if the user becomes active again.
 */
let activityTimer = null
const INACTIVITY_LIMIT = 3 * 60 * 60 * 1000 // 3 hours

function resetActivityTimer() {
  if (activityTimer) clearTimeout(activityTimer)

  // If the socket was disconnected due to inactivity, reconnect it
  connectSocket()

  activityTimer = setTimeout(() => {
    console.log('[ws] Disconnecting due to inactivity (3 hours)')
    socket.disconnect()
  }, INACTIVITY_LIMIT)
}

// Track common user interactions
if (typeof window !== 'undefined') {
  ;['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'].forEach(
    (event) => {
      window.addEventListener(event, resetActivityTimer, { passive: true })
    }
  )
  // Initial start
  resetActivityTimer()
}
export default socket
