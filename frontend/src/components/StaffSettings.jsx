import React, { useState, useEffect } from 'react';
import { Users, Plus, X, Phone, ShieldCheck, Save, Loader2 } from 'lucide-react';

export default function StaffSettings({ colors: C }) {
  const [staff, setStaff] = useState([]);
  const [newNumber, setNewNumber] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchStaff();
  }, []);

  const fetchStaff = async () => {
    try {
      const r = await fetch('http://localhost:3001/api/staff');
      const data = await r.json();
      setStaff(data.staff || []);
    } catch (e) {
      console.error('Failed to fetch staff');
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = () => {
    const clean = newNumber.replace(/\D/g, '');
    if (!clean) return;
    if (staff.includes(clean)) return;
    setStaff([...staff, clean]);
    setNewNumber('');
  };

  const handleRemove = (num) => {
    setStaff(staff.filter(s => s !== num));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await fetch('http://localhost:3001/api/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staff })
      });
      alert('Staff list updated successfully! Agents will now be identified in chats.');
    } catch (e) {
      alert('Failed to save staff list');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0b141a' }}>
        <Loader2 size={32} className="animate-spin" color="#00a884" />
      </div>
    );
  }

  return (
    <div style={{ flex: 1, background: '#0b141a', color: '#e9edef', padding: '2rem', overflowY: 'auto' }}>
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
          <ShieldCheck size={28} color="#00a884" />
          <h1 style={{ fontSize: '1.5rem', fontWeight: 600, margin: 0 }}>Staff Management</h1>
        </div>
        <p style={{ color: '#8696a0', fontSize: '0.9375rem', marginBottom: '2rem' }}>
          Define your staff phone numbers (with country code). Messages from these people in groups will be identified as "Agent" replies for tracking.
        </p>

        <div style={{ background: '#111b21', borderRadius: '0.75rem', padding: '1.5rem', border: `1px solid ${C.border}`, marginBottom: '2rem' }}>
          <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
            <div style={{ flex: 1, position: 'relative' }}>
              <Phone size={18} color="#8696a0" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input 
                value={newNumber}
                onChange={e => setNewNumber(e.target.value)}
                placeholder="Enter phone number (e.g. 919876543210)"
                onKeyDown={e => e.key === 'Enter' && handleAdd()}
                style={{ width: '100%', padding: '12px 12px 12px 40px', background: '#2a3942', border: 'none', borderRadius: '0.5rem', color: '#fff', fontSize: '0.9375rem', outline: 'none' }}
              />
            </div>
            <button 
              onClick={handleAdd}
              style={{ background: '#00a884', border: 'none', padding: '0 1.5rem', borderRadius: '0.5rem', color: '#111b21', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Plus size={20} /> Add
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {staff.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: '#8696a0', fontSize: '0.875rem', border: '1px dashed #2a3942', borderRadius: '0.5rem' }}>
                No staff members added yet.
              </div>
            ) : (
              staff.map(num => (
                <div key={num} style={{ background: '#202c33', padding: '0.75rem 1rem', borderRadius: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: 32, height: 32, background: '#00a884', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#111b21', fontWeight: 600 }}>
                      <Users size={16} />
                    </div>
                    <span style={{ fontWeight: 500 }}>{num}</span>
                  </div>
                  <button 
                    onClick={() => handleRemove(num)}
                    style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', padding: '0.25rem' }}
                  >
                    <X size={20} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button 
            onClick={handleSave}
            disabled={saving}
            style={{ 
              background: '#00a884', color: '#111b21', border: 'none', padding: '0.75rem 2rem', borderRadius: '0.5rem', 
              fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.75rem',
              opacity: saving ? 0.7 : 1
            }}
          >
            {saving ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
            {saving ? 'Saving...' : 'Save Staff List'}
          </button>
        </div>
      </div>
    </div>
  );
}
