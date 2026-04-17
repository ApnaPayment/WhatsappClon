import React, { useState, useEffect } from 'react';
import { Radio, Plus, X, Send, Users, Trash2, Pencil, CheckCircle2, Clock, AlertCircle, Search } from 'lucide-react';

const API = '';

const STATUS_META = {
  draft: { color: '#8696a0', bg: '#8696a015', label: 'Draft' },
  sending: { color: '#f59e0b', bg: '#f59e0b15', label: 'Sending…' },
  sent: { color: '#22c55e', bg: '#22c55e15', label: 'Sent' },
  failed: { color: '#ef4444', bg: '#ef444415', label: 'Failed' },
};

function BroadcastModal({ contacts, onSave, onClose, initial }) {
  const [form, setForm] = useState(initial || { title: '', message: '', recipients: [] });
  const [contactSearch, setContactSearch] = useState('');

  const filteredContacts = contacts.filter(c =>
    !contactSearch || (c.name || c.id).toLowerCase().includes(contactSearch.toLowerCase())
  );

  const toggleRecipient = (id) => {
    setForm(p => ({
      ...p,
      recipients: p.recipients.includes(id) ? p.recipients.filter(r => r !== id) : [...p.recipients, id]
    }));
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#202c33', borderRadius: '0.75rem', width: 560, maxHeight: '85vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.5)', border: '1px solid #2a3942', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #2a3942', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600, color: '#e9edef', fontSize: '1rem' }}>{initial?.id ? 'Edit Broadcast' : 'New Broadcast'}</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', display: 'flex', alignItems: 'center' }}><X size={18} /></button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={{ fontSize: '0.75rem', color: '#8696a0', display: 'block', marginBottom: '0.375rem' }}>Broadcast Title</label>
            <input value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Weekend Offer"
              style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.75rem', color: '#8696a0', display: 'block', marginBottom: '0.375rem' }}>Message</label>
            <textarea value={form.message} onChange={e => setForm(p => ({ ...p, message: e.target.value }))} placeholder="Type your broadcast message…" rows={4}
              style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
            <div style={{ fontSize: '0.7rem', color: '#8696a0', marginTop: '0.25rem' }}>{form.message.length} characters</div>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem' }}>
              <label style={{ fontSize: '0.75rem', color: '#8696a0' }}>Recipients ({form.recipients.length} selected)</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button onClick={() => setForm(p => ({ ...p, recipients: contacts.map(c => c.id) }))}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#00a884', fontSize: '0.75rem' }}>Select All</button>
                <button onClick={() => setForm(p => ({ ...p, recipients: [] }))}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', fontSize: '0.75rem' }}>Clear</button>
              </div>
            </div>
            <div style={{ position: 'relative', marginBottom: '0.5rem' }}>
              <Search size={13} color="#8696a0" style={{ position: 'absolute', left: '0.625rem', top: '50%', transform: 'translateY(-50%)' }} />
              <input value={contactSearch} onChange={e => setContactSearch(e.target.value)} placeholder="Search contacts…"
                style={{ width: '100%', paddingLeft: '2rem', padding: '0.375rem 0.75rem 0.375rem 2rem', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8rem', outline: 'none', boxSizing: 'border-box' }} />
            </div>
            <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid #2a3942', borderRadius: '0.5rem' }}>
              {filteredContacts.map((c, i) => (
                <div key={c.id} onClick={() => toggleRecipient(c.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', padding: '0.5rem 0.75rem', cursor: 'pointer', borderBottom: i < filteredContacts.length - 1 ? '1px solid #2a3942' : 'none', background: form.recipients.includes(c.id) ? '#00a88410' : 'transparent' }}
                  onMouseEnter={e => { if (!form.recipients.includes(c.id)) e.currentTarget.style.background = '#2a3942'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = form.recipients.includes(c.id) ? '#00a88410' : 'transparent'; }}>
                  <div style={{ width: 16, height: 16, borderRadius: '0.25rem', border: `2px solid ${form.recipients.includes(c.id) ? '#00a884' : '#374151'}`, background: form.recipients.includes(c.id) ? '#00a884' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {form.recipients.includes(c.id) && <CheckCircle2 size={10} color="#111b21" />}
                  </div>
                  <span style={{ fontSize: '0.8125rem', color: '#e9edef', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.name || c.id.split('@')[0]}
                  </span>
                  {c.isGroup && <span style={{ fontSize: '0.65rem', color: '#8696a0', background: '#2a3942', borderRadius: '0.25rem', padding: '0 0.375rem', flexShrink: 0 }}>Group</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div style={{ padding: '1rem 1.25rem', borderTop: '1px solid #2a3942', display: 'flex', gap: '0.5rem' }}>
          <button onClick={() => onSave(form, false)} disabled={!form.title || !form.message}
            style={{ flex: 1, background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', padding: '0.625rem', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 500 }}>
            Save Draft
          </button>
          <button onClick={() => onSave(form, true)} disabled={!form.title || !form.message || form.recipients.length === 0}
            style={{ flex: 1, background: form.recipients.length > 0 ? '#00a884' : '#2a3942', border: 'none', borderRadius: '0.5rem', color: form.recipients.length > 0 ? '#111b21' : '#8696a0', padding: '0.625rem', cursor: form.recipients.length > 0 ? 'pointer' : 'not-allowed', fontSize: '0.875rem', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.375rem' }}>
            <Send size={15} /> Send to {form.recipients.length}
          </button>
          <button onClick={onClose} style={{ background: '#374151', border: 'none', borderRadius: '0.5rem', color: '#8696a0', padding: '0.625rem 1rem', cursor: 'pointer', fontSize: '0.875rem' }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

export default function BroadcastPane({ contacts }) {
  const [broadcasts, setBroadcasts] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editingBroadcast, setEditingBroadcast] = useState(null);
  const [sending, setSending] = useState(null);

  const load = () => fetch(`${API}/api/broadcasts`).then(r => r.json()).then(setBroadcasts).catch(() => {});
  useEffect(() => { load(); }, []);

  const save = async (form, sendNow) => {
    let broadcast;
    if (editingBroadcast?.id) {
      const res = await fetch(`${API}/api/broadcasts/${editingBroadcast.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      broadcast = await res.json();
    } else {
      const res = await fetch(`${API}/api/broadcasts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      broadcast = await res.json();
    }
    setShowModal(false);
    setEditingBroadcast(null);
    load();

    if (sendNow && broadcast.id) {
      setSending(broadcast.id);
      await fetch(`${API}/api/broadcasts/${broadcast.id}/send`, { method: 'POST' });
      setSending(null);
      load();
    }
  };

  const sendBroadcast = async (id) => {
    setSending(id);
    await fetch(`${API}/api/broadcasts/${id}/send`, { method: 'POST' });
    setSending(null);
    load();
  };

  const remove = async (id) => {
    if (!window.confirm('Delete this broadcast?')) return;
    await fetch(`${API}/api/broadcasts/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#0b141a' }}>
      {/* Header */}
      <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #2a3942', background: '#202c33', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Radio size={20} color="#00a884" />
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#e9edef' }}>Broadcast Messages</h2>
        </div>
        <button onClick={() => { setEditingBroadcast(null); setShowModal(true); }}
          style={{ background: '#00a884', border: 'none', borderRadius: '0.5rem', color: '#111b21', padding: '0.5rem 1rem', fontSize: '0.875rem', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
          <Plus size={16} /> New Broadcast
        </button>
      </div>

      {/* Stats bar */}
      {broadcasts.length > 0 && (
        <div style={{ display: 'flex', gap: '1.5rem', padding: '0.75rem 1.5rem', background: '#202c33', borderBottom: '1px solid #2a3942' }}>
          {[
            { label: 'Total', value: broadcasts.length, color: '#8696a0' },
            { label: 'Sent', value: broadcasts.filter(b => b.status === 'sent').length, color: '#22c55e' },
            { label: 'Drafts', value: broadcasts.filter(b => b.status === 'draft').length, color: '#f59e0b' },
            { label: 'Msgs Delivered', value: broadcasts.reduce((a, b) => a + (b.sent_count || 0), 0), color: '#3b82f6' },
          ].map(stat => (
            <div key={stat.label}>
              <div style={{ fontSize: '0.6875rem', color: '#8696a0', marginBottom: '0.125rem' }}>{stat.label}</div>
              <div style={{ fontSize: '1.125rem', fontWeight: 700, color: stat.color }}>{stat.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* List */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '1.25rem 1.5rem' }}>
        {broadcasts.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#8696a0', gap: '0.75rem' }}>
            <Radio size={48} color="#2a3942" />
            <p style={{ margin: 0, fontSize: '1rem', color: '#475569' }}>No broadcasts yet</p>
            <p style={{ margin: 0, fontSize: '0.875rem' }}>Create a broadcast to send messages to multiple contacts at once</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {broadcasts.map(b => {
              const meta = STATUS_META[b.status] || STATUS_META.draft;
              const isSending = sending === b.id;
              return (
                <div key={b.id} style={{ background: '#202c33', borderRadius: '0.75rem', padding: '1.125rem 1.25rem', border: '1px solid #2a3942', display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, color: '#e9edef', marginBottom: '0.25rem' }}>{b.title}</div>
                      <p style={{ margin: 0, fontSize: '0.8125rem', color: '#8696a0', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{b.message}</p>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', marginLeft: '1rem', flexShrink: 0 }}>
                      <span style={{ background: meta.bg, color: meta.color, borderRadius: '9999px', padding: '0.2rem 0.625rem', fontSize: '0.75rem', fontWeight: 600, border: `1px solid ${meta.color}30` }}>
                        {isSending ? 'Sending…' : meta.label}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: '1rem', fontSize: '0.75rem', color: '#8696a0' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Users size={12} /> {Array.isArray(b.recipients) ? b.recipients.length : 0} recipients
                      </span>
                      {b.status === 'sent' && (
                        <>
                          <span style={{ color: '#22c55e', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <CheckCircle2 size={12} /> {b.sent_count} delivered
                          </span>
                          {b.failed_count > 0 && <span style={{ color: '#ef4444', display: 'flex', alignItems: 'center', gap: '0.25rem' }}><AlertCircle size={12} /> {b.failed_count} failed</span>}
                        </>
                      )}
                      {b.sent_at && <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}><Clock size={12} /> {new Date(b.sent_at * 1000).toLocaleString()}</span>}
                    </div>
                    <div style={{ display: 'flex', gap: '0.375rem' }}>
                      {b.status === 'draft' && (
                        <>
                          <button onClick={() => { setEditingBroadcast(b); setShowModal(true); }}
                            style={{ background: '#2a3942', border: 'none', borderRadius: '0.375rem', color: '#8696a0', padding: '0.375rem 0.625rem', cursor: 'pointer', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <Pencil size={12} /> Edit
                          </button>
                          <button onClick={() => sendBroadcast(b.id)} disabled={isSending || !(Array.isArray(b.recipients) ? b.recipients.length : 0)}
                            style={{ background: '#00a884', border: 'none', borderRadius: '0.375rem', color: '#111b21', padding: '0.375rem 0.625rem', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <Send size={12} /> Send
                          </button>
                        </>
                      )}
                      <button onClick={() => remove(b.id)}
                        style={{ background: '#2a3942', border: 'none', borderRadius: '0.375rem', color: '#8696a0', padding: '0.375rem 0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                        onMouseEnter={e => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.background = '#ef444415'; }}
                        onMouseLeave={e => { e.currentTarget.style.color = '#8696a0'; e.currentTarget.style.background = '#2a3942'; }}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showModal && (
        <BroadcastModal
          contacts={contacts}
          initial={editingBroadcast}
          onSave={save}
          onClose={() => { setShowModal(false); setEditingBroadcast(null); }}
        />
      )}
    </div>
  );
}
