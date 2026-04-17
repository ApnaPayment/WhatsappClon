import React, { useState, useEffect, useRef } from 'react';
import { Search, Zap, X, ChevronRight, Plus, Pencil, Trash2, Check } from 'lucide-react';

const API = '';

export default function QuickRepliesModal({ onSelect, onClose }) {
  const [templates, setTemplates] = useState([]);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ title: '', body: '', shortcut: '', category: 'general' });
  const searchRef = useRef(null);

  useEffect(() => {
    fetch(`${API}/api/quick-replies`).then(r => r.json()).then(setTemplates).catch(() => {});
    setTimeout(() => searchRef.current?.focus(), 50);
  }, []);

  const filtered = templates.filter(t =>
    !search || t.title.toLowerCase().includes(search.toLowerCase()) ||
    t.body.toLowerCase().includes(search.toLowerCase()) ||
    (t.shortcut && t.shortcut.toLowerCase().includes(search.toLowerCase()))
  );

  const grouped = filtered.reduce((acc, t) => {
    const cat = t.category || 'general';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(t);
    return acc;
  }, {});

  const save = async () => {
    if (!form.title || !form.body) return;
    if (editing) {
      await fetch(`${API}/api/quick-replies/${editing.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    } else {
      await fetch(`${API}/api/quick-replies`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    }
    fetch(`${API}/api/quick-replies`).then(r => r.json()).then(setTemplates);
    setForm({ title: '', body: '', shortcut: '', category: 'general' });
    setAdding(false);
    setEditing(null);
  };

  const remove = async (id) => {
    await fetch(`${API}/api/quick-replies/${id}`, { method: 'DELETE' });
    setTemplates(prev => prev.filter(t => t.id !== id));
  };

  const startEdit = (t) => {
    setEditing(t);
    setForm({ title: t.title, body: t.body, shortcut: t.shortcut || '', category: t.category || 'general' });
    setAdding(true);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#202c33', borderRadius: '0.75rem', width: 480, maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.5)', border: '1px solid #2a3942', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #2a3942', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Zap size={18} color="#00a884" />
            <span style={{ fontWeight: 600, color: '#e9edef' }}>Quick Replies</span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button onClick={() => { setAdding(!adding); setEditing(null); setForm({ title: '', body: '', shortcut: '', category: 'general' }); }}
              style={{ background: '#00a88420', border: '1px solid #00a88440', borderRadius: '0.5rem', color: '#00a884', padding: '0.375rem 0.75rem', fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.375rem', fontWeight: 600 }}>
              <Plus size={14} /> New
            </button>
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', display: 'flex', alignItems: 'center' }}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Add/Edit Form */}
        {adding && (
          <div style={{ padding: '0.875rem 1.25rem', borderBottom: '1px solid #2a3942', background: '#1a252b', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Title (e.g. Greeting)"
                style={{ flex: 1, background: '#2a3942', border: '1px solid #374151', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', padding: '0.4rem 0.625rem', outline: 'none' }} />
              <input value={form.shortcut} onChange={e => setForm(p => ({ ...p, shortcut: e.target.value }))} placeholder="/shortcut"
                style={{ width: 110, background: '#2a3942', border: '1px solid #374151', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', padding: '0.4rem 0.625rem', outline: 'none' }} />
            </div>
            <textarea value={form.body} onChange={e => setForm(p => ({ ...p, body: e.target.value }))} placeholder="Message body…" rows={3}
              style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', padding: '0.4rem 0.625rem', outline: 'none', resize: 'vertical', fontFamily: 'inherit' }} />
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}
                style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.375rem', color: '#8696a0', fontSize: '0.8rem', padding: '0.35rem 0.5rem', outline: 'none' }}>
                {['general','sales','support','inquiry','follow-up'].map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
              </select>
              <button onClick={save} style={{ flex: 1, background: '#00a884', border: 'none', borderRadius: '0.375rem', color: '#111b21', fontSize: '0.8rem', padding: '0.4rem', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.375rem' }}>
                <Check size={14} /> {editing ? 'Update' : 'Save Template'}
              </button>
              <button onClick={() => { setAdding(false); setEditing(null); }} style={{ background: '#374151', border: 'none', borderRadius: '0.375rem', color: '#8696a0', fontSize: '0.8rem', padding: '0.4rem 0.625rem', cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        )}

        {/* Search */}
        <div style={{ padding: '0.625rem 1rem', borderBottom: '1px solid #2a3942' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} color="#8696a0" style={{ position: 'absolute', left: '0.625rem', top: '50%', transform: 'translateY(-50%)' }} />
            <input ref={searchRef} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search templates…"
              style={{ width: '100%', paddingLeft: '2rem', paddingRight: '0.75rem', paddingTop: '0.4rem', paddingBottom: '0.4rem', background: '#2a3942', border: 'none', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', outline: 'none', boxSizing: 'border-box' }} />
          </div>
        </div>

        {/* List */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {Object.keys(grouped).length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#8696a0', fontSize: '0.875rem' }}>
              {templates.length === 0 ? 'No templates yet. Create one above.' : 'No results'}
            </div>
          ) : (
            Object.entries(grouped).map(([cat, items]) => (
              <div key={cat}>
                <div style={{ padding: '0.375rem 1rem', fontSize: '0.6875rem', color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.5px', background: '#1a252b', borderBottom: '1px solid #2a3942', borderTop: '1px solid #2a3942' }}>
                  {cat}
                </div>
                {items.map(t => (
                  <div key={t.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', padding: '0.75rem 1rem', borderBottom: '1px solid #2a3942', cursor: 'pointer', transition: 'background 0.1s' }}
                    onClick={() => onSelect(t.body)}
                    onMouseEnter={e => e.currentTarget.style.background = '#2a3942'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                        <span style={{ fontWeight: 600, color: '#e9edef', fontSize: '0.875rem' }}>{t.title}</span>
                        {t.shortcut && <span style={{ background: '#2a394280', color: '#8696a0', borderRadius: '0.25rem', padding: '0 0.375rem', fontSize: '0.7rem', border: '1px solid #374151' }}>{t.shortcut}</span>}
                      </div>
                      <p style={{ margin: 0, fontSize: '0.8125rem', color: '#8696a0', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{t.body}</p>
                    </div>
                    <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                      <button onClick={() => startEdit(t)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', padding: '0.25rem', borderRadius: '0.25rem', display: 'flex', alignItems: 'center' }}
                        onMouseEnter={e => e.currentTarget.style.color = '#e9edef'}
                        onMouseLeave={e => e.currentTarget.style.color = '#8696a0'}>
                        <Pencil size={13} />
                      </button>
                      <button onClick={() => remove(t.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', padding: '0.25rem', borderRadius: '0.25rem', display: 'flex', alignItems: 'center' }}
                        onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
                        onMouseLeave={e => e.currentTarget.style.color = '#8696a0'}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <ChevronRight size={16} color="#8696a040" />
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
