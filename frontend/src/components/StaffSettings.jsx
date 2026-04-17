import React, { useState, useEffect } from 'react';
import { Users, Plus, X, Phone, ShieldCheck, Save, Loader2, UserRound, KeyRound, BadgeCheck } from 'lucide-react';

const API = '';

export default function StaffSettings({ colors: C, currentUser }) {
  const [staff, setStaff] = useState([]);
  const [users, setUsers] = useState([]);
  const [newNumber, setNewNumber] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [staffResponse, usersResponse] = await Promise.all([
        fetch(`${API}/api/staff`),
        fetch(`${API}/api/users`),
      ]);
      const staffData = await staffResponse.json();
      const usersData = await usersResponse.json();
      setStaff(staffData.staff || []);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (e) {
      console.error('Failed to fetch staff configuration');
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = () => {
    const clean = newNumber.replace(/\D/g, '');
    if (!clean || staff.includes(clean)) return;
    setStaff([...staff, clean]);
    setNewNumber('');
  };

  const handleRemove = (num) => {
    setStaff(staff.filter((entry) => entry !== num));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await fetch(`${API}/api/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staff })
      });
      alert('Staff list updated successfully.');
    } catch (e) {
      alert('Failed to save staff list');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0b141a' }}>
        <Loader2 size={32} color="#00a884" style={{ animation: 'spin 1s linear infinite' }} />
      </div>
    );
  }

  return (
    <div style={{ flex: 1, background: '#0b141a', color: '#e9edef', padding: '2rem', overflowY: 'auto' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
          <ShieldCheck size={28} color="#00a884" />
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0 }}>Team Administration</h1>
        </div>
        <p style={{ color: '#8696a0', fontSize: '0.9375rem', marginBottom: '1.75rem' }}>
          Multi-user access is enabled. These admin panels are seeded for Tarun, Lalita, and Monika, and their phone numbers can also be tracked as staff identities in WhatsApp group conversations.
        </p>

        {currentUser && (
          <div style={{ marginBottom: '1.5rem', background: 'rgba(0,168,132,0.08)', border: '1px solid rgba(0,168,132,0.18)', borderRadius: '0.9rem', padding: '1rem 1.1rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <BadgeCheck size={20} color="#39cfb0" />
            <div>
              <div style={{ fontSize: '0.78rem', color: '#8fb0bb' }}>Signed in admin</div>
              <div style={{ fontWeight: 700 }}>{currentUser.name} ({currentUser.username})</div>
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
          {users.map((user) => (
            <div key={user.id} style={{ background: 'linear-gradient(180deg, #111b21, #16252d)', borderRadius: '1rem', border: `1px solid ${C.border}`, padding: '1.1rem', boxShadow: '0 10px 30px rgba(0,0,0,0.2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div style={{ width: 42, height: 42, borderRadius: '0.9rem', background: 'rgba(0,168,132,0.14)', color: '#39cfb0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem', fontWeight: 800 }}>
                  {user.name?.slice(0, 1)}
                </div>
                <div style={{ fontSize: '0.7rem', color: '#39cfb0', border: '1px solid rgba(57,207,176,0.28)', padding: '0.25rem 0.55rem', borderRadius: '999px', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{user.role}</div>
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: '0.25rem' }}>{user.name}</div>
              <div style={{ fontSize: '0.82rem', color: '#90a8b3', marginBottom: '0.9rem' }}>{user.phone}</div>
              <div style={{ display: 'grid', gap: '0.45rem', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}><UserRound size={14} color="#89a5b3" /> {user.username}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}><KeyRound size={14} color="#89a5b3" /> Sample password: {user.name}@123</div>
              </div>
            </div>
          ))}
        </div>

        <div style={{ background: '#111b21', borderRadius: '0.9rem', padding: '1.5rem', border: `1px solid ${C.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem' }}>
            <Users size={20} color="#00a884" />
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>Staff Phone Mapping</h2>
          </div>
          <p style={{ margin: '0 0 1.25rem', color: '#8696a0', fontSize: '0.85rem' }}>
            These numbers are treated as internal agents when messages appear inside group conversations.
          </p>

          <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 260, position: 'relative' }}>
              <Phone size={18} color="#8696a0" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                placeholder="Enter phone number (e.g. 919876543210)"
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                style={{ width: '100%', padding: '12px 12px 12px 40px', background: '#2a3942', border: 'none', borderRadius: '0.5rem', color: '#fff', fontSize: '0.9375rem', outline: 'none' }}
              />
            </div>
            <button onClick={handleAdd} style={{ background: '#00a884', border: 'none', padding: '0 1.5rem', borderRadius: '0.5rem', color: '#111b21', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Plus size={20} /> Add
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {staff.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: '#8696a0', fontSize: '0.875rem', border: '1px dashed #2a3942', borderRadius: '0.5rem' }}>
                No staff phone numbers added yet.
              </div>
            ) : (
              staff.map((num) => (
                <div key={num} style={{ background: '#202c33', padding: '0.75rem 1rem', borderRadius: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: 32, height: 32, background: '#00a884', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#111b21', fontWeight: 600 }}>
                      <Users size={16} />
                    </div>
                    <span style={{ fontWeight: 500 }}>{num}</span>
                  </div>
                  <button onClick={() => handleRemove(num)} style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', padding: '0.25rem' }}>
                    <X size={20} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button onClick={handleSave} disabled={saving} style={{ background: '#00a884', color: '#111b21', border: 'none', padding: '0.75rem 2rem', borderRadius: '0.5rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.75rem', opacity: saving ? 0.7 : 1 }}>
              {saving ? <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={20} />}
              {saving ? 'Saving...' : 'Save Staff List'}
            </button>
          </div>
        </div>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
