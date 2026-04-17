import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const originalFetch = window.fetch.bind(window)

window.fetch = (input, init = {}) => {
  const token = window.localStorage.getItem('wa_crm_auth_token')
  const requestUrl = typeof input === 'string' ? input : input?.url || ''
  const shouldAttachAuth = token && (requestUrl.startsWith('/api/') || requestUrl.startsWith('/socket.io'))

  if (!shouldAttachAuth) {
    return originalFetch(input, init)
  }

  const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined))
  if (!headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  return originalFetch(input, { ...init, headers })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
