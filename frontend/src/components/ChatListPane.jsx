import React, { useState, useRef } from 'react';
import { Search, Users, User, Check, CheckCheck, AlertCircle, Clock, Flag } from 'lucide-react';
import Avatar from './Avatar';

function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function truncate(str, n) {
  if (!str) return '';
  return str.length > n ? str.substring(0, n) + '…' : str;
}

function StatusTicks({ ack }) {
  if (!ack) return null;
  const color = ack >= 3 ? '#53bdeb' : '#8696a0';
  if (ack === 1) return <Check size={14} color="#8696a0" style={{ marginRight: 2 }} />;
  if (ack >= 2) return <CheckCheck size={14} color={color} style={{ marginRight: 2 }} />;
  return null;
}

export default function ChatListPane({ contacts, selectedId, onSelect, onLoadMore, pagination, waStatus, colors: C }) {
  const [search, setSearch] = useState('');
  const [ticketMap, setTicketMap] = useState({}); // { [chatId]: { status, priority } }
  const listRef = useRef(null);

  // Fetch ticket data for current contacts
  React.useEffect(() => {
    if (contacts.length > 0) {
      contacts.forEach(c => {
        if (!ticketMap[c.id]) {
          fetch(`http://localhost:3001/api/chats/${encodeURIComponent(c.id)}/ticket`)
            .then(r => r.json())
            .then(t => setTicketMap(prev => ({ ...prev, [c.id]: t })))
            .catch(() => {});
        }
      });
    }
  }, [contacts]);

  const handleScroll = () => {
    if (!listRef.current || !pagination.hasMore) return;
    const { scrollTop, scrollHeight, clientHeight } = listRef.current;
    if (scrollHeight - scrollTop <= clientHeight + 50) {
      onLoadMore();
    }
  };

  const filtered = contacts.filter(c => {
    if (!search) return true;
    return (c.name || '').toLowerCase().includes(search.toLowerCase());
  });

  const isReady = waStatus === 'ready' || waStatus === 'authenticated';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Search bar */}
      <div style={{ padding: '0.625rem 0.75rem', borderBottom: `1px solid ${C.border}` }}>
        <div style={{ position: 'relative' }}>
          <Search size={15} color="#8696a0" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={`Search ${pagination.total ? pagination.total : ''} chats`}
            style={{
              width: '100%', boxSizing: 'border-box',
              paddingLeft: '2.375rem', paddingRight: '0.75rem',
              paddingTop: '0.5rem', paddingBottom: '0.5rem',
              background: '#2a3942', border: 'none', borderRadius: '0.5rem',
              color: '#e9edef', fontSize: '0.875rem', outline: 'none',
            }}
          />
        </div>
      </div>

      {/* List */}
      <div 
        ref={listRef}
        onScroll={handleScroll}
        style={{ flex: 1, overflowY: 'auto' }}
      >
        {!isReady && contacts.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {[1,2,3,4,5,6,7,8,9,10].map(i => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', padding: '0.75rem 1rem', borderBottom: `1px solid ${C.border}` }}>
                <div className="skeleton" style={{ width: 46, height: 46, borderRadius: '50%' }} />
                <div style={{ flex: 1 }}>
                  <div className="skeleton" style={{ width: '40%', height: 14, marginBottom: '0.5rem' }} />
                  <div className="skeleton" style={{ width: '80%', height: 10 }} />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '2rem 1rem', textAlign: 'center', color: '#8696a0', fontSize: '0.875rem' }}>
            No chats found
          </div>
        ) : (
          <>
            {filtered.map(contact => {
              const isActive = contact.id === selectedId;
              const lastMsg = contact.lastMessage;
              const lastMsgText = lastMsg?.body || '';
              const ticket = ticketMap[contact.id] || { status: 'open', priority: 'med' };
              const isDelayed = !lastMsg?.fromMe && lastMsg?.timestamp && (Math.floor(Date.now()/1000) - lastMsg.timestamp > 900); // 15 mins
              const slaColor = isDelayed ? '#f87171' : 'transparent';

              return (
                <div
                  key={contact.id}
                  onClick={() => onSelect(contact.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.875rem',
                    padding: '0.75rem 1rem',
                    background: isActive ? '#2a3942' : (isDelayed ? 'rgba(248,113,113,0.03)' : 'transparent'),
                    cursor: 'pointer', borderBottom: `1px solid ${C.border}`,
                    borderLeft: isDelayed ? '3px solid #f87171' : (ticket.priority === 'high' ? '3px solid #fbbf24' : 'none'),
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#202c33'; }}
                  onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = isDelayed ? 'rgba(248,113,113,0.03)' : 'transparent'; }}
                >
                  {/* Avatar */}
                  <Avatar id={contact.id} name={contact.name} size={46} fontSize="0.9375rem" />

                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.2rem' }}>
                      <span style={{ fontWeight: 500, fontSize: '0.9375rem', color: '#e9edef', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>
                        {contact.name || contact.id.split('@')[0]}
                      </span>
                      <span style={{ fontSize: '0.6875rem', color: contact.unreadCount > 0 ? '#00a884' : '#8696a0', flexShrink: 0 }}>
                        {formatTime(contact.timestamp)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', overflow: 'hidden', flex: 1 }}>
                        {lastMsg?.fromMe && <StatusTicks ack={lastMsg.ack} />}
                        <span style={{ fontSize: '0.8125rem', color: isDelayed ? '#f87171' : '#8696a0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {lastMsg?.type && lastMsg.type !== 'chat'
                            ? `📎 ${lastMsg.type}`
                            : truncate(lastMsgText, 38)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        {isDelayed && <Clock size={14} color="#f87171" title="SLA Violation: No response > 15m" />}
                        {ticket.priority === 'high' && <Flag size={14} color="#fbbf24" fill="#fbbf24" />}
                        {contact.unreadCount > 0 && (
                          <span style={{ background: '#00a884', color: '#111b21', borderRadius: '50%', width: 19, height: 19, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.6875rem', fontWeight: 700, flexShrink: 0 }}>
                            {contact.unreadCount > 99 ? '99+' : contact.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            
            {pagination.hasMore && (
              <div style={{ padding: '1rem', textAlign: 'center', color: '#8696a0', fontSize: '0.75rem' }}>
                <span style={{ animation: 'pulse 1.5s infinite' }}>Loading more chats...</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
