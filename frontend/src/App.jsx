import React, { useEffect, useState, useRef } from 'react';
import { io } from 'socket.io-client';
import { Settings, Activity, Wifi, WifiOff, MessageSquare, LogOut, Loader2, Users } from 'lucide-react';

import ChatListPane from './components/ChatListPane';
import ConversationPane from './components/ConversationPane';
import AnalyticsPane from './components/AnalyticsPane';
import SetupTab from './components/SetupTab';
import StaffSettings from './components/StaffSettings';

const SOCKET_URL = 'http://localhost:3001';

const C = {
  dark: '#111b21',
  panel: '#202c33',
  sidebar: '#1a252b',
  border: '#2a3942',
  text: '#e9edef',
  muted: '#8696a0',
  primary: '#00a884',
  bubble_out: '#005c4b',
  bubble_in: '#202c33',
};

const statusMeta = {
  initializing:  { text: 'Initializing…',       color: '#8696a0', dot: '#8696a0' },
  qr_ready:      { text: '📱 Scan QR to connect', color: '#fbbf24', dot: '#fbbf24' },
  loading:       { text: 'Connecting…',           color: '#60a5fa', dot: '#60a5fa' },
  authenticated: { text: 'Authenticated',         color: '#00a884', dot: '#00a884' },
  ready:         { text: '● Connected',           color: '#00a884', dot: '#4ade80' },
  disconnected:  { text: 'Disconnected',          color: '#f87171', dot: '#f87171' },
  auth_failure:  { text: 'Auth Failed',           color: '#f87171', dot: '#f87171' },
  error:         { text: 'Error',                 color: '#f87171', dot: '#f87171' },
};

export default function App() {
  const socketRef = useRef(null);
  const [activeView, setActiveView] = useState('chats'); // 'chats' | 'analytics' | 'setup' | 'staff'

  const [isConnected, setIsConnected] = useState(false);
  const [waStatus, setWaStatus] = useState('initializing');
  const [qrCode, setQrCode] = useState(null);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(false);

  const [chatPagination, setChatPagination] = useState({ hasMore: false, total: 0 });
  const [drafts, setDrafts] = useState({}); // { [chatId]: string }

  // Chat list (from getChats)
  const [contacts, setContacts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  // Per-conversation messages: { [chatId]: Message[] }
  const [messageMap, setMessageMap] = useState({});

  // AI-enriched incoming messages
  const [aiMessages, setAiMessages] = useState([]);

  const [analytics, setAnalytics] = useState({ totalMessages: 0, categories: {} });

  useEffect(() => {
    const socket = io(SOCKET_URL, { reconnection: true, reconnectionDelay: 1500, reconnectionAttempts: Infinity });
    socketRef.current = socket;

    socket.on('connect', () => setIsConnected(true));
    socket.on('disconnect', () => setIsConnected(false));

    socket.on('whatsapp:status', ({ status }) => {
      setWaStatus(status);
      if (status === 'ready') { setQrCode(null); setActiveView('chats'); }
      else if (status === 'authenticated') setQrCode(null);
    });

    socket.on('whatsapp:qr', (qr) => {
      setQrCode(qr);
      setWaStatus('qr_ready');
      setActiveView('setup');
    });

    socket.on('whatsapp:auto_reply_state', ({ enabled }) => {
      setAutoReplyEnabled(enabled);
    });

    // Initial chat list loaded on ready
    socket.on('whatsapp:chats_loaded', ({ chats, hasMore, total, isAppend }) => {
      setContacts(prev => isAppend ? [...prev, ...chats] : chats);
      setChatPagination({ hasMore, total });
    });

    // Messages for a selected chat (Batch loaded)
    socket.on('whatsapp:messages_loaded', ({ chatId, messages }) => {
      setMessageMap(prev => ({ ...prev, [chatId]: messages }));
    });

    // 🚀 UNIFIED LIVE MESSAGE HANDLER (Supports Media & Outgoing)
    socket.on('whatsapp:new_message', (msg) => {
      const chatId = msg.fromMe ? msg.to : msg.from;
      
      // 1. Update Thread
      setMessageMap(prev => {
        const existing = prev[chatId] || [];
        if (existing.some(m => m.id === msg.id)) return prev;
        return { ...prev, [chatId]: [...existing, msg] };
      });

      // 2. Update Sidebar
      setContacts(prev => {
        const idx = prev.findIndex(c => c.id === chatId);
        if (idx === -1) return prev;
        
        const updated = {
          ...prev[idx],
          unreadCount: (msg.fromMe || chatId === selectedId) ? prev[idx].unreadCount : (prev[idx].unreadCount || 0) + 1,
          lastMessage: { body: msg.summary, fromMe: msg.fromMe, timestamp: msg.timestamp, type: msg.type },
          timestamp: msg.timestamp
        };
        
        const filtered = prev.filter((_, i) => i !== idx);
        return [updated, ...filtered].sort((a,b) => b.timestamp - a.timestamp);
      });
    });

    // Real-time AI Classification (Enriches existing messages)
    socket.on('whatsapp:message_classified', (msg) => {
      setAiMessages(prev => [msg, ...prev]);
      setAnalytics(prev => {
        const cat = (msg.category || 'other').toLowerCase();
        return { totalMessages: prev.totalMessages + 1, categories: { ...prev.categories, [cat]: (prev.categories[cat] || 0) + 1 } };
      });
    });

    socket.on('whatsapp:message_status_update', ({ id, status }) => {
      setMessageMap(prev => {
        const updated = { ...prev };
        for (const chatId in updated) {
          updated[chatId] = updated[chatId].map(m => m.id === id ? { ...m, ack: status } : m);
        }
        return updated;
      });
    });

    return () => socket.disconnect();
  }, []);

  const toggleAutoReply = () => {
    const newState = !autoReplyEnabled;
    setAutoReplyEnabled(newState);
    socketRef.current?.emit('whatsapp:set_auto_reply', { enabled: newState });
  };

  const selectChat = (chatId) => {
    setSelectedId(chatId);
    // Mark as read
    setContacts(prev => prev.map(c => c.id === chatId ? { ...c, unreadCount: 0 } : c));
    // Fetch messages if not yet loaded
    if (!messageMap[chatId]) {
      socketRef.current?.emit('whatsapp:fetch_messages', { chatId, limit: 40 });
    }
  };

  const loadMoreChats = () => {
    if (chatPagination.hasMore) {
      socketRef.current?.emit('whatsapp:load_more_chats', { offset: contacts.length, limit: 50 });
    }
  };

  const sendManualMessage = async (chatId, body) => {
    try {
      const resp = await fetch('http://localhost:3001/api/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId, body })
      });
      const data = await resp.json();
      if (data.success) {
        // Clear draft
        setDrafts(prev => ({ ...prev, [chatId]: '' }));
        // Add to UI immediately
        setMessageMap(prev => ({
          ...prev,
          [chatId]: [...(prev[chatId] || []), data.message]
        }));
      }
    } catch (err) {
      console.error('Send error:', err);
    }
  };

  const handleLogout = async () => {
    if (!window.confirm('Are you sure you want to logout? This will clear all session data and you will need to scan the QR code again.')) return;
    
    try {
      setWaStatus('loading');
      const res = await fetch(`${SOCKET_URL}/api/logout`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        // Reset local state
        setContacts([]);
        setSelectedId(null);
        setMessageMap({});
        setAiMessages([]);
        setQrCode(null);
        setActiveView('setup');
      } else {
        alert('Logout failed: ' + data.error);
      }
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const st = statusMeta[waStatus] || statusMeta.initializing;
  const selectedContact = contacts.find(c => c.id === selectedId);
  const selectedMessages = selectedId ? (messageMap[selectedId] || null) : null;

  // Find AI data for selected chat
  const aiDataForChat = aiMessages.filter(m => m.from === selectedId);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: C.dark, color: C.text, fontFamily: "'Inter', 'Segoe UI', sans-serif", overflow: 'hidden' }}>

      {/* ── Top Bar ── */}
      <div style={{ height: 56, background: C.panel, borderBottom: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 1.25rem', flexShrink: 0, zIndex: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
          <BotIcon />
          <span style={{ fontWeight: 700, fontSize: '1.0625rem', background: 'linear-gradient(to right, #00a884, #818cf8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            WhatsApp AI Manager
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {/* Status pill */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', padding: '0.3rem 0.75rem', background: 'rgba(0,0,0,0.25)', borderRadius: '9999px', fontSize: '0.75rem', color: st.color }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: st.dot }} />
            {st.text}
          </div>

          {/* Divider */}
          <div style={{ width: 1, height: 24, background: C.border }} />

          {/* Auto-Reply Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.75rem', color: autoReplyEnabled ? '#00a884' : '#8696a0', fontWeight: 500 }}>
              Auto-Reply
            </span>
            <button
              onClick={toggleAutoReply}
              title={autoReplyEnabled ? 'Auto-reply is ON — click to disable' : 'Auto-reply is OFF — click to enable'}
              style={{
                width: 40, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
                background: autoReplyEnabled ? '#00a884' : '#374151',
                position: 'relative', transition: 'background 0.2s', flexShrink: 0,
              }}
            >
              <div style={{
                width: 16, height: 16, borderRadius: '50%', background: '#fff',
                position: 'absolute', top: 3,
                left: autoReplyEnabled ? 21 : 3,
                transition: 'left 0.2s',
                boxShadow: '0 1px 3px rgba(0,0,0,0.4)',
              }} />
            </button>
          </div>

          {/* Divider */}
          <div style={{ width: 1, height: 24, background: C.border }} />

          {/* Nav icons */}
          <NavIconBtn icon={<MessageSquare size={18} />} active={activeView === 'chats'} onClick={() => setActiveView('chats')} title="Chats" primary={C.primary} />
          <NavIconBtn icon={<Activity size={18} />} active={activeView === 'analytics'} onClick={() => setActiveView('analytics')} title="Analytics" primary={C.primary} />
          <NavIconBtn icon={<Users size={18} />} active={activeView === 'staff'} onClick={() => setActiveView('staff')} title="Staff Settings" primary={C.primary} />
          <NavIconBtn icon={<Settings size={18} />} active={activeView === 'setup'} onClick={() => setActiveView('setup')} title="Setup" primary={C.primary} />
          
          {/* Logout Button */}
          <button 
            onClick={handleLogout}
            title="Logout and Clear Session"
            style={{
              background: 'transparent', color: '#f87171', border: 'none', cursor: 'pointer',
              padding: '0.5rem', borderRadius: '0.5rem', display: 'flex', alignItems: 'center',
              transition: 'all 0.15s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(248,113,113,0.1)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            <LogOut size={18} />
          </button>

          {/* Backend dot */}
          <div title={isConnected ? 'Backend Online' : 'Backend Offline'} style={{ width: 8, height: 8, borderRadius: '50%', background: isConnected ? '#4ade80' : '#ef4444', boxShadow: isConnected ? '0 0 6px #4ade80' : 'none' }} />
        </div>
      </div>

      {/* ── Body ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {activeView === 'chats' && (
          <>
            {/* Chat List pane */}
            <div style={{ width: 340, borderRight: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', flexShrink: 0, background: C.sidebar }}>
              <ChatListPane
                contacts={contacts}
                selectedId={selectedId}
                onSelect={selectChat}
                onLoadMore={loadMoreChats}
                pagination={chatPagination}
                waStatus={waStatus}
                colors={C}
              />
            </div>

            {/* Conversation pane */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <ConversationPane
                contact={selectedContact}
                messages={selectedMessages}
                aiData={aiDataForChat}
                draft={drafts[selectedId] || ''}
                onDraftChange={(val) => setDrafts(prev => ({ ...prev, [selectedId]: val }))}
                onSend={sendManualMessage}
                colors={C}
              />
            </div>
          </>
        )}

        {activeView === 'analytics' && (
          <div style={{ flex: 1, padding: '1.5rem 2rem', overflowY: 'auto' }}>
            <AnalyticsPane analyticsData={analytics} />
          </div>
        )}

        {activeView === 'setup' && (
          <div style={{ flex: 1, overflowY: 'auto' }}>
            <SetupTab qrCode={qrCode} status={waStatus} />
          </div>
        )}

        {activeView === 'staff' && (
          <StaffSettings colors={C} />
        )}
      </div>
    </div>
  );
}

function NavIconBtn({ icon, active, onClick, title, primary }) {
  return (
    <button onClick={onClick} title={title} style={{
      background: active ? `${primary}18` : 'transparent',
      color: active ? primary : '#8696a0',
      border: 'none', cursor: 'pointer', padding: '0.5rem',
      borderRadius: '0.5rem', display: 'flex', alignItems: 'center',
      transition: 'all 0.15s',
    }}
      onMouseEnter={e => { if (!active) e.currentTarget.style.color = '#e9edef'; }}
      onMouseLeave={e => { if (!active) e.currentTarget.style.color = '#8696a0'; }}
    >
      {icon}
    </button>
  );
}

function BotIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#00a884" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/>
      <path d="M2 14h2"/><path d="M20 14h2"/>
      <path d="M15 13v2"/><path d="M9 13v2"/>
    </svg>
  );
}
