import React, { useState, useRef, useEffect } from 'react';
import { Search, Users, User, Check, CheckCheck, AlertCircle, Clock, Flag, Pin, Archive, PlusCircle, Tag, X } from 'lucide-react';
import Avatar from './Avatar';

const API = '';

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

function NewChatModal({ onClose, onOpen }) {
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!phone.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/new-chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.trim(), message: message.trim() || undefined })
      });
      const data = await res.json();
      if (data.success) { onOpen(data.chatId); onClose(); }
      else alert('Failed: ' + data.error);
    } catch (e) {
      alert('Error: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#202c33', borderRadius: '0.75rem', width: 380, padding: '1.5rem', border: '1px solid #2a3942', display: 'flex', flexDirection: 'column', gap: '0.75rem', boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600, color: '#e9edef', fontSize: '1rem' }}>New Chat</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', display: 'flex', alignItems: 'center' }}><X size={18} /></button>
        </div>
        <div>
          <label style={{ fontSize: '0.75rem', color: '#8696a0', display: 'block', marginBottom: '0.375rem' }}>Phone Number (with country code)</label>
          <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="e.g. 919876543210" autoFocus
            onKeyDown={e => e.key === 'Enter' && submit()}
            style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', boxSizing: 'border-box' }} />
        </div>
        <div>
          <label style={{ fontSize: '0.75rem', color: '#8696a0', display: 'block', marginBottom: '0.375rem' }}>Opening Message (optional)</label>
          <textarea value={message} onChange={e => setMessage(e.target.value)} placeholder="Type a message to send…" rows={2}
            style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', resize: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }} />
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button onClick={submit} disabled={loading || !phone.trim()}
            style={{ flex: 1, background: phone.trim() ? '#00a884' : '#2a3942', border: 'none', borderRadius: '0.5rem', color: phone.trim() ? '#111b21' : '#8696a0', padding: '0.625rem', cursor: phone.trim() ? 'pointer' : 'not-allowed', fontWeight: 600, fontSize: '0.875rem' }}>
            {loading ? 'Opening…' : 'Open Chat'}
          </button>
          <button onClick={onClose} style={{ background: '#374151', border: 'none', borderRadius: '0.5rem', color: '#8696a0', padding: '0.625rem 1rem', cursor: 'pointer', fontSize: '0.875rem' }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

export default function ChatListPane({ contacts, selectedId, onSelect, onLoadMore, pagination, waStatus, colors: C }) {
  const [search, setSearch] = useState('');
  const [ticketMap, setTicketMap] = useState({});
  const [labelMap, setLabelMap] = useState({}); // { [chatId]: label[] }
  const [allLabels, setAllLabels] = useState([]);
  const [pinnedIds, setPinnedIds] = useState([]);
  const [archivedIds, setArchivedIds] = useState([]);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'unread' | 'groups' | 'archived' | label_id
  const [showNewChat, setShowNewChat] = useState(false);
  const [contextMenu, setContextMenu] = useState(null); // { chatId, x, y }
  const listRef = useRef(null);

  useEffect(() => {
    fetch(`${API}/api/labels`).then(r => r.json()).then(setAllLabels).catch(() => {});
    fetch(`${API}/api/chats/pinned-ids`).then(r => r.json()).then(setPinnedIds).catch(() => {});
    fetch(`${API}/api/chats/archived-ids`).then(r => r.json()).then(setArchivedIds).catch(() => {});
  }, []);

  useEffect(() => {
    if (contacts.length > 0) {
      contacts.forEach(c => {
        if (!ticketMap[c.id]) {
          fetch(`${API}/api/chats/${encodeURIComponent(c.id)}/ticket`)
            .then(r => r.json())
            .then(t => setTicketMap(prev => ({ ...prev, [c.id]: t })))
            .catch(() => {});
        }
        if (!labelMap[c.id]) {
          fetch(`${API}/api/chats/${encodeURIComponent(c.id)}/labels`)
            .then(r => r.json())
            .then(ls => setLabelMap(prev => ({ ...prev, [c.id]: ls })))
            .catch(() => {});
        }
      });
    }
  }, [contacts]);

  // Close context menu on outside click
  useEffect(() => {
    const close = () => setContextMenu(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  const handleScroll = () => {
    if (!listRef.current || !pagination.hasMore) return;
    const { scrollTop, scrollHeight, clientHeight } = listRef.current;
    if (scrollHeight - scrollTop <= clientHeight + 50) onLoadMore();
  };

  const togglePin = async (chatId, e) => {
    e.stopPropagation();
    const isPinned = pinnedIds.includes(chatId);
    await fetch(`${API}/api/chats/${encodeURIComponent(chatId)}/pin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pinned: !isPinned }) });
    setPinnedIds(isPinned ? pinnedIds.filter(id => id !== chatId) : [...pinnedIds, chatId]);
    setContextMenu(null);
  };

  const toggleArchive = async (chatId, e) => {
    e && e.stopPropagation();
    const isArchived = archivedIds.includes(chatId);
    await fetch(`${API}/api/chats/${encodeURIComponent(chatId)}/archive`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ archived: !isArchived }) });
    setArchivedIds(isArchived ? archivedIds.filter(id => id !== chatId) : [...archivedIds, chatId]);
    setContextMenu(null);
  };

  const handleContextMenu = (e, chatId) => {
    e.preventDefault();
    setContextMenu({ chatId, x: e.clientX, y: e.clientY });
  };

  const isReady = waStatus === 'ready' || waStatus === 'authenticated';
  const unreadCount = contacts.filter(c => c.unreadCount > 0).length;

  // Filter and sort
  let filtered = contacts.filter(c => {
    if (search) return (c.name || '').toLowerCase().includes(search.toLowerCase()) || c.id.includes(search);
    if (activeTab === 'archived') return archivedIds.includes(c.id);
    if (archivedIds.includes(c.id)) return false; // hide archived from normal tabs
    if (activeTab === 'unread') return c.unreadCount > 0;
    if (activeTab === 'groups') return c.isGroup;
    if (typeof activeTab === 'number') return (labelMap[c.id] || []).some(l => l.id === activeTab);
    return true; // 'all'
  });

  // Sort: pinned first, then by timestamp
  filtered = [...filtered].sort((a, b) => {
    const aPin = pinnedIds.includes(a.id) ? 1 : 0;
    const bPin = pinnedIds.includes(b.id) ? 1 : 0;
    if (bPin !== aPin) return bPin - aPin;
    return (b.timestamp || 0) - (a.timestamp || 0);
  });

  const TABS = [
    { key: 'all', label: 'All' },
    { key: 'unread', label: `Unread${unreadCount > 0 ? ` (${unreadCount})` : ''}` },
    { key: 'groups', label: 'Groups' },
    ...allLabels.map(l => ({ key: l.id, label: l.name, color: l.color })),
    { key: 'archived', label: `Archived${archivedIds.length > 0 ? ` (${archivedIds.length})` : ''}` },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Top bar: Search + New Chat */}
      <div style={{ padding: '0.625rem 0.75rem 0', borderBottom: `1px solid ${C.border}` }}>
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={15} color="#8696a0" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search ${pagination.total || ''} chats`}
              style={{ width: '100%', boxSizing: 'border-box', paddingLeft: '2.375rem', paddingRight: '0.75rem', paddingTop: '0.5rem', paddingBottom: '0.5rem', background: '#2a3942', border: 'none', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', outline: 'none' }} />
          </div>
          <button onClick={() => setShowNewChat(true)} title="New Chat" disabled={!isReady}
            style={{ background: isReady ? '#00a88420' : '#2a3942', border: `1px solid ${isReady ? '#00a88440' : 'transparent'}`, borderRadius: '0.5rem', color: isReady ? '#00a884' : '#8696a050', cursor: isReady ? 'pointer' : 'not-allowed', padding: '0 0.625rem', display: 'flex', alignItems: 'center' }}>
            <PlusCircle size={18} />
          </button>
        </div>

        {/* Filter Tabs */}
        <div style={{ display: 'flex', gap: '0.25rem', overflowX: 'auto', paddingBottom: '0.5rem' }}>
          {TABS.map(tab => (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)}
              style={{ flexShrink: 0, background: activeTab === tab.key ? (tab.color ? `${tab.color}20` : '#00a88420') : 'transparent', border: activeTab === tab.key ? `1px solid ${tab.color ? `${tab.color}50` : '#00a88440'}` : '1px solid transparent', borderRadius: '9999px', color: activeTab === tab.key ? (tab.color || '#00a884') : '#8696a0', fontSize: '0.7rem', padding: '0.2rem 0.625rem', cursor: 'pointer', fontWeight: activeTab === tab.key ? 600 : 400, transition: 'all 0.15s', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              {tab.color && <div style={{ width: 7, height: 7, borderRadius: '50%', background: tab.color }} />}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div ref={listRef} onScroll={handleScroll} style={{ flex: 1, overflowY: 'auto' }}>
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
            {activeTab === 'archived' ? 'No archived chats' : activeTab === 'unread' ? 'No unread chats' : 'No chats found'}
          </div>
        ) : (
          <>
            {filtered.map(contact => {
              const isActive = contact.id === selectedId;
              const lastMsg = contact.lastMessage;
              const lastMsgText = lastMsg?.body || '';
              const ticket = ticketMap[contact.id] || { status: 'open', priority: 'med' };
              const chatLabels = labelMap[contact.id] || [];
              const isPinned = pinnedIds.includes(contact.id);
              const isDelayed = !lastMsg?.fromMe && lastMsg?.timestamp && (Math.floor(Date.now()/1000) - lastMsg.timestamp > 900);

              return (
                <div key={contact.id} onClick={() => onSelect(contact.id)} onContextMenu={e => handleContextMenu(e, contact.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', padding: '0.75rem 1rem', background: isActive ? '#2a3942' : isDelayed ? 'rgba(248,113,113,0.03)' : 'transparent', cursor: 'pointer', borderBottom: `1px solid ${C.border}`, borderLeft: isPinned ? '3px solid #00a884' : isDelayed ? '3px solid #f87171' : ticket.priority === 'high' ? '3px solid #fbbf24' : 'none', transition: 'background 0.1s' }}
                  onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#202c33'; }}
                  onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = isDelayed ? 'rgba(248,113,113,0.03)' : 'transparent'; }}>
                  <div style={{ position: 'relative' }}>
                    <Avatar id={contact.id} name={contact.name} size={46} fontSize="0.9375rem" />
                    {isPinned && <div style={{ position: 'absolute', bottom: -2, right: -2, background: '#00a884', borderRadius: '50%', width: 14, height: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Pin size={8} color="#111b21" /></div>}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.2rem' }}>
                      <span style={{ fontWeight: 500, fontSize: '0.9375rem', color: '#e9edef', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 150 }}>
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
                          {lastMsg?.type && lastMsg.type !== 'chat' ? `📎 ${lastMsg.type}` : truncate(lastMsgText, 36)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexShrink: 0 }}>
                        {isDelayed && <Clock size={13} color="#f87171" title="SLA: No response > 15m" />}
                        {ticket.priority === 'high' && <Flag size={13} color="#fbbf24" fill="#fbbf24" />}
                        {contact.unreadCount > 0 && (
                          <span style={{ background: '#00a884', color: '#111b21', borderRadius: '50%', width: 19, height: 19, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.6875rem', fontWeight: 700 }}>
                            {contact.unreadCount > 99 ? '99+' : contact.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                    {/* Label chips */}
                    {chatLabels.length > 0 && (
                      <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.25rem', flexWrap: 'wrap' }}>
                        {chatLabels.slice(0, 3).map(l => (
                          <span key={l.id} style={{ background: `${l.color}20`, color: l.color, borderRadius: '9999px', padding: '0 0.375rem', fontSize: '0.6rem', border: `1px solid ${l.color}40`, lineHeight: '1.6' }}>{l.name}</span>
                        ))}
                        {chatLabels.length > 3 && <span style={{ color: '#8696a0', fontSize: '0.6rem' }}>+{chatLabels.length - 3}</span>}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {pagination.hasMore && activeTab !== 'archived' && (
              <div style={{ padding: '1rem', textAlign: 'center', color: '#8696a0', fontSize: '0.75rem' }}>
                <span style={{ animation: 'pulse 1.5s infinite' }}>Loading more chats…</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <div style={{ position: 'fixed', top: contextMenu.y, left: contextMenu.x, background: '#2a3942', borderRadius: '0.5rem', boxShadow: '0 8px 24px rgba(0,0,0,0.4)', border: '1px solid #374151', zIndex: 2000, overflow: 'hidden', minWidth: 170 }} onClick={e => e.stopPropagation()}>
          {[
            { label: pinnedIds.includes(contextMenu.chatId) ? 'Unpin Chat' : 'Pin Chat', icon: <Pin size={14} />, action: (e) => togglePin(contextMenu.chatId, e) },
            { label: archivedIds.includes(contextMenu.chatId) ? 'Unarchive Chat' : 'Archive Chat', icon: <Archive size={14} />, action: (e) => toggleArchive(contextMenu.chatId, e) },
          ].map(item => (
            <button key={item.label} onClick={item.action}
              style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', width: '100%', padding: '0.625rem 0.875rem', background: 'none', border: 'none', color: '#e9edef', fontSize: '0.8125rem', cursor: 'pointer', textAlign: 'left' }}
              onMouseEnter={e => e.currentTarget.style.background = '#374151'}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}>
              {item.icon} {item.label}
            </button>
          ))}
        </div>
      )}

      {showNewChat && <NewChatModal onClose={() => setShowNewChat(false)} onOpen={(chatId) => { onSelect(chatId); }} />}
    </div>
  );
}

