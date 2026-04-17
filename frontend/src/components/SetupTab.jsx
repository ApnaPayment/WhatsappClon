import React from 'react';
import { QRCode } from 'react-qr-code';
import { Smartphone, Loader2, CheckCircle2, AlertCircle, WifiOff, ShieldCheck, LogOut } from 'lucide-react';

export default function SetupTab({ qrCode, status, currentUser, onWhatsAppLogout, chatSyncProgress }) {
  const showQR = qrCode && status === 'qr_ready';
  const isConnected = status === 'authenticated' || status === 'ready';
  const isError = status === 'auth_failure' || status === 'error' || status === 'disconnected';
  const isLoading = status === 'initializing' || status === 'loading';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100%', padding: '2rem' }}>
      <div style={{ background: '#1e293b', borderRadius: '1.25rem', border: '1px solid #1f2937', maxWidth: '480px', width: '100%', padding: '2.5rem', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.6)' }}>
        <div style={{ padding: '1rem', background: '#0f172a', borderRadius: '9999px', marginBottom: '1.5rem' }}>
          <Smartphone size={40} color="#4ade80" />
        </div>

        <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem', color: '#f8fafc' }}>
          Connect WhatsApp
        </h2>

        {currentUser && (
          <div style={{ width: '100%', background: 'rgba(0,168,132,0.08)', border: '1px solid rgba(0,168,132,0.18)', borderRadius: '0.9rem', padding: '0.9rem 1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.875rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <ShieldCheck size={18} color="#34d3b0" />
              <div>
                <div style={{ fontSize: '0.82rem', color: '#8cb0be' }}>Signed in as</div>
                <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#f8fafc' }}>{currentUser.name} ({currentUser.username})</div>
              </div>
            </div>
            {isConnected && (
              <button onClick={onWhatsAppLogout} style={{ background: 'rgba(248,113,113,0.12)', border: '1px solid rgba(248,113,113,0.22)', borderRadius: '0.75rem', color: '#fca5a5', padding: '0.55rem 0.75rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.8rem' }}>
                <LogOut size={15} />
                Reset WA
              </button>
            )}
          </div>
        )}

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

        {(chatSyncProgress?.active || chatSyncProgress?.progress > 0) && (
          <div style={{ width: '100%', marginTop: '1rem', padding: '1rem 1.1rem', background: 'rgba(14,165,233,0.06)', border: '1px solid rgba(14,165,233,0.16)', borderRadius: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
              <div>
                <div style={{ color: '#e2e8f0', fontSize: '0.9rem', fontWeight: 700 }}>Chat Sync Progress</div>
                <div style={{ color: '#94a3b8', fontSize: '0.78rem', marginTop: '0.15rem' }}>{chatSyncProgress?.label || 'Syncing chats from WhatsApp...'}</div>
              </div>
              <div style={{ color: '#38bdf8', fontSize: '1rem', fontWeight: 800 }}>{chatSyncProgress?.progress || 0}%</div>
            </div>
            <div style={{ height: 8, background: 'rgba(255,255,255,0.08)', borderRadius: '9999px', overflow: 'hidden' }}>
              <div style={{ width: `${chatSyncProgress?.progress || 0}%`, height: '100%', background: 'linear-gradient(90deg, #0ea5e9, #22c55e)', transition: 'width 180ms ease' }} />
            </div>
            {chatSyncProgress?.total > 0 && (
              <div style={{ color: '#8cb0be', fontSize: '0.76rem', marginTop: '0.45rem' }}>
                {chatSyncProgress.processed} / {chatSyncProgress.total}
              </div>
            )}
          </div>
        )}

        {isError && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1.5rem', background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '0.75rem', width: '100%', marginTop: '1rem' }}>
            {status === 'disconnected' ? <WifiOff size={48} color="#f59e0b" /> : <AlertCircle size={48} color="#ef4444" />}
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
