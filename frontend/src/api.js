export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '')

const TOKEN_KEY = 'mm_token'
export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = t => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

let onUnauthorized = () => {}
export const handleUnauthorized = fn => (onUnauthorized = fn)

async function request(method, path, body) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let res
  try {
    res = await fetch(`${API_URL}/api${path}`, { method, headers, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(`Can't reach the server at ${API_URL}. Check that the backend is running.`, 0)
  }
  if (res.status === 204) return null
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && path !== '/session') onUnauthorized()
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status)
  }
  return data
}

export const api = {
  login: (username, password) => request('POST', '/session', { username, password }),
  session: () => request('GET', '/session'),

  forgotPassword: () => request('POST', '/password/forgot'),
  verifyResetCode: code => request('POST', '/password/verify', { code }),
  resetPassword: (resetToken, newPassword) => request('POST', '/password/reset', { resetToken, newPassword }),
  meta: () => request('GET', '/meta'),

  machine: () => request('GET', '/machine'),
  updateMachine: body => request('PATCH', '/machine', body),

  readings: range => request('GET', `/readings?range=${range}`),
  hourly: () => request('GET', `/hourly?tz=${new Date().getTimezoneOffset()}`),
  forecast: () => request('GET', '/forecast'),

  alerts: params => request('GET', `/alerts?${new URLSearchParams(params)}`),
  resolveAlert: id => request('POST', `/alerts/${id}/resolve`),
  resolveAll: () => request('POST', '/alerts/resolve-all'),
  clearResolved: () => request('DELETE', '/alerts/resolved'),

  recipients: () => request('GET', '/recipients'),
  createRecipient: body => request('POST', '/recipients', body),
  updateRecipient: (id, body) => request('PATCH', `/recipients/${id}`, body),
  deleteRecipient: id => request('DELETE', `/recipients/${id}`),

  maintenance: () => request('GET', '/maintenance'),
  templates: () => request('GET', '/maintenance/templates'),
  applyTemplate: key => request('POST', '/maintenance/apply-template', { key }),
  createTask: body => request('POST', '/maintenance', body),
  updateTask: (id, body) => request('PATCH', `/maintenance/${id}`, body),
  deleteTask: id => request('DELETE', `/maintenance/${id}`),
  markTaskDone: (id, note) => request('POST', `/maintenance/${id}/done`, { note }),

  // Downloads a report file (PDF/CSV) through the authenticated API and saves it.
  download: async (path, filename) => {
    const headers = {}
    const token = getToken()
    if (token) headers.Authorization = `Bearer ${token}`
    let res
    try {
      res = await fetch(`${API_URL}/api${path}`, { headers, cache: 'no-store' })
    } catch {
      throw new ApiError(`Can't reach the server at ${API_URL}. Check that the backend is running.`, 0)
    }
    if (!res.ok) {
      if (res.status === 401) onUnauthorized()
      const data = await res.json().catch(() => ({}))
      throw new ApiError(data.error || `Download failed (${res.status})`, res.status)
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}

export const streamUrl = () => `${API_URL}/api/stream?token=${encodeURIComponent(getToken() || '')}`
