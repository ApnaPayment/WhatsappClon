import React, { useState, useEffect } from 'react';
import { Tag, Plus, X, Check, Pencil, Calendar, CheckCircle2, Users, Shield, ChevronDown, ChevronUp } from 'lucide-react';
import Avatar from './Avatar';

const API = '';

const LABEL_COLORS = ['#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#8b5cf6','#ec4899'];

function Field({ label, value, onEdit, multiline }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value || '');

  useEffect(() => setVal(value || ''), [value]);

  const save = () => {
    onEdit(val);
    setEditing(false);
  };

  return (
    <div style={{ marginBottom: '0.75rem' }}>
      <div style={{ fontSize: '0.6875rem', color: '#8696a0', marginBottom: '0.25rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</div>
      {editing ? (
        <div style={{ display: 'flex', gap: '0.375rem', alignItems: 'flex-start' }}>
          {multiline ? (
            <textarea
              value={val}
              onChange={e => setVal(e.target.value)}
              rows={3}
              autoFocus
              style={{ flex: 1, background: '#2a3942', border: '1px solid #00a884', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', padding: '0.375rem 0.5rem', outline: 'none', resize: 'vertical', fontFamily: 'inherit' }}
            />
          ) : (
            <input
              value={val}
              onChange={e => setVal(e.target.value)}
              autoFocus
              onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }}
              style={{ flex: 1, background: '#2a3942', border: '1px solid #00a884', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', padding: '0.375rem 0.5rem', outline: 'none' }}
            />
          )}
          <button onClick={save} style={{ background: '#00a884', border: 'none', borderRadius: '0.375rem', color: '#111b21', padding: '0.375rem 0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
            <Check size={14} />
          </button>
          <button onClick={() => setEditing(false)} style={{ background: '#2a3942', border: 'none', borderRadius: '0.375rem', color: '#8696a0', padding: '0.375rem 0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
            <X size={14} />
          </button>
        </div>
      ) : (
        <div
          onClick={() => setEditing(true)}
          style={{ fontSize: '0.8125rem', color: val ? '#e9edef' : '#8696a060', cursor: 'pointer', padding: '0.375rem 0.5rem', borderRadius: '0.375rem', background: 'rgba(255,255,255,0.03)', border: '1px solid transparent', minHeight: multiline ? '3rem' : 'auto', whiteSpace: multiline ? 'pre-wrap' : 'normal', transition: 'border-color 0.15s' }}
          onMouseEnter={e => e.currentTarget.style.borderColor = '#2a3942'}
          onMouseLeave={e => e.currentTarget.style.borderColor = 'transparent'}
        >
          {val || `Click to add ${label.toLowerCase()}…`}
          <Pencil size={10} style={{ marginLeft: 6, opacity: 0.4, verticalAlign: 'middle' }} />
        </div>
      )}
    </div>
  );
}

function TagsEditor({ tags, onChange }) {
  const [input, setInput] = useState('');

  const addTag = () => {
    const trimmed = input.trim();
    if (!trimmed || tags.includes(trimmed)) return;
    onChange([...tags, trimmed]);
    setInput('');
  };

  return (
    <div>
      <div style={{ fontSize: '0.6875rem', color: '#8696a0', marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Tags</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem', marginBottom: '0.5rem' }}>
        {tags.map(tag => (
          <span key={tag} style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', background: '#00a88420', color: '#00a884', borderRadius: '9999px', padding: '0.2rem 0.625rem', fontSize: '0.75rem', border: '1px solid #00a88440' }}>
            {tag}
            <button onClick={() => onChange(tags.filter(t => t !== tag))} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', display: 'flex', alignItems: 'center', padding: 0 }}>
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', gap: '0.375rem' }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') addTag(); }}
          placeholder="Add tag…"
          style={{ flex: 1, background: '#2a3942', border: '1px solid #374151', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.75rem', padding: '0.3rem 0.5rem', outline: 'none' }}
        />
        <button onClick={addTag} style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.375rem', color: '#00a884', padding: '0.3rem 0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

function MetaRow({ icon: Icon, label, value }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', padding: '0.35rem 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
        {Icon ? <Icon size={12} color="#8696a0" /> : null}
        <span style={{ fontSize: '0.72rem', color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</span>
      </div>
      <span style={{ fontSize: '0.78rem', color: '#e9edef', textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</span>
    </div>
  );
}

function TaskSection({ chatId, staffList }) {
  const [tasks, setTasks] = useState([]);
  const [adding, setAdding] = useState(false);
  const [newTask, setNewTask] = useState({ title: '', due_date: '', priority: 'med', assigned_to: '' });

  const load = () => {
    fetch(`${API}/api/tasks?chat_id=${encodeURIComponent(chatId)}`).then(r => r.json()).then(setTasks).catch(() => {});
  };

  useEffect(() => { if (chatId) load(); }, [chatId]);

  const add = async () => {
    if (!newTask.title.trim()) return;
    const payload = { ...newTask, chat_id: chatId, due_date: newTask.due_date ? Math.floor(new Date(newTask.due_date).getTime() / 1000) : null };
    await fetch(`${API}/api/tasks`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    setNewTask({ title: '', due_date: '', priority: 'med', assigned_to: '' });
    setAdding(false);
    load();
  };

  const toggleStatus = async (task) => {
    const next = task.status === 'done' ? 'todo' : 'done';
    await fetch(`${API}/api/tasks/${task.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: next }) });
    load();
  };

  const remove = async (id) => {
    await fetch(`${API}/api/tasks/${id}`, { method: 'DELETE' });
    load();
  };

  const priorityColor = { high: '#ef4444', med: '#f97316', low: '#22c55e' };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
        <span style={{ fontSize: '0.6875rem', color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Tasks ({tasks.filter(t => t.status !== 'done').length} open)</span>
        <button onClick={() => setAdding(!adding)} style={{ background: 'none', border: 'none', color: '#00a884', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem' }}>
          <Plus size={13} /> Add
        </button>
      </div>

      {adding && (
        <div style={{ background: '#2a3942', borderRadius: '0.5rem', padding: '0.625rem', marginBottom: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
          <input
            value={newTask.title}
            onChange={e => setNewTask(p => ({ ...p, title: e.target.value }))}
            placeholder="Task title…"
            autoFocus
            style={{ background: '#1a252b', border: '1px solid #374151', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', padding: '0.375rem 0.5rem', outline: 'none' }}
          />
          <div style={{ display: 'flex', gap: '0.375rem' }}>
            <input type="date" value={newTask.due_date} onChange={e => setNewTask(p => ({ ...p, due_date: e.target.value }))}
              style={{ flex: 1, background: '#1a252b', border: '1px solid #374151', borderRadius: '0.375rem', color: '#8696a0', fontSize: '0.75rem', padding: '0.3rem 0.5rem', outline: 'none' }} />
            <select value={newTask.priority} onChange={e => setNewTask(p => ({ ...p, priority: e.target.value }))}
              style={{ background: '#1a252b', border: '1px solid #374151', borderRadius: '0.375rem', color: '#8696a0', fontSize: '0.75rem', padding: '0.3rem 0.5rem', outline: 'none' }}>
              <option value="low">Low</option>
              <option value="med">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '0.375rem' }}>
            <button onClick={add} style={{ flex: 1, background: '#00a884', border: 'none', borderRadius: '0.375rem', color: '#111b21', fontSize: '0.75rem', padding: '0.375rem', cursor: 'pointer', fontWeight: 600 }}>Create Task</button>
            <button onClick={() => setAdding(false)} style={{ background: '#374151', border: 'none', borderRadius: '0.375rem', color: '#8696a0', fontSize: '0.75rem', padding: '0.375rem 0.625rem', cursor: 'pointer' }}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
        {tasks.map(task => (
          <div key={task.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', padding: '0.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: '0.5rem', border: '1px solid #2a3942' }}>
            <button onClick={() => toggleStatus(task)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: task.status === 'done' ? '#00a884' : '#8696a0', padding: '0', marginTop: '1px', flexShrink: 0 }}>
              {task.status === 'done' ? <CheckCircle2 size={16} /> : <div style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid #8696a0' }} />}
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '0.8125rem', color: task.status === 'done' ? '#8696a0' : '#e9edef', textDecoration: task.status === 'done' ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{task.title}</div>
              {task.due_date && (
                <div style={{ fontSize: '0.6875rem', color: task.due_date * 1000 < Date.now() && task.status !== 'done' ? '#ef4444' : '#8696a0', display: 'flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.125rem' }}>
                  <Calendar size={10} />
                  {new Date(task.due_date * 1000).toLocaleDateString()}
                </div>
              )}
            </div>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: priorityColor[task.priority] || '#8696a0', flexShrink: 0, marginTop: 5 }} />
            <button onClick={() => remove(task.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a050', padding: 0, display: 'flex', alignItems: 'center' }}
              onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
              onMouseLeave={e => e.currentTarget.style.color = '#8696a050'}>
              <X size={13} />
            </button>
          </div>
        ))}
        {tasks.length === 0 && !adding && (
          <div style={{ fontSize: '0.75rem', color: '#8696a0', textAlign: 'center', padding: '0.75rem 0' }}>No tasks yet</div>
        )}
      </div>
    </div>
  );
}

function DealSection({ chatId }) {
  const [deals, setDeals] = useState([]);
  const [adding, setAdding] = useState(false);
  const [newDeal, setNewDeal] = useState({ title: '', value: '', stage: 'lead' });

  const STAGES = ['lead', 'qualified', 'proposal', 'negotiation', 'won', 'lost'];
  const stageColors = { lead: '#8b5cf6', qualified: '#3b82f6', proposal: '#f59e0b', negotiation: '#f97316', won: '#22c55e', lost: '#6b7280' };

  const load = () => {
    fetch(`${API}/api/deals?chat_id=${encodeURIComponent(chatId)}`).then(r => r.json()).then(setDeals).catch(() => {});
  };

  useEffect(() => { if (chatId) load(); }, [chatId]);

  const add = async () => {
    if (!newDeal.title.trim()) return;
    await fetch(`${API}/api/deals`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...newDeal, chat_id: chatId, value: parseFloat(newDeal.value) || 0 }) });
    setNewDeal({ title: '', value: '', stage: 'lead' });
    setAdding(false);
    load();
  };

  const changeStage = async (deal, stage) => {
    await fetch(`${API}/api/deals/${deal.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stage }) });
    load();
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
        <span style={{ fontSize: '0.6875rem', color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Deals ({deals.length})</span>
        <button onClick={() => setAdding(!adding)} style={{ background: 'none', border: 'none', color: '#00a884', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem' }}>
          <Plus size={13} /> Add
        </button>
      </div>

      {adding && (
        <div style={{ background: '#2a3942', borderRadius: '0.5rem', padding: '0.625rem', marginBottom: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
          <input value={newDeal.title} onChange={e => setNewDeal(p => ({ ...p, title: e.target.value }))} placeholder="Deal title…" autoFocus
            style={{ background: '#1a252b', border: '1px solid #374151', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', padding: '0.375rem 0.5rem', outline: 'none' }} />
          <div style={{ display: 'flex', gap: '0.375rem' }}>
            <input type="number" value={newDeal.value} onChange={e => setNewDeal(p => ({ ...p, value: e.target.value }))} placeholder="Value (₹)"
              style={{ flex: 1, background: '#1a252b', border: '1px solid #374151', borderRadius: '0.375rem', color: '#8696a0', fontSize: '0.75rem', padding: '0.3rem 0.5rem', outline: 'none' }} />
            <select value={newDeal.stage} onChange={e => setNewDeal(p => ({ ...p, stage: e.target.value }))}
              style={{ flex: 1, background: '#1a252b', border: '1px solid #374151', borderRadius: '0.375rem', color: '#8696a0', fontSize: '0.75rem', padding: '0.3rem 0.5rem', outline: 'none' }}>
              {STAGES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: '0.375rem' }}>
            <button onClick={add} style={{ flex: 1, background: '#00a884', border: 'none', borderRadius: '0.375rem', color: '#111b21', fontSize: '0.75rem', padding: '0.375rem', cursor: 'pointer', fontWeight: 600 }}>Create Deal</button>
            <button onClick={() => setAdding(false)} style={{ background: '#374151', border: 'none', borderRadius: '0.375rem', color: '#8696a0', fontSize: '0.75rem', padding: '0.375rem 0.625rem', cursor: 'pointer' }}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
        {deals.map(deal => (
          <div key={deal.id} style={{ padding: '0.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: '0.5rem', border: `1px solid ${stageColors[deal.stage] || '#2a3942'}30` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.375rem' }}>
              <span style={{ fontSize: '0.8125rem', color: '#e9edef', fontWeight: 500 }}>{deal.title}</span>
              {deal.value > 0 && <span style={{ fontSize: '0.75rem', color: '#22c55e', fontWeight: 600 }}>₹{deal.value.toLocaleString()}</span>}
            </div>
            <select value={deal.stage} onChange={e => changeStage(deal, e.target.value)}
              style={{ background: `${stageColors[deal.stage] || '#8696a0'}20`, border: `1px solid ${stageColors[deal.stage] || '#8696a0'}40`, borderRadius: '9999px', color: stageColors[deal.stage] || '#8696a0', fontSize: '0.7rem', padding: '0.125rem 0.5rem', outline: 'none', cursor: 'pointer', fontWeight: 600 }}>
              {STAGES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
            </select>
          </div>
        ))}
        {deals.length === 0 && !adding && <div style={{ fontSize: '0.75rem', color: '#8696a0', textAlign: 'center', padding: '0.75rem 0' }}>No deals yet</div>}
      </div>
    </div>
  );
}

export default function CustomerProfile({ contact, onClose, staffList = [], chatMetadata = null }) {
  const [activeTab, setActiveTab] = useState('profile');
  const [profile, setProfile] = useState({});
  const [labels, setLabels] = useState([]);
  const [allLabels, setAllLabels] = useState([]);
  const [remarks, setRemarks] = useState([]);
  const [newRemark, setNewRemark] = useState('');
  const [showLabelPicker, setShowLabelPicker] = useState(false);
  const [groupMeta, setGroupMeta] = useState(chatMetadata);
  const [groupExpanded, setGroupExpanded] = useState(true);

  useEffect(() => {
    if (!contact) return;
    fetch(`${API}/api/contacts/${encodeURIComponent(contact.id)}`).then(r => r.json()).then(setProfile).catch(() => {});
    fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/labels`).then(r => r.json()).then(setLabels).catch(() => {});
    fetch(`${API}/api/labels`).then(r => r.json()).then(setAllLabels).catch(() => {});
    fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/remarks`).then(r => r.json()).then(setRemarks).catch(() => {});
  }, [contact?.id]);

  useEffect(() => {
    setGroupMeta(chatMetadata || null);
  }, [chatMetadata, contact?.id]);

  useEffect(() => {
    if (!contact?.id || !contact.isGroup || chatMetadata) return;
    fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/metadata`).then(r => r.json()).then(setGroupMeta).catch(() => {});
  }, [contact?.id, contact?.isGroup, chatMetadata]);

  useEffect(() => {
    setGroupExpanded(true);
  }, [contact?.id]);

  if (!contact) return null;

  const saveField = async (field, value) => {
    const updated = { ...profile, [field]: value };
    setProfile(updated);
    await fetch(`${API}/api/contacts/${encodeURIComponent(contact.id)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated)
    });
  };

  const toggleLabel = async (labelId) => {
    const has = labels.some(l => l.id === labelId);
    await fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/labels`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ labelId, active: !has })
    });
    setLabels(has ? labels.filter(l => l.id !== labelId) : [...labels, allLabels.find(l => l.id === labelId)].filter(Boolean));
  };

  const addRemark = async () => {
    if (!newRemark.trim()) return;
    await fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/remarks`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: newRemark, author: 'Agent' })
    }).catch(() => {});
    setNewRemark('');
    fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/remarks`).then(r => r.json()).then(setRemarks).catch(() => {});
  };

  const tags = Array.isArray(profile.tags) ? profile.tags : (profile.tags ? JSON.parse(profile.tags) : []);
  const participantCount = groupMeta?.participants?.length || 0;
  const adminCount = groupMeta?.participants?.filter(p => p.isAdmin || p.isSuperAdmin)?.length || 0;
  const groupShortId = contact?.id ? String(contact.id).split('@')[0] : '';
  const participantPreview = (groupMeta?.participants || []).slice(0, 5);
  const hiddenParticipants = Math.max(participantCount - participantPreview.length, 0);

  const TABS = [
    { id: 'profile', label: 'Profile' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'deals', label: 'Deals' },
    { id: 'notes', label: 'Notes' },
  ];

  return (
    <div style={{ width: 320, background: '#202c33', borderLeft: '1px solid #2a3942', display: 'flex', flexDirection: 'column', overflow: 'hidden', flexShrink: 0 }}>
      {/* Header */}
      <div style={{ padding: '1rem', borderBottom: '1px solid #2a3942', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.625rem', background: '#1a252b', position: 'relative' }}>
        <button onClick={onClose} style={{ position: 'absolute', top: '0.5rem', right: '0.75rem', background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', display: 'flex', alignItems: 'center' }}>
          <X size={18} />
        </button>
        <Avatar id={contact.id} name={contact.name} size={56} fontSize="1rem" />
        <div style={{ textAlign: 'center', width: '100%', padding: '0 1.6rem' }}>
          <div style={{ fontWeight: 600, color: '#e9edef', fontSize: '0.9375rem', lineHeight: 1.35, wordBreak: 'break-word', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{contact.name || contact.id?.split('@')[0]}</div>
          {profile.company && <div style={{ fontSize: '0.75rem', color: '#8696a0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{profile.company}</div>}
        </div>

        {/* Labels */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', justifyContent: 'center', position: 'relative', maxWidth: '100%' }}>
          {labels.map(l => (
            <span key={l.id} style={{ background: `${l.color}25`, color: l.color, borderRadius: '9999px', padding: '0.15rem 0.5rem', fontSize: '0.7rem', border: `1px solid ${l.color}50`, fontWeight: 500 }}>
              {l.name}
            </span>
          ))}
          <button onClick={() => setShowLabelPicker(!showLabelPicker)} style={{ background: '#2a3942', border: 'none', borderRadius: '9999px', color: '#8696a0', fontSize: '0.7rem', padding: '0.15rem 0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
            <Tag size={10} /> Labels
          </button>
          {showLabelPicker && (
            <div style={{ position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)', background: '#2a3942', borderRadius: '0.5rem', padding: '0.5rem', zIndex: 100, boxShadow: '0 4px 20px rgba(0,0,0,0.5)', minWidth: 160, marginTop: '0.25rem', border: '1px solid #374151' }}>
              {allLabels.length === 0 && <div style={{ fontSize: '0.75rem', color: '#8696a0', padding: '0.25rem 0' }}>No labels yet. Create from Labels manager.</div>}
              {allLabels.map(l => (
                <div key={l.id} onClick={() => toggleLabel(l.id)} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.375rem 0.5rem', cursor: 'pointer', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#374151'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: l.color, flexShrink: 0 }} />
                  {l.name}
                  {labels.some(lb => lb.id === l.id) && <Check size={12} color="#00a884" style={{ marginLeft: 'auto' }} />}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid #2a3942', background: '#1a252b' }}>
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            style={{ flex: 1, background: 'none', border: 'none', borderBottom: activeTab === tab.id ? '2px solid #00a884' : '2px solid transparent', color: activeTab === tab.id ? '#00a884' : '#8696a0', fontSize: '0.75rem', padding: '0.625rem 0.25rem', cursor: 'pointer', fontWeight: activeTab === tab.id ? 600 : 400, transition: 'color 0.15s' }}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '1rem' }}>
        {activeTab === 'profile' && (
          <div>
            {contact.isGroup && (
              <div style={{ marginBottom: '0.75rem', padding: '0.625rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #2a3942', background: 'rgba(255,255,255,0.03)' }}>
                <button
                  onClick={() => setGroupExpanded(v => !v)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', background: 'transparent', border: 'none', padding: 0, marginBottom: groupExpanded ? '0.375rem' : 0, cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Users size={14} color="#00a884" />
                    <span style={{ fontSize: '0.72rem', color: '#00a884', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600 }}>Group Details</span>
                  </div>
                  {groupExpanded ? <ChevronUp size={14} color="#8696a0" /> : <ChevronDown size={14} color="#8696a0" />}
                </button>
                {groupExpanded && (
                  <>
                    <MetaRow icon={Users} label="Participants" value={`${participantCount} members`} />
                    <MetaRow icon={Shield} label="Admins" value={`${adminCount}`} />
                    <MetaRow label="Group ID" value={groupShortId || 'Unavailable'} />

                    {participantPreview.length > 0 && (
                      <div style={{ marginTop: '0.45rem', paddingTop: '0.45rem', borderTop: '1px solid #2a3942' }}>
                        <div style={{ fontSize: '0.72rem', color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.35rem' }}>Members Preview</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                          {participantPreview.map(p => {
                            const rawId = String(p?.id || '');
                            const handle = rawId.split('@')[0] || 'Unknown';
                            const isAdmin = !!(p?.isAdmin || p?.isSuperAdmin);
                            return (
                              <div key={rawId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                                <span style={{ fontSize: '0.77rem', color: '#d1d7db', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{handle}</span>
                                {isAdmin ? <span style={{ fontSize: '0.66rem', color: '#00a884', border: '1px solid #00a88460', borderRadius: '9999px', padding: '0.05rem 0.35rem', flexShrink: 0 }}>Admin</span> : null}
                              </div>
                            );
                          })}
                        </div>
                        {hiddenParticipants > 0 && (
                          <div style={{ fontSize: '0.72rem', color: '#8696a0', marginTop: '0.28rem' }}>+{hiddenParticipants} more members</div>
                        )}
                      </div>
                    )}

                    {groupMeta?.description ? (
                      <div style={{ marginTop: '0.45rem', paddingTop: '0.45rem', borderTop: '1px solid #2a3942' }}>
                        <div style={{ fontSize: '0.72rem', color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.25rem' }}>Description</div>
                        <div style={{ fontSize: '0.78rem', color: '#d1d7db', lineHeight: 1.45, wordBreak: 'break-word' }}>{groupMeta.description}</div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            )}
            <Field label="Company" value={profile.company} onEdit={v => saveField('company', v)} />
            <Field label="Email" value={profile.email} onEdit={v => saveField('email', v)} />
            <Field label="Phone" value={profile.phone} onEdit={v => saveField('phone', v)} />
            <div style={{ marginBottom: '0.75rem' }}>
              <TagsEditor tags={tags} onChange={t => saveField('tags', t)} />
            </div>
            <div style={{ borderTop: '1px solid #2a3942', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
              <Field label="Notes" value={profile.notes} onEdit={v => saveField('notes', v)} multiline />
            </div>
          </div>
        )}

        {activeTab === 'tasks' && (
          <TaskSection chatId={contact.id} staffList={staffList} />
        )}

        {activeTab === 'deals' && (
          <DealSection chatId={contact.id} />
        )}

        {activeTab === 'notes' && (
          <div>
            <div style={{ fontSize: '0.6875rem', color: '#8696a0', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Internal Remarks</div>
            <div style={{ display: 'flex', gap: '0.375rem', marginBottom: '0.75rem' }}>
              <input
                value={newRemark}
                onChange={e => setNewRemark(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') addRemark(); }}
                placeholder="Add a remark…"
                style={{ flex: 1, background: '#2a3942', border: '1px solid #374151', borderRadius: '0.375rem', color: '#e9edef', fontSize: '0.8125rem', padding: '0.375rem 0.5rem', outline: 'none' }}
              />
              <button onClick={addRemark} style={{ background: '#00a884', border: 'none', borderRadius: '0.375rem', color: '#111b21', padding: '0.375rem 0.625rem', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                <Check size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {remarks.map(r => (
                <div key={r.id} style={{ background: 'rgba(255,255,255,0.03)', borderRadius: '0.5rem', padding: '0.5rem 0.625rem', border: '1px solid #2a3942' }}>
                  <div style={{ fontSize: '0.8125rem', color: '#e9edef', marginBottom: '0.25rem' }}>{r.text}</div>
                  <div style={{ fontSize: '0.6875rem', color: '#8696a0' }}>{r.author} · {new Date(r.created_at * 1000).toLocaleString()}</div>
                  {r.msg_body && <div style={{ fontSize: '0.6875rem', color: '#8696a060', marginTop: '0.25rem', borderTop: '1px solid #2a3942', paddingTop: '0.25rem' }}>On: "{r.msg_body.substring(0, 60)}…"</div>}
                </div>
              ))}
              {remarks.length === 0 && <div style={{ fontSize: '0.75rem', color: '#8696a0', textAlign: 'center', padding: '0.75rem 0' }}>No remarks yet</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
