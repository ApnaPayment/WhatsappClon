import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, UserRound, Loader2, Sparkles } from 'lucide-react';

const API = '';

const parseJsonSafely = async (response) => {
  const raw = await response.text();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const buildHttpError = (response, payload, fallback) => {
  if (payload?.error) return payload.error;
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    return 'Backend server is unreachable. Start backend on port 3001 and try again.';
  }
  return `${fallback} (HTTP ${response.status})`;
};

export default function LoginScreen({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [seededAdmins, setSeededAdmins] = useState([]);

  useEffect(() => {
    fetch(`${API}/api/auth/bootstrap`)
      .then(async (response) => {
        const data = await parseJsonSafely(response);
        if (!response.ok) return;
        setSeededAdmins(data?.seededAdmins || []);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await parseJsonSafely(response);
      if (!response.ok) {
        throw new Error(buildHttpError(response, data, 'Login failed'));
      }

      if (!data?.token || !data?.user) {
        throw new Error('Login response was invalid. Please try again.');
      }

      onLogin(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const useExample = (user) => {
    setUsername(user.username);
    setPassword(user.samplePassword);
    setError('');
  };

  return (
    <div style={{ minHeight: '100vh', background: 'radial-gradient(circle at top left, rgba(0,168,132,0.16), transparent 28%), linear-gradient(135deg, #091015 0%, #111b21 45%, #15242c 100%)', color: '#e9edef', display: 'grid', gridTemplateColumns: 'minmax(320px, 420px) minmax(420px, 1fr)', overflow: 'hidden' }} data-login-root="true">
      <div style={{ padding: '3rem', display: 'flex', flexDirection: 'column', justifyContent: 'center', borderRight: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.14)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', marginBottom: '1.5rem' }}>
          <div style={{ width: 52, height: 52, borderRadius: '1rem', background: 'linear-gradient(135deg, #00a884, #3dd9b8)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#111b21' }}>
            <ShieldCheck size={26} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', letterSpacing: '0.18em', textTransform: 'uppercase', color: '#89a5b3' }}>Secure Access</div>
            <div style={{ fontSize: '1.7rem', fontWeight: 800 }}>Multi-User Admin Login</div>
          </div>
        </div>

        <p style={{ margin: '0 0 2rem', color: '#9ab0bb', lineHeight: 1.7, fontSize: '0.95rem' }}>
          Sign in with one of the seeded admin accounts to access the shared WhatsApp CRM workspace.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.76rem', color: '#89a5b3', marginBottom: '0.45rem', textTransform: 'uppercase', letterSpacing: '0.12em' }}>Username</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', background: '#1b2a33', border: '1px solid #2b3d47', borderRadius: '0.9rem', padding: '0.85rem 1rem' }}>
              <UserRound size={18} color="#89a5b3" />
              <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="tarun.admin" autoFocus style={{ flex: 1, background: 'transparent', border: 'none', color: '#e9edef', outline: 'none', fontSize: '0.95rem' }} />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.76rem', color: '#89a5b3', marginBottom: '0.45rem', textTransform: 'uppercase', letterSpacing: '0.12em' }}>Password</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', background: '#1b2a33', border: '1px solid #2b3d47', borderRadius: '0.9rem', padding: '0.85rem 1rem' }}>
              <Lock size={18} color="#89a5b3" />
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Tarun@123" style={{ flex: 1, background: 'transparent', border: 'none', color: '#e9edef', outline: 'none', fontSize: '0.95rem' }} />
            </div>
          </div>

          {error && <div style={{ padding: '0.85rem 1rem', borderRadius: '0.9rem', background: 'rgba(248,113,113,0.12)', border: '1px solid rgba(248,113,113,0.25)', color: '#fca5a5', fontSize: '0.88rem' }}>{error}</div>}

          <button type="submit" disabled={loading || !username || !password} style={{ marginTop: '0.5rem', background: loading ? '#1d6f61' : 'linear-gradient(135deg, #00a884, #22c7a5)', color: '#0d171b', border: 'none', borderRadius: '0.95rem', padding: '0.95rem 1.1rem', fontSize: '0.96rem', fontWeight: 800, cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.55rem' }}>
            {loading ? <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={18} />}
            {loading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>
      </div>

      <div style={{ padding: '3rem', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div style={{ maxWidth: 880, margin: '0 auto', width: '100%' }}>
          <div style={{ marginBottom: '1.25rem', fontSize: '0.85rem', letterSpacing: '0.18em', textTransform: 'uppercase', color: '#89a5b3' }}>Seeded Admin Panels</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            {seededAdmins.map((user) => (
              <button key={user.id} onClick={() => useExample(user)} style={{ textAlign: 'left', background: 'linear-gradient(180deg, rgba(30,44,51,0.96), rgba(19,31,37,0.96))', border: '1px solid rgba(100,132,143,0.22)', borderRadius: '1.1rem', padding: '1.15rem', color: '#e9edef', cursor: 'pointer', boxShadow: '0 20px 50px rgba(0,0,0,0.22)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <div style={{ width: 42, height: 42, borderRadius: '0.9rem', background: 'rgba(0,168,132,0.18)', color: '#39cfb0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '1rem' }}>
                    {user.name?.slice(0, 1)}
                  </div>
                  <span style={{ fontSize: '0.72rem', color: '#37c9aa', padding: '0.28rem 0.55rem', borderRadius: '999px', border: '1px solid rgba(55,201,170,0.28)', background: 'rgba(0,168,132,0.12)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{user.role}</span>
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '0.3rem' }}>{user.name}</div>
                <div style={{ fontSize: '0.84rem', color: '#8fa8b4', marginBottom: '0.85rem' }}>{user.phone}</div>
                <div style={{ display: 'grid', gap: '0.4rem', fontSize: '0.82rem' }}>
                  <div><span style={{ color: '#6f8996' }}>Username:</span> <strong>{user.username}</strong></div>
                  <div><span style={{ color: '#6f8996' }}>Sample password:</span> <strong>{user.samplePassword}</strong></div>
                </div>
                <div style={{ marginTop: '1rem', fontSize: '0.76rem', color: '#37c9aa' }}>Click to auto-fill login form</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } @media (max-width: 980px) { div[data-login-root="true"] { grid-template-columns: 1fr; } }`}</style>
    </div>
  );
}