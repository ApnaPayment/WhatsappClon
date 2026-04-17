import React, { useState, useEffect } from 'react';
import { Tag, Plus, Trash2, X } from 'lucide-react';

const API = '';
const PRESET_COLORS = ['#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#8b5cf6','#ec4899','#8696a0'];

export default function LabelsPane() {
  const [labels, setLabels] = useState([]);
  const [name, setName] = useState('');
  const [color, setColor] = useState(PRESET_COLORS[5]);
  const [showForm, setShowForm] = useState(false);

  const load = () => fetch(`${API}/api/labels`).then(r => r.json()).then(setLabels).catch(() => {});
  useEffect(() => { load(); }, []);

  const add = async () => {
    if (!name.trim()) return;
    await fetch(`${API}/api/labels`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), color }) });
    setName('');
    setShowForm(false);
    load();
  };

  const remove = async (id) => {
    if (!window.confirm('Delete this label? It will be removed from all chats.')) return;
    await fetch(`${API}/api/labels/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#0b141a', color: '#e9edef' }}>
      {/* Header */}
      <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #2a3942', background: '#202c33', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Tag size={20} color="#00a884" />
          <div>
            <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#e9edef' }}>Labels</h2>
            <div style={{ fontSize: '0.7rem', color: '#8696a0', marginTop: '1px' }}>Organize chats with color-coded labels</div>
          </div>
          <span style={{ background: '#2a3942', color: '#8696a0', borderRadius: '9999px', padding: '0.125rem 0.625rem', fontSize: '0.75rem' }}>{labels.length}</span>
        </div>
        <button onClick={() => setShowForm(f => !f)}
          style={{ background: showForm ? '#00a88420' : '#00a884', border: showForm ? '1px solid #00a88440' : 'none', borderRadius: '0.5rem', color: showForm ? '#00a884' : '#111b21', padding: '0.5rem 1rem', fontSize: '0.875rem', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
          <Plus size={16} /> {showForm ? 'Cancel' : 'New Label'}
        </button>
      </div>

      {/* Inline create form */}
      {showForm && (
        <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #2a3942', background: '#202c33' }}>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', maxWidth: 680 }}>
            <input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); if (e.key === 'Escape') setShowForm(false); }}
              placeholder="Label name…" autoFocus
              style={{ flex: 1, background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none' }} />
            <div style={{ display: 'flex', gap: '0.375rem', alignItems: 'center' }}>
              {PRESET_COLORS.map(c => (
                <button key={c} onClick={() => setColor(c)}
                  style={{ width: 24, height: 24, borderRadius: '50%', background: c, border: color === c ? '3px solid #fff' : '2px solid transparent', cursor: 'pointer', outline: 'none', padding: 0, flexShrink: 0, transition: 'transform 0.1s', transform: color === c ? 'scale(1.2)' : 'scale(1)' }} />
              ))}
            </div>
            {/* Preview */}
            {name && (
              <span style={{ background: `${color}20`, color, borderRadius: '9999px', padding: '0.25rem 0.75rem', fontSize: '0.8rem', border: `1px solid ${color}40`, whiteSpace: 'nowrap' }}>
                {name}
              </span>
            )}
            <button onClick={add} disabled={!name.trim()}
              style={{ background: name.trim() ? '#00a884' : '#2a3942', border: 'none', borderRadius: '0.5rem', color: name.trim() ? '#111b21' : '#8696a0', padding: '0.5rem 1rem', fontSize: '0.875rem', cursor: name.trim() ? 'pointer' : 'not-allowed', fontWeight: 600, flexShrink: 0 }}>
              Create
            </button>
          </div>
        </div>
      )}

      {/* Labels grid */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '1.25rem 1.5rem' }}>
        {labels.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#8696a0', gap: '0.75rem' }}>
            <Tag size={48} color="#2a3942" />
            <p style={{ margin: 0, fontSize: '1rem', color: '#475569' }}>No labels yet</p>
            <p style={{ margin: 0, fontSize: '0.875rem' }}>Create labels to organize and filter your chats</p>
            <button onClick={() => setShowForm(true)} style={{ marginTop: '0.5rem', background: '#00a884', border: 'none', borderRadius: '0.5rem', color: '#111b21', padding: '0.5rem 1.25rem', fontSize: '0.875rem', cursor: 'pointer', fontWeight: 600 }}>
              Create First Label
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.75rem' }}>
            {labels.map(label => (
              <div key={label.id} style={{ background: '#202c33', borderRadius: '0.75rem', padding: '1rem 1.25rem', border: `1px solid ${label.color}20`, display: 'flex', alignItems: 'center', gap: '0.875rem', transition: 'border-color 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.borderColor = `${label.color}50`}
                onMouseLeave={e => e.currentTarget.style.borderColor = `${label.color}20`}>
                <div style={{ width: 36, height: 36, borderRadius: '50%', background: `${label.color}20`, border: `2px solid ${label.color}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Tag size={16} color={label.color} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#e9edef' }}>{label.name}</div>
                  <div style={{ fontSize: '0.7rem', color: label.color, marginTop: '2px', fontFamily: 'monospace' }}>{label.color}</div>
                </div>
                <button onClick={() => remove(label.id)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a050', padding: '0.375rem', borderRadius: '0.375rem', display: 'flex', alignItems: 'center', transition: 'color 0.15s' }}
                  onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
                  onMouseLeave={e => e.currentTarget.style.color = '#8696a050'}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
