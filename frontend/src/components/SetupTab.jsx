import React from 'react';
import { QRCode } from 'react-qr-code';
import { Smartphone, Loader2, CheckCircle2, AlertCircle, WifiOff } from 'lucide-react';

export default function SetupTab({ qrCode, status }) {
  // Always show QR if available
  const showQR = qrCode && status === 'qr_ready';

  const isConnected = status === 'authenticated' || status === 'ready';
  const isError = status === 'auth_failure' || status === 'error' || status === 'disconnected';
  const isLoading = status === 'initializing' || status === 'loading';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100%', padding: '2rem' }}>
      <div style={{
        background: '#1e293b',
        borderRadius: '1.25rem',
        border: '1px solid #1f2937',
        maxWidth: '440px',
        width: '100%',
        padding: '2.5rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        boxShadow: '0 25px 50px -12px rgba(0,0,0,0.6)'
      }}>
        {/* Icon */}
        <div style={{ padding: '1rem', background: '#0f172a', borderRadius: '9999px', marginBottom: '1.5rem' }}>
          <Smartphone size={40} color="#4ade80" />
        </div>

        <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem', color: '#f8fafc' }}>
          Connect WhatsApp
        </h2>

        {/* === QR CODE === */}
        {showQR && (
          <>
            <p style={{ color: '#94a3b8', fontSize: '0.875rem', textAlign: 'center', marginBottom: '1.5rem', lineHeight: 1.6 }}>
              Open WhatsApp → <strong style={{ color: '#e2e8f0' }}>Linked Devices</strong> → <strong style={{ color: '#e2e8f0' }}>Link a Device</strong> and scan below.
            </p>
            <div style={{ background: 'white', padding: '1rem', borderRadius: '0.75rem', marginBottom: '1rem' }}>
              <QRCode value={qrCode} size={230} />
            </div>
            <p style={{ color: '#475569', fontSize: '0.75rem', marginTop: '0.5rem' }}>QR refreshes automatically every ~30s</p>
          </>
        )}

        {/* === CONNECTED === */}
        {isConnected && !showQR && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1.5rem', background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: '0.75rem', width: '100%', marginTop: '1rem' }}>
            <CheckCircle2 size={56} color="#22c55e" />
            <div style={{ textAlign: 'center' }}>
              <h3 style={{ color: '#4ade80', fontWeight: 600, fontSize: '1.125rem' }}>
                {status === 'ready' ? 'Connected & Active' : 'Authenticated'}
              </h3>
              <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.25rem' }}>
                {status === 'ready'
                  ? 'Your WhatsApp is live. Messages appear in the Live Chats tab.'
                  : 'Validated! Waiting for WhatsApp to fully initialise…'}
              </p>
            </div>
          </div>
        )}

        {/* === ERROR / DISCONNECTED === */}
        {isError && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1.5rem', background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '0.75rem', width: '100%', marginTop: '1rem' }}>
            {status === 'disconnected'
              ? <WifiOff size={48} color="#f59e0b" />
              : <AlertCircle size={48} color="#ef4444" />}
            <div style={{ textAlign: 'center' }}>
              <h3 style={{ color: status === 'disconnected' ? '#f59e0b' : '#ef4444', fontWeight: 600, fontSize: '1.125rem' }}>
                {status === 'disconnected' ? 'Disconnected' : status === 'auth_failure' ? 'Auth Failed' : 'Startup Error'}
              </h3>
              <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.25rem' }}>
                Please restart the backend server and try again.
              </p>
            </div>
          </div>
        )}

        {/* === LOADING / INITIALIZING === */}
        {isLoading && !showQR && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1.5rem', background: 'rgba(59,130,246,0.05)', border: '1px solid rgba(59,130,246,0.15)', borderRadius: '0.75rem', width: '100%', marginTop: '1rem' }}>
            <Loader2 size={40} color="#60a5fa" style={{ animation: 'spin 1s linear infinite' }} />
            <div style={{ textAlign: 'center' }}>
              <h3 style={{ color: '#60a5fa', fontWeight: 600, fontSize: '1.125rem' }}>
                {status === 'loading' ? 'Loading WhatsApp Web…' : 'Starting up…'}
              </h3>
              <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.25rem' }}>
                Launching the headless browser. This takes ~10–20 seconds.
              </p>
            </div>
          </div>
        )}

        {/* Setup Instructions */}
        {!isConnected && (
          <div style={{ marginTop: '1.5rem', width: '100%', borderTop: '1px solid #1f2937', paddingTop: '1rem' }}>
            <p style={{ color: '#475569', fontSize: '0.75rem', marginBottom: '0.5rem', fontWeight: 500 }}>Setup checklist:</p>
            <ol style={{ color: '#475569', fontSize: '0.75rem', paddingLeft: '1rem', lineHeight: 2, margin: 0 }}>
              <li>Backend running: <code style={{ color: '#4ade80' }}>node server.js</code></li>
              <li>Wait ~10–20s for Puppeteer to start</li>
              <li>Scan the QR code with your phone's WhatsApp</li>
            </ol>
          </div>
        )}
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
