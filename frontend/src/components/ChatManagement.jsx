import React, { useState } from 'react';
import { MessageSquare, Bot, User, Clock, Search, Archive, ArchiveRestore, Check, CheckCheck } from 'lucide-react';

const COLORS = {
  panel: '#1e293b', lighter: '#334155', border: '#1f2937',
  muted: '#94a3b8', text: '#f8fafc', primary: '#4ade80', dark: '#0f172a'
};

const categoryStyle = {
  sales:   { bg: 'rgba(139,92,246,0.12)', color: '#a78bfa', border: 'rgba(139,92,246,0.3)' },
  support: { bg: 'rgba(59,130,246,0.12)', color: '#60a5fa', border: 'rgba(59,130,246,0.3)' },
  urgent:  { bg: 'rgba(239,68,68,0.12)',  color: '#f87171', border: 'rgba(239,68,68,0.3)' },
  inquiry: { bg: 'rgba(245,158,11,0.12)', color: '#fbbf24', border: 'rgba(245,158,11,0.3)' },
  other:   { bg: 'rgba(107,114,128,0.12)',color: '#9ca3af', border: 'rgba(107,114,128,0.3)' },
};

function CategoryBadge({ category }) {
  const key = (category || '').toLowerCase();
  const style = categoryStyle[key] || categoryStyle.other;
  const label = category ? (category.charAt(0).toUpperCase() + category.slice(1).toLowerCase()) : 'Other';
  return (
    <span style={{ padding: '0.2rem 0.65rem', borderRadius: '9999px', fontSize: '0.7rem', fontWeight: 600, background: style.bg, color: style.color, border: `1px solid ${style.border}` }}>
      {label}
    </span>
  );
}

function StatusIcon({ status }) {
  if (status === 3) return <CheckCheck size={13} color="#60a5fa" />;
  if (status === 2) return <CheckCheck size={13} color="#6b7280" />;
  if (status === 1) return <Check size={13} color="#6b7280" />;
  return <Clock size={12} color="#4b5563" />;
}

function formatTime(iso) {
  try { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}

export default function ChatManagement({ chats, toggleArchive }) {
  const [search, setSearch] = useState('');
  const [viewArchived, setViewArchived] = useState(false);

  const filtered = (chats || []).filter(c => {
    const q = search.toLowerCase();
    const match = !q || (c.from || '').toLowerCase().includes(q) || (c.body || '').toLowerCase().includes(q);
    return match && (viewArchived ? c.archived : !c.archived);
  });

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: COLORS.panel, borderRadius: '1rem', border: `1px solid ${COLORS.border}`, overflow: 'hidden', boxShadow: '0 10px 40px rgba(0,0,0,0.4)' }}>

      {/* Toolbar */}
      <div style={{ padding: '0.875rem 1rem', borderBottom: `1px solid ${COLORS.border}`, background: 'rgba(0,0,0,0.2)', display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        {/* Active / Archived tabs */}
        <div style={{ display: 'flex', background: '#0f172a', borderRadius: '0.625rem', padding: '0.25rem', gap: '0.25rem' }}>
          {[false, true].map(archived => (
            <button key={String(archived)} onClick={() => setViewArchived(archived)} style={{
              padding: '0.375rem 0.875rem', borderRadius: '0.5rem', border: 'none', cursor: 'pointer',
              fontSize: '0.8125rem', fontWeight: 500, transition: 'all 0.15s',
              background: viewArchived === archived ? (archived ? '#334155' : 'rgba(74,222,128,0.12)') : 'transparent',
              color: viewArchived === archived ? (archived ? COLORS.text : COLORS.primary) : COLORS.muted,
            }}>
              {archived ? 'Archived' : 'Active'}
            </button>
          ))}
        </div>

        {/* Search */}
        <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
          <Search size={14} color="#475569" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search messages…"
            style={{
              width: '100%', paddingLeft: '2.25rem', paddingRight: '0.75rem', paddingTop: '0.5rem', paddingBottom: '0.5rem',
              background: '#0f172a', border: `1px solid ${COLORS.border}`, borderRadius: '0.625rem',
              color: COLORS.text, fontSize: '0.8125rem', outline: 'none', boxSizing: 'border-box',
            }}
          />
        </div>
      </div>

      {/* List */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {filtered.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, color: COLORS.muted, paddingTop: '3rem', gap: '0.75rem' }}>
            <MessageSquare size={48} color="#334155" />
            <p style={{ margin: 0, fontSize: '1rem' }}>{viewArchived ? 'No archived messages' : 'No active messages yet'}</p>
            {search && <p style={{ margin: 0, fontSize: '0.8125rem', color: '#475569' }}>Try adjusting your search</p>}
          </div>
        ) : filtered.map(chat => (
          <div key={chat.id} style={{
            background: chat.archived ? 'rgba(0,0,0,0.2)' : 'rgba(51,65,85,0.35)',
            border: `1px solid ${chat.archived ? '#1f2937' : '#334155'}`,
            borderRadius: '0.875rem', padding: '1rem',
            opacity: chat.archived ? 0.75 : 1, transition: 'all 0.2s',
          }}>
            {/* Row 1: User + Category + Archive btn */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.625rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                <div style={{ background: '#334155', padding: '0.5rem', borderRadius: '9999px', display: 'flex' }}>
                  <User size={14} color="#94a3b8" />
                </div>
                <div>
                  <div style={{ fontSize: '0.875rem', fontWeight: 500, color: COLORS.text }}>{(chat.from || '').replace('@c.us', '')}</div>
                  <div style={{ fontSize: '0.7rem', color: COLORS.muted, display: 'flex', alignItems: 'center', gap: 3, marginTop: 2 }}>
                    <Clock size={10} /> {formatTime(chat.timestamp)}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CategoryBadge category={chat.category} />
                <button onClick={() => toggleArchive(chat.id)} title={chat.archived ? 'Restore' : 'Archive'} style={{
                  background: 'transparent', border: 'none', cursor: 'pointer', padding: '0.3rem',
                  borderRadius: '0.375rem', color: COLORS.muted, display: 'flex', alignItems: 'center',
                }} onMouseEnter={e => e.currentTarget.style.background = '#334155'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  {chat.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                </button>
              </div>
            </div>

            {/* Row 2: User message */}
            <div style={{ borderLeft: '2px solid #334155', paddingLeft: '0.75rem', marginBottom: '0.625rem' }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#cbd5e1', lineHeight: 1.5 }}>{chat.body}</p>
            </div>

            {/* Row 3: AI Reply */}
            {chat.aiReply && (
              <div style={{ background: 'rgba(74,222,128,0.04)', border: '1px solid rgba(74,222,128,0.15)', borderRadius: '0.625rem', padding: '0.75rem', marginLeft: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.7rem', color: COLORS.primary, fontWeight: 600 }}>
                    <Bot size={12} /> AI Agent Reply
                  </div>
                  <StatusIcon status={chat.status} />
                </div>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#e2e8f0', lineHeight: 1.5 }}>{chat.aiReply}</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
