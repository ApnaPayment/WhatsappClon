import React, { useEffect, useRef, useState } from 'react';
import { User, Bot, Check, CheckCheck, Loader2, Image, FileText, Mic, Send, Info, X, Users, Calendar, Search, MessageSquareCode, StickyNote, AlertCircle, Clock, Zap, UserCircle2, MoreVertical, Archive, Pin, RefreshCw, Volume2, SmilePlus, Trash2, Pencil, Star, StarOff, Eye } from 'lucide-react';
import Avatar from './Avatar';
import QuickRepliesModal from './QuickRepliesModal';
import CustomerProfile from './CustomerProfile';

const API = '';

function formatMsgTime(ts) {
  if (!ts) return '';
  return new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function MessageStatusTicks({ ack, fromMe }) {
  if (!fromMe) return null;
  const color = ack >= 3 ? '#53bdeb' : '#8696a0';
  if (ack === 0) return null;
  if (ack === 1) return <Check size={11} color="#8696a0" style={{ marginBottom: -1 }} />;
  if (ack >= 2) return <CheckCheck size={11} color={color} style={{ marginBottom: -1 }} />;
  return null;
}

function QuotedMessage({ quoted }) {
  if (!quoted || (!quoted.body && !quoted.type)) return null;
  return (
    <div style={{ 
      background: 'rgba(0,0,0,0.1)', 
      borderLeft: '4px solid #53bdeb', 
      borderRadius: '4px', 
      padding: '4px 8px', 
      marginBottom: '4px',
      fontSize: '0.75rem',
      color: '#8696a0',
      maxHeight: '60px',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }}>
      <div style={{ fontWeight: 600, color: '#53bdeb', marginBottom: '2px' }}>
        {quoted.participant ? String(quoted.participant).split('@')[0] : 'Reply'}
      </div>
      <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {quoted.body || `[${quoted.type || 'Media'}]`}
      </div>
    </div>
  );
}

function AckIcon({ ack }) {
  if (ack === 3) return <CheckCheck size={13} color="#53bdeb" />;
  if (ack === 2) return <CheckCheck size={13} color="rgba(255,255,255,0.4)" />;
  if (ack === 1) return <Check size={13} color="rgba(255,255,255,0.4)" />;
  return null;
}

// 🔄 Retrying Image component to handle "Not Ready" media
function RetryingImage({ src, alt, style }) {
  const [retries, setRetries] = useState(0);
  const [error, setError] = useState(false);

  const handleError = () => {
    if (retries < 3) {
      setTimeout(() => {
        setRetries(prev => prev + 1);
        setError(false);
      }, 2000);
    } else {
      setError(true);
    }
  };

  if (error) {
    return (
      <div style={{ ...style, background: '#2a3942', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#8696a0', fontSize: '0.75rem', padding: '1rem' }}>
        Failed to load media
      </div>
    );
  }

  return (
    <img 
      src={`${src}${src.includes('?') ? '&' : '?'}retry=${retries}`} 
      alt={alt} 
      style={style} 
      onError={handleError}
    />
  );
}

function RenderMedia({ msg }) {
  const url = `/api/media/${msg.id}`;
  if (msg.type === 'image') {
    return <RetryingImage src={url} alt="media" style={{ maxWidth: 240, maxHeight: 240, borderRadius: 8, cursor: 'pointer', display: 'block' }} />;
  }
  if (msg.type === 'video') return <video src={url} controls style={{ maxWidth: 240, maxHeight: 240, borderRadius: 8, display: 'block' }} />;
  if (msg.type === 'audio' || msg.type === 'ptt') return <audio src={url} controls style={{ maxWidth: 240 }} />;
  return <a href={url} target="_blank" rel="noreferrer" style={{ color: '#53bdeb', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}><FileText size={16}/> Download {msg.type}</a>;
}

const categoryColors = {
  sales: '#a78bfa', support: '#60a5fa', inquiry: '#fbbf24', urgent: '#f87171', other: '#9ca3af'
};

export default function ConversationPane({ contact, messages, aiData, draft, onDraftChange, onSend, onRefreshMessages, onLoadOlderMessages, messageMeta, colors: C }) {
  const [showInfo, setShowInfo] = useState(false);
  const [showProfile, setShowProfile] = useState(false); // Customer CRM profile
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [showRemarks, setShowRemarks] = useState(false);
  const [ticket, setTicket] = useState({ status: 'open', priority: 'med' });
  const [allRemarks, setAllRemarks] = useState([]);
  const [metadata, setMetadata] = useState(null);
  const [showSearch, setShowSearch] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [selectedMsgId, setSelectedMsgId] = useState(null);
  const [newRemark, setNewRemark] = useState('');
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [messageMenu, setMessageMenu] = useState(null);
  const messagesEndRef = useRef(null);
  const chatContainerRef = useRef(null);
  const previousScrollHeightRef = useRef(0);
  const fileInputRef = useRef(null);

  const filteredMessages = messages?.filter(m => 
    !chatSearch || (m.body || '').toLowerCase().includes(chatSearch.toLowerCase())
  );

  // 📜 SMART AUTO-SCROLL: Scroll to bottom when messages change
  useEffect(() => {
    if (messages && chatContainerRef.current) {
      const isAtBottom = chatContainerRef.current.scrollHeight - chatContainerRef.current.scrollTop <= chatContainerRef.current.clientHeight + 150;
      if (isAtBottom) {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [messages]);

  useEffect(() => {
    const container = chatContainerRef.current;
    if (!container || !messageMeta?.loading) return;
    previousScrollHeightRef.current = container.scrollHeight;
  }, [messageMeta?.loading]);

  useEffect(() => {
    const container = chatContainerRef.current;
    if (!container) return;
    if (!messageMeta?.loading && previousScrollHeightRef.current > 0) {
      const delta = container.scrollHeight - previousScrollHeightRef.current;
      if (delta > 0 && messageMeta?.initialized) {
        container.scrollTop = container.scrollTop + delta;
      }
      previousScrollHeightRef.current = 0;
    }
  }, [messages, messageMeta?.loading, messageMeta?.initialized]);

  const handleMessageScroll = () => {
    if (!contact?.id || !chatContainerRef.current) return;
    const atTop = chatContainerRef.current.scrollTop <= 80;
    if (atTop && messageMeta?.hasMoreOlder && !messageMeta?.loading) {
      onLoadOlderMessages?.(contact.id);
    }
  };

  useEffect(() => {
    if (contact) {
      fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/metadata`).then(r => r.json()).then(setMetadata).catch(() => {});
      fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/ticket`).then(r => r.json()).then(setTicket).catch(() => {});
      fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/remarks`).then(r => r.json()).then(setAllRemarks).catch(() => {});
    }
  }, [contact]);

  useEffect(() => {
    const closeMenus = () => {
      setChatMenuOpen(false);
      setMessageMenu(null);
    };
    document.addEventListener('click', closeMenus);
    return () => document.removeEventListener('click', closeMenus);
  }, []);

  const updateTicketData = async (updates) => {
    const newTicket = { ...ticket, ...updates };
    setTicket(newTicket);
    await fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/ticket`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newTicket)
    });
  };

  const handleAddRemark = async () => {
    if (!newRemark.trim() || !selectedMsgId) return;
    await fetch(`${API}/api/messages/${selectedMsgId}/remarks`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: newRemark, author: 'Agent' })
    });
    setNewRemark('');
    setSelectedMsgId(null);
    const r = await fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/remarks`);
    setAllRemarks(await r.json());
  };

  const refreshMetadata = async () => {
    if (!contact?.id) return;
    const [metadataRes, remarksRes] = await Promise.all([
      fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/metadata`).then(r => r.json()).catch(() => null),
      fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/remarks`).then(r => r.json()).catch(() => null),
    ]);
    if (metadataRes) setMetadata(metadataRes);
    if (remarksRes) setAllRemarks(remarksRes);
  };

  const runChatAction = async (action, payload = {}) => {
    if (!contact?.id) return;
    setChatMenuOpen(false);
    await fetch(`${API}/api/chats/${encodeURIComponent(contact.id)}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload })
    });
    await refreshMetadata();
    onRefreshMessages?.(contact.id);
  };

  const runMessageAction = async (msg, action) => {
    setMessageMenu(null);
    if (!msg?.id) return;

    const payload = { action };
    if (action === 'react') {
      const reaction = window.prompt('Reaction emoji', '👍');
      if (!reaction) return;
      payload.reaction = reaction;
    }
    if (action === 'edit') {
      const body = window.prompt('Edit message', msg.body || '');
      if (body === null) return;
      payload.body = body;
    }
    if (action === 'forward') {
      const toChatId = window.prompt('Forward to chat ID');
      if (!toChatId) return;
      payload.toChatId = toChatId;
    }
    if (action === 'deleteEveryone') {
      payload.action = 'delete';
      payload.forEveryone = true;
    }
    if (action === 'deleteMe') {
      payload.action = 'delete';
      payload.forEveryone = false;
    }

    await fetch(`${API}/api/messages/${encodeURIComponent(msg.id)}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    onRefreshMessages?.(contact.id);
  };

  const CHAT_ACTIONS = [
    { key: 'syncHistory', label: 'Refresh History', icon: <RefreshCw size={14} /> },
    { key: 'sendSeen', label: 'Mark Seen', icon: <Eye size={14} /> },
    { key: 'markUnread', label: 'Mark Unread', icon: <MessageSquareCode size={14} /> },
    { key: metadata?.muted ? 'unmute' : 'mute', label: metadata?.muted ? 'Unmute Chat' : 'Mute Chat (1h)', icon: <Volume2 size={14} />, payload: metadata?.muted ? {} : { minutes: 60 } },
    { key: metadata?.pinned ? 'unpin' : 'pin', label: metadata?.pinned ? 'Unpin Chat' : 'Pin Chat', icon: <Pin size={14} /> },
    { key: metadata?.archived ? 'unarchive' : 'archive', label: metadata?.archived ? 'Unarchive Chat' : 'Archive Chat', icon: <Archive size={14} /> },
  ];

  // Auto-fill draft with latest AI suggestion if currently empty
  useEffect(() => {
    const latestAi = aiData && aiData[0];
    if (latestAi && latestAi.aiReply && !draft) {
      onDraftChange(latestAi.aiReply);
    }
  }, [aiData, contact]);

  if (!contact) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#0b141a', color: '#8696a0', gap: '1rem' }}>
        <div style={{ fontSize: '4rem' }}>💬</div>
        <div style={{ textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: '1.25rem', fontWeight: 600, color: '#e9edef' }}>WhatsApp AI Manager</p>
          <p style={{ margin: '0.5rem 0 0', fontSize: '0.875rem' }}>Select a chat to start viewing messages</p>
        </div>
      </div>
    );
  }

  const aiLookup = {};
  (aiData || []).forEach(m => { aiLookup[m.body] = m; });

  return (
    <div style={{ height: '100%', display: 'flex', background: '#0b141a', overflow: 'hidden' }}>
      
      {/* Main Conversation Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRight: showInfo ? `1px solid ${C.border}` : 'none' }}>
        
        {/* Header */}
        <div style={{ height: 60, background: C.panel, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 1rem', borderBottom: `1px solid ${C.border}`, flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem' }}>
            <Avatar id={contact.id} name={contact.name} size={40} fontSize="0.875rem" />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: '#e9edef', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{contact.name || contact.id?.split('@')[0]}</div>
                <div style={{ 
                  fontSize: '0.65rem', padding: '1px 6px', borderRadius: '4px', 
                  background: ticket.status === 'resolved' ? '#00a88430' : '#8696a030', 
                  color: ticket.status === 'resolved' ? '#00a884' : '#8696a0',
                  border: `1px solid ${ticket.status === 'resolved' ? '#00a884' : '#8696a0'}`,
                  textTransform: 'uppercase', letterSpacing: '0.5px'
                }}>
                  {ticket.status}
                </div>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#8696a0' }}>{contact.isGroup ? 'Group Chat' : 'Contact'}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', color: '#8696a0', alignItems: 'center' }}>
            {/* Ticketing Status Toggle */}
            <div style={{ display: 'flex', background: '#2a3942', borderRadius: '6px', padding: '2px', marginRight: '8px' }}>
              {['open', 'pending', 'resolved'].map(s => (
                <button 
                  key={s} 
                  onClick={() => updateTicketData({ status: s })}
                  style={{ 
                    border: 'none', background: ticket.status === s ? '#00a884' : 'transparent', 
                    color: ticket.status === s ? '#111b21' : '#8696a0', padding: '2px 8px', fontSize: '0.7rem', 
                    borderRadius: '4px', cursor: 'pointer', fontWeight: 600, textTransform: 'capitalize' 
                  }}
                >
                  {s}
                </button>
              ))}
            </div>

            <select 
              value={ticket.priority} 
              onChange={(e) => updateTicketData({ priority: e.target.value })}
              style={{ background: '#2a3942', border: 'none', color: '#e9edef', fontSize: '0.75rem', padding: '4px', borderRadius: '4px', outline: 'none' }}
            >
              <option value="low">Low Priority</option>
              <option value="med">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>

            <button onClick={() => setShowSearch(!showSearch)} title="Search in chat" style={{ background:'transparent', border:'none', color: showSearch ? '#00a884' : 'inherit', cursor:'pointer', display: 'flex', alignItems: 'center' }}>
              <Search size={20} />
            </button>
            <button onClick={() => setShowRemarks(!showRemarks)} title="Internal Remarks" style={{ background:'transparent', border:'none', color: showRemarks ? '#00a884' : 'inherit', cursor:'pointer', display: 'flex', alignItems: 'center' }}>
              <StickyNote size={20} />
            </button>
            <button onClick={() => { setShowProfile(!showProfile); setShowInfo(false); }} title="Customer Profile (CRM)" style={{ background:'transparent', border:'none', color: showProfile ? '#00a884' : 'inherit', cursor:'pointer', display: 'flex', alignItems: 'center' }}>
              <UserCircle2 size={20} />
            </button>
            <button onClick={() => { setShowInfo(!showInfo); setShowProfile(false); }} style={{ background:'transparent', border:'none', color: showInfo ? '#00a884' : 'inherit', cursor:'pointer', display: 'flex', alignItems: 'center' }}>
              {showInfo ? <X size={20} /> : <Info size={20} />}
            </button>
            <div style={{ position: 'relative' }} onClick={e => e.stopPropagation()}>
              <button onClick={() => setChatMenuOpen(v => !v)} title="Chat actions" style={{ background:'transparent', border:'none', color: chatMenuOpen ? '#00a884' : 'inherit', cursor:'pointer', display: 'flex', alignItems: 'center' }}>
                <MoreVertical size={20} />
              </button>
              {chatMenuOpen && (
                <div style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, minWidth: 190, background: '#2a3942', border: '1px solid #374151', borderRadius: '0.625rem', boxShadow: '0 16px 48px rgba(0,0,0,0.45)', overflow: 'hidden', zIndex: 20 }}>
                  {CHAT_ACTIONS.map(item => (
                    <button key={item.key} onClick={() => runChatAction(item.key, item.payload || {})} style={{ width: '100%', background: 'transparent', border: 'none', color: '#e9edef', fontSize: '0.8125rem', padding: '0.7rem 0.875rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.625rem', textAlign: 'left' }} onMouseEnter={e => e.currentTarget.style.background = '#374151'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                      {item.icon}
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Local Search Bar */}
        {showSearch && (
          <div style={{ background: '#202c33', padding: '10px 16px', borderBottom: `1px solid ${C.border}` }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} color="#8696a0" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input 
                value={chatSearch}
                onChange={e => setChatSearch(e.target.value)}
                placeholder="Search messages..."
                style={{ width: '100%', padding: '8px 12px 8px 36px', background: '#2a3942', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '0.875rem', outline: 'none' }}
                autoFocus
              />
              <X size={14} color="#8696a0" style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', cursor: 'pointer' }} onClick={() => { setChatSearch(''); setShowSearch(false); }} />
            </div>
          </div>
        )}

        {/* Messages */}
        <div 
          ref={chatContainerRef}
          onScroll={handleMessageScroll}
          style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.625rem', backgroundImage: 'radial-gradient(rgba(0,168,132,0.03) 1px, transparent 1px)', backgroundSize: '30px 30px' }}
        >
          {messageMeta?.initialized && messageMeta?.hasMoreOlder && (
            <div style={{ textAlign: 'center', padding: '0.2rem 0 0.35rem' }}>
              <button
                onClick={() => contact?.id && onLoadOlderMessages?.(contact.id)}
                disabled={!!messageMeta?.loading}
                style={{
                  border: '1px solid #3b4a54',
                  background: messageMeta?.loading ? '#1f2d35' : '#24323a',
                  color: messageMeta?.loading ? '#8fa0aa' : '#b8c5cc',
                  borderRadius: '999px',
                  fontSize: '0.72rem',
                  padding: '0.33rem 0.75rem',
                  cursor: messageMeta?.loading ? 'default' : 'pointer'
                }}
              >
                {messageMeta?.loading ? 'Loading older messages...' : 'Load previous messages'}
              </button>
            </div>
          )}

          {messageMeta?.loading && messageMeta?.initialized && (
            <div style={{ textAlign: 'center', color: '#8696a0', fontSize: '0.75rem', padding: '0.35rem 0' }}>
              Loading older messages...
            </div>
          )}
          {!messageMeta?.hasMoreOlder && messageMeta?.initialized && (messages?.length || 0) > 0 && (
            <div style={{ textAlign: 'center', color: '#6b7280', fontSize: '0.7rem', padding: '0.25rem 0 0.35rem' }}>
              Start of conversation
            </div>
          )}
          {messages === null ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {[1,2,3,4,5].map(i => (
                <div key={i} style={{ alignSelf: i % 2 === 0 ? 'flex-end' : 'flex-start', width: '60%' }}>
                   <div className="skeleton" style={{ width: '100%', height: 60, borderRadius: '0.875rem' }} />
                </div>
              ))}
              <div style={{ textAlign: 'center', color: '#8696a0', fontSize: '0.75rem', marginTop: '1rem' }}>
                <span style={{ animation: 'pulse 1.5s infinite' }}>Syncing history from WhatsApp...</span>
              </div>
            </div>
          ) : (!filteredMessages) ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#8696a0' }}>Initializing conversation...</div>
          ) : (filteredMessages.length === 0) ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#8696a0' }}>
              {chatSearch ? 'No messages match your search.' : 'No messages available for this chat yet.'}
            </div>
          ) : (
            filteredMessages.map((msg, idx) => {
              const fromMe = msg.fromMe;
              const isAi = aiData && aiData.some(a => a.id === msg.id);

              return (
                <div key={msg.id || idx} style={{ display: 'flex', flexDirection: 'column', alignItems: fromMe ? 'flex-end' : 'flex-start' }}>
                  <div style={{
                    maxWidth: '85%', padding: '0.4375rem 0.5rem 0.25rem',
                    background: fromMe ? '#005c4b' : '#202c33',
                    borderRadius: fromMe ? '0.5rem 0 0.5rem 0.5rem' : '0 0.5rem 0.5rem 0.5rem',
                    boxShadow: '0 1px 1px rgba(0,0,0,0.2)',
                  }}>
                    <QuotedMessage quoted={msg.quotedMsg} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div style={{ flex: 1 }}>
                        {msg.author && !fromMe && <div style={{ fontSize: '0.65rem', color: '#53bdeb', fontWeight: 600, marginBottom: '2px' }}>{msg.author.split('@')[0]}</div>}
                        {msg.hasMedia && <RenderMedia msg={msg} />}
                        {msg.body && <p style={{ margin: 0, fontSize: '0.875rem', color: '#e9edef', lineHeight: 1.5, wordBreak: 'break-word', marginTop: (msg.hasMedia || msg.quotedMsg) ? '0.375rem' : 0 }}>{msg.body}</p>}
                      </div>
                      <button 
                        onClick={() => { setSelectedMsgId(msg.id); setShowRemarks(true); }}
                        style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.2)', cursor: 'pointer', padding: '0 2px' }}
                      >
                        <MessageSquareCode size={14} />
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setMessageMenu({ x: e.clientX, y: e.clientY, msg }); }}
                        style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.24)', cursor: 'pointer', padding: '0 2px' }}
                      >
                        <MoreVertical size={14} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '3px', marginTop: '2px' }}>
                      {msg.isAgent && <span style={{ fontSize: '0.6rem', color: '#00a884', fontWeight: 700, marginRight: '4px', textTransform: 'uppercase' }}>Agent</span>}
                      <span style={{ fontSize: '0.625rem', color: 'rgba(233,237,239,0.6)' }}>{formatMsgTime(msg.timestamp)}</span>
                      <MessageStatusTicks ack={msg.ack} fromMe={fromMe} />
                    </div>
                  </div>
                  {allRemarks.some(r => r.message_id === msg.id) && (
                    <div style={{ fontSize: '0.7rem', color: '#fbbf24', background: 'rgba(251,191,36,0.1)', padding: '4px 8px', borderRadius: '4px', marginTop: '4px', maxWidth: '80%' }}>
                      📝 {allRemarks.find(r => r.message_id === msg.id).text}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div style={{ minHeight: 62, background: C.panel, padding: '0.375rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexShrink: 0 }}>
          <input 
            type="file" 
            ref={fileInputRef} 
            style={{ display: 'none' }} 
            onChange={async (e) => {
              const file = e.target.files[0];
              if (!file) return;
              const formData = new FormData();
              formData.append('chatId', contact.id);
              formData.append('file', file);
              await fetch('/api/send-media', { method: 'POST', body: formData });
              e.target.value = '';
            }}
          />
          <button 
            title="Attach File"
            onClick={() => fileInputRef.current?.click()}
            style={{ background: 'transparent', border: 'none', color: '#8696a0', padding: '0.5rem', cursor: 'pointer', display: 'flex' }}
          >
            <Image size={24} />
          </button>

          <button
            title="Quick Replies"
            onClick={() => setShowQuickReplies(true)}
            style={{ background: 'transparent', border: 'none', color: '#8696a0', padding: '0.5rem', cursor: 'pointer', display: 'flex' }}
          >
            <Zap size={22} />
          </button>
          
          <div style={{ flex: 1, minHeight: 42, background: '#2a3942', borderRadius: '0.5rem', padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center' }}>
            <textarea 
              value={draft}
              onChange={e => onDraftChange(e.target.value)}
              placeholder="Type a message"
              style={{ flex: 1, border: 'none', background: 'transparent', color: '#e9edef', fontSize: '0.9375rem', outline: 'none', resize: 'none', maxHeight: 150, padding: 0 }}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (draft.trim()) onSend(contact.id, draft);
                }
              }}
            />
          </div>
          
          <button 
            onClick={() => draft.trim() && onSend(contact.id, draft)}
            disabled={!draft.trim()}
            style={{ background: 'transparent', border: 'none', color: draft.trim() ? '#00a884' : '#8696a0', padding: '0.5rem', cursor: 'pointer', display: 'flex' }}
          >
            <Send size={24} />
          </button>
        </div>
      </div>

      {/* Customer CRM Profile Panel */}
      {showProfile && (
        <CustomerProfile contact={contact} chatMetadata={metadata} onClose={() => setShowProfile(false)} />
      )}

      {/* Info Sidebar */}
      {showInfo && (
        <div style={{ width: 300, background: C.sidebar, display: 'flex', flexDirection: 'column', animation: 'slideIn 0.3s ease-out' }}>
          <div style={{ height: 56, display: 'flex', alignItems: 'center', padding: '0 1.25rem', borderBottom: `1px solid ${C.border}`, fontSize: '0.9375rem', fontWeight: 600 }}>
            Chat Info
          </div>
          <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
             <Avatar id={contact.id} name={contact.name} size={150} fontSize="3rem" />
             <div style={{ textAlign: 'center' }}>
               <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{contact.name || contact.id?.split('@')[0]}</div>
               <div style={{ color: '#8696a0', fontSize: '0.875rem' }}>{contact.id}</div>
             </div>
             
             {metadata?.description && (
               <div style={{ width: '100%', padding: '1rem', background: 'rgba(255,255,255,0.03)', borderRadius: '0.75rem' }}>
                 <div style={{ fontSize: '0.75rem', color: '#00a884', fontWeight: 600, marginBottom: '0.5rem' }}>Description</div>
                 <div style={{ fontSize: '0.8125rem', color: '#d1d7db', lineHeight: 1.4 }}>{metadata.description}</div>
               </div>
             )}

             {metadata?.isGroup && (
               <div style={{ width: '100%' }}>
                 <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: '#8696a0', marginBottom: '1rem' }}>
                   <Users size={16} /> {metadata.participants?.length || 0} participants
                 </div>
               </div>
             )}
          </div>
        </div>
      )}
      {/* Internal Remarks Sidebar */}
      {showRemarks && (
        <div style={{ width: 320, background: C.sidebar, display: 'flex', flexDirection: 'column', animation: 'slideIn 0.3s ease-out' }}>
          <div style={{ height: 60, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 1.25rem', borderBottom: `1px solid ${C.border}`, fontSize: '0.9375rem', fontWeight: 600 }}>
            <span>Internal Remarks</span>
            <button onClick={() => setShowRemarks(false)} style={{ background:'transparent', border:'none', color:'inherit', cursor:'pointer' }}><X size={20}/></button>
          </div>
          
          <div style={{ flex: 1, overflowY: 'auto', padding: '1.25rem' }}>
            {selectedMsgId ? (
              <div style={{ marginBottom: '2rem', padding: '1rem', background: '#202c33', borderRadius: '0.75rem' }}>
                <div style={{ fontSize: '0.75rem', color: '#fbbf24', marginBottom: '8px', fontWeight: 600 }}>Adding remark for message:</div>
                <textarea 
                  value={newRemark}
                  onChange={e => setNewRemark(e.target.value)}
                  placeholder="Type internal note here..."
                  style={{ width: '100%', background: '#2a3942', border: 'none', borderRadius: '6px', color: '#fff', fontSize: '0.8125rem', padding: '8px', resize: 'none', height: 80, outline: 'none' }}
                />
                <button 
                  onClick={handleAddRemark}
                  style={{ width: '100%', marginTop: '10px', background: '#fbbf24', color: '#111b21', border: 'none', borderRadius: '6px', padding: '8px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Save Remark
                </button>
              </div>
            ) : (
              <div style={{ padding: '1rem', textAlign: 'center', color: '#8696a0', fontSize: '0.8125rem', marginBottom: '1.5rem', border: '1px dashed #2a3942', borderRadius: '8px' }}>
                Click the 📋 icon on any message to add a specific remark.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: '#8696a0', fontWeight: 600, textTransform: 'uppercase' }}>Recent Remarks</div>
              {allRemarks.length === 0 ? (
                <div style={{ color: '#8696a0', fontSize: '0.8125rem' }}>No remarks yet.</div>
              ) : (
                allRemarks.map(r => (
                  <div key={r.id} style={{ background: '#111b21', borderLeft: '3px solid #fbbf24', padding: '8px 12px', borderRadius: '4px' }}>
                    <div style={{ fontSize: '0.7rem', color: '#fbbf24', marginBottom: '4px' }}>{r.author} • {new Date(r.created_at * 1000).toLocaleString()}</div>
                    <div style={{ fontSize: '0.8125rem', color: '#d1d7db' }}>{r.text}</div>
                    <div style={{ fontSize: '0.65rem', color: '#8696a0', marginTop: '6px', fontStyle: 'italic' }}>Re: "{r.msg_body?.substring(0, 30)}..."</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {messageMenu && (
        <div style={{ position: 'fixed', top: messageMenu.y, left: messageMenu.x, minWidth: 180, background: '#2a3942', border: '1px solid #374151', borderRadius: '0.625rem', boxShadow: '0 16px 48px rgba(0,0,0,0.45)', overflow: 'hidden', zIndex: 50 }} onClick={e => e.stopPropagation()}>
          {[
            { key: 'react', label: 'React', icon: <SmilePlus size={14} /> },
            ...(messageMenu.msg.fromMe ? [{ key: 'edit', label: 'Edit', icon: <Pencil size={14} /> }] : []),
            { key: messageMenu.msg.isStarred ? 'unstar' : 'star', label: messageMenu.msg.isStarred ? 'Unstar' : 'Star', icon: messageMenu.msg.isStarred ? <StarOff size={14} /> : <Star size={14} /> },
            { key: 'forward', label: 'Forward', icon: <RefreshCw size={14} /> },
            { key: 'deleteMe', label: 'Delete for me', icon: <Trash2 size={14} /> },
            ...(messageMenu.msg.fromMe ? [{ key: 'deleteEveryone', label: 'Delete for everyone', icon: <Trash2 size={14} /> }] : []),
          ].map(item => (
            <button key={item.key} onClick={() => runMessageAction(messageMenu.msg, item.key)} style={{ width: '100%', background: 'transparent', border: 'none', color: '#e9edef', fontSize: '0.8125rem', padding: '0.7rem 0.875rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.625rem', textAlign: 'left' }} onMouseEnter={e => e.currentTarget.style.background = '#374151'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes slideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
      `}</style>

      {showQuickReplies && (
        <QuickRepliesModal
          onSelect={(body) => { onDraftChange(body); setShowQuickReplies(false); }}
          onClose={() => setShowQuickReplies(false)}
        />
      )}
    </div>
  );
}
