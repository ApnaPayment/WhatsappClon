import React, { useEffect, useState, useRef } from 'react';
import { io } from 'socket.io-client';
import { Settings, Activity, MessageSquare, LogOut, Users, CheckSquare, Briefcase, Radio, Tag, Zap, ShieldCheck, Loader2 } from 'lucide-react';

import ChatListPane from './components/ChatListPane';
import ConversationPane from './components/ConversationPane';
import AnalyticsPane from './components/AnalyticsPane';
import SetupTab from './components/SetupTab';
import StaffSettings from './components/StaffSettings';
import TasksPane from './components/TasksPane';
import BroadcastPane from './components/BroadcastPane';
import PipelinePane from './components/PipelinePane';
import LabelsPane from './components/LabelsPane';
import LoginScreen from './components/LoginScreen';

const SOCKET_URL = '';
const API = '';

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
  initializing:  { text: 'Initializing…', color: '#8696a0', dot: '#8696a0' },
  qr_ready:      { text: '📱 Scan QR to connect', color: '#fbbf24', dot: '#fbbf24' },
  loading:       { text: 'Connecting…', color: '#60a5fa', dot: '#60a5fa' },
  authenticated: { text: 'Authenticated', color: '#00a884', dot: '#00a884' },
  ready:         { text: '● Connected', color: '#00a884', dot: '#4ade80' },
  disconnected:  { text: 'Disconnected', color: '#f87171', dot: '#f87171' },
  auth_failure:  { text: 'Auth Failed', color: '#f87171', dot: '#f87171' },
  error:         { text: 'Error', color: '#f87171', dot: '#f87171' },
};

export default function App() {
  const socketRef = useRef(null);
  const selectedIdRef = useRef(null);

  const [activeView, setActiveView] = useState('chats');
  const [authReady, setAuthReady] = useState(false);
  const [authToken, setAuthToken] = useState(() => window.localStorage.getItem('wa_crm_auth_token'));
  const [currentUser, setCurrentUser] = useState(null);

  const [isConnected, setIsConnected] = useState(false);
  const [waStatus, setWaStatus] = useState('initializing');
  const [qrCode, setQrCode] = useState(null);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(false);

  const [chatPagination, setChatPagination] = useState({ hasMore: false, total: 0 });
  const [drafts, setDrafts] = useState({});
  const [contacts, setContacts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [messageMap, setMessageMap] = useState({});
  const [messageMetaMap, setMessageMetaMap] = useState({});
  const [aiMessages, setAiMessages] = useState([]);
  const [analytics, setAnalytics] = useState({ totalMessages: 0, categories: {} });
  const [chatSyncProgress, setChatSyncProgress] = useState({ active: false, phase: 'idle', progress: 0, processed: 0, total: 0, label: '' });

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const mergeUniqueChats = (existing, incoming, isAppend = false) => {
    const base = isAppend ? [...existing, ...incoming] : [...incoming];
    const map = new Map();
    base.forEach((chat) => {
      if (chat?.id) map.set(chat.id, chat);
    });
    return [...map.values()].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  };

  const fetchInitialChats = async ({ force = false } = {}) => {
    try {
      const response = await fetch(`${API}/api/chats?offset=0&limit=50&includeArchived=true${force ? '&force=true' : ''}`);
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data?.chats)) return;
      setContacts((prev) => {
        if ((data.chats?.length || 0) === 0 && prev.length > 0) {
          return prev;
        }
        return mergeUniqueChats(prev, data.chats, false);
      });
      setChatPagination({ hasMore: !!data.hasMore, total: Number(data.total || 0) });
    } catch (err) {
      // Socket remains the primary path; REST is a reliability fallback.
    }
  };

  const requestChatsViaSocket = ({ offset = 0, limit = 50, forceRefresh = false } = {}) => {
    socketRef.current?.emit('whatsapp:fetch_chats', {
      offset,
      limit,
      includeArchived: true,
      forceRefresh
    });
  };

  useEffect(() => {
    const bootstrapSession = async () => {
      if (!authToken) {
        setAuthReady(true);
        return;
      }

      try {
        const response = await fetch(`${SOCKET_URL}/api/auth/me`);
        if (!response.ok) throw new Error('Session expired');
        const data = await response.json();
        setCurrentUser(data.user || null);
      } catch (err) {
        window.localStorage.removeItem('wa_crm_auth_token');
        setAuthToken(null);
        setCurrentUser(null);
      } finally {
        setAuthReady(true);
      }
    };

    bootstrapSession();
  }, [authToken]);

  useEffect(() => {
    if (!authReady || !authToken || !currentUser) return undefined;

    const socket = io(SOCKET_URL, {
      reconnection: true,
      reconnectionDelay: 1500,
      reconnectionAttempts: Infinity,
      auth: { token: authToken }
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setIsConnected(true);
      requestChatsViaSocket({ offset: 0, limit: 50, forceRefresh: false });
      fetchInitialChats({ force: false });
    });
    socket.on('disconnect', () => setIsConnected(false));

    socket.on('whatsapp:status', ({ status }) => {
      setWaStatus(status);
      if (status === 'ready') {
        setQrCode(null);
        setActiveView('chats');
        requestChatsViaSocket({ offset: 0, limit: 50, forceRefresh: true });
        fetchInitialChats({ force: true });
      } else if (status === 'authenticated') {
        setQrCode(null);
      }
    });

    socket.on('whatsapp:qr', (qr) => {
      setQrCode(qr);
      setWaStatus('qr_ready');
      setActiveView('setup');
    });

    socket.on('whatsapp:auto_reply_state', ({ enabled }) => {
      setAutoReplyEnabled(enabled);
    });

    socket.on('whatsapp:chat_sync_progress', (payload) => {
      setChatSyncProgress({
        active: !!payload?.active,
        phase: payload?.phase || 'idle',
        progress: Number(payload?.progress || 0),
        processed: Number(payload?.processed || 0),
        total: Number(payload?.total || 0),
        label: payload?.label || ''
      });
    });

    socket.on('whatsapp:chats_loaded', ({ chats, hasMore, total, isAppend }) => {
      setContacts((prev) => mergeUniqueChats(prev, chats || [], !!isAppend));
      setChatPagination({ hasMore, total });
    });

    socket.on('whatsapp:messages_loaded', ({ chatId, messages, hasMoreOlder, loaded, mode }) => {
      setMessageMap((prev) => {
        if (mode === 'prepend') {
          const existing = prev[chatId] || [];
          const merged = [...(messages || []), ...existing];
          const dedup = new Map();
          merged.forEach((msg) => {
            if (msg?.id) dedup.set(msg.id, msg);
          });
          return { ...prev, [chatId]: [...dedup.values()] };
        }
        return { ...prev, [chatId]: messages || [] };
      });

      setMessageMetaMap((prev) => ({
        ...prev,
        [chatId]: {
          hasMoreOlder: !!hasMoreOlder,
          loaded: Number(loaded || 0),
          loading: false,
          initialized: true
        }
      }));
    });

    socket.on('whatsapp:messages_refreshed', ({ chatId, messages, hasMoreOlder, loaded }) => {
      setMessageMap((prev) => {
        const existing = prev[chatId] || [];
        const dedup = new Map();

        // Keep already loaded older history and merge refreshed recent messages on top.
        [...existing, ...(messages || [])].forEach((msg) => {
          if (msg?.id) dedup.set(msg.id, msg);
        });

        const merged = [...dedup.values()].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        return { ...prev, [chatId]: merged };
      });

      setMessageMetaMap((prev) => {
        const current = prev[chatId] || {};
        if (current.loading) {
          return prev;
        }
        return {
          ...prev,
          [chatId]: {
            ...current,
            hasMoreOlder: !!hasMoreOlder,
            loaded: Math.max(Number(current.loaded || 0), Number(loaded || 0)),
            initialized: true
          }
        };
      });
    });

    socket.on('whatsapp:new_message', (msg) => {
      const chatId = msg.fromMe ? msg.to : msg.from;

      setMessageMap((prev) => {
        const existing = prev[chatId] || [];
        if (existing.some((item) => item.id === msg.id)) return prev;
        return { ...prev, [chatId]: [...existing, msg] };
      });

      setContacts((prev) => {
        const idx = prev.findIndex((contact) => contact.id === chatId);
        if (idx === -1) return prev;

        const updated = {
          ...prev[idx],
          unreadCount: (msg.fromMe || chatId === selectedIdRef.current) ? prev[idx].unreadCount : (prev[idx].unreadCount || 0) + 1,
          lastMessage: { body: msg.summary, fromMe: msg.fromMe, timestamp: msg.timestamp, type: msg.type },
          timestamp: msg.timestamp
        };

        const filtered = prev.filter((_, index) => index !== idx);
        return [updated, ...filtered].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      });
    });

    socket.on('whatsapp:message_classified', (msg) => {
      setAiMessages((prev) => [msg, ...prev]);
      setAnalytics((prev) => {
        const category = (msg.category || 'other').toLowerCase();
        return {
          totalMessages: prev.totalMessages + 1,
          categories: { ...prev.categories, [category]: (prev.categories[category] || 0) + 1 }
        };
      });
    });

    socket.on('whatsapp:message_status_update', ({ id, status }) => {
      setMessageMap((prev) => {
        const updated = { ...prev };
        for (const chatId in updated) {
          updated[chatId] = updated[chatId].map((message) => message.id === id ? { ...message, ack: status } : message);
        }
        return updated;
      });
    });

    return () => socket.disconnect();
  }, [authReady, authToken, currentUser]);

  useEffect(() => {
    if (!authReady || !authToken || !currentUser) return undefined;
    if (waStatus !== 'ready' && waStatus !== 'authenticated') return undefined;
    if (contacts.length > 0) return undefined;

    let attempts = 0;
    const maxAttempts = 5;

    const tick = () => {
      attempts += 1;
      fetchInitialChats({ force: attempts > 1 });
    };

    tick();
    const intervalId = setInterval(() => {
      if (attempts >= maxAttempts || contacts.length > 0) {
        clearInterval(intervalId);
        return;
      }
      tick();
    }, 3000);

    return () => clearInterval(intervalId);
  }, [authReady, authToken, currentUser, waStatus, contacts.length]);

  const applyLogin = ({ token, user }) => {
    window.localStorage.setItem('wa_crm_auth_token', token);
    setAuthToken(token);
    setCurrentUser(user);
    setAuthReady(true);
  };

  const handleAccountLogout = async () => {
    try {
      await fetch(`${SOCKET_URL}/api/auth/logout`, { method: 'POST' });
    } catch (err) {}

    socketRef.current?.disconnect();
    window.localStorage.removeItem('wa_crm_auth_token');
    setAuthToken(null);
    setCurrentUser(null);
    setIsConnected(false);
    setWaStatus('initializing');
    setQrCode(null);
    setAutoReplyEnabled(false);
    setContacts([]);
    setSelectedId(null);
    setMessageMap({});
    setMessageMetaMap({});
    setAiMessages([]);
    setAnalytics({ totalMessages: 0, categories: {} });
    setChatSyncProgress({ active: false, phase: 'idle', progress: 0, processed: 0, total: 0, label: '' });
    setActiveView('chats');
  };

  const toggleAutoReply = () => {
    const newState = !autoReplyEnabled;
    setAutoReplyEnabled(newState);
    socketRef.current?.emit('whatsapp:set_auto_reply', { enabled: newState });
  };

  const requestMessages = (chatId, { prepend = false, forceRefresh = false } = {}) => {
    const currentMeta = messageMetaMap[chatId] || { loaded: 0, hasMoreOlder: true, initialized: false };
    if (currentMeta.loading) return;
    if (prepend && !currentMeta.hasMoreOlder) return;

    const before = prepend ? currentMeta.loaded || 0 : 0;
    const limit = prepend ? 50 : 60;

    setMessageMetaMap((prev) => ({
      ...prev,
      [chatId]: {
        ...(prev[chatId] || {}),
        loading: true,
      }
    }));

    socketRef.current?.emit('whatsapp:fetch_messages', {
      chatId,
      limit,
      before,
      mode: prepend ? 'prepend' : 'replace',
      forceRefresh: !!forceRefresh
    });
  };

  const selectChat = (chatId) => {
    setSelectedId(chatId);
    setContacts((prev) => prev.map((contact) => contact.id === chatId ? { ...contact, unreadCount: 0 } : contact));
    if (!messageMetaMap[chatId]?.initialized) {
      requestMessages(chatId, { prepend: false });
    }
  };

  const loadOlderMessages = (chatId) => {
    requestMessages(chatId, { prepend: true });
  };

  const loadMoreChats = () => {
    if (chatPagination.hasMore) {
      requestChatsViaSocket({ offset: contacts.length, limit: 50, forceRefresh: false });
    }
  };

  const sendManualMessage = async (chatId, body) => {
    try {
      const response = await fetch(`${SOCKET_URL}/api/send-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId, body })
      });
      const data = await response.json();
      if (data.success) {
        setDrafts((prev) => ({ ...prev, [chatId]: '' }));
        setMessageMap((prev) => ({
          ...prev,
          [chatId]: [...(prev[chatId] || []), data.message]
        }));
      }
    } catch (err) {
      console.error('Send error:', err);
    }
  };

  const handleWhatsAppLogout = async () => {
    if (!window.confirm('Are you sure you want to logout? This will clear all session data and you will need to scan the QR code again.')) return;

    try {
      setWaStatus('loading');
      const response = await fetch(`${SOCKET_URL}/api/logout`, { method: 'POST' });
      const data = await response.json();
      if (data.success) {
        setContacts([]);
        setSelectedId(null);
        setMessageMap({});
        setMessageMetaMap({});
        setAiMessages([]);
        setQrCode(null);
        setActiveView('setup');
      } else {
        alert(`Logout failed: ${data.error}`);
      }
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  if (!authReady) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: C.dark, color: C.text, gap: '0.875rem', fontFamily: "'Inter', 'Segoe UI', sans-serif" }}>
        <Loader2 size={22} style={{ animation: 'spin 1s linear infinite' }} />
        Restoring your session...
      </div>
    );
  }

  if (!currentUser) {
    return <LoginScreen onLogin={applyLogin} />;
  }

  const st = statusMeta[waStatus] || statusMeta.initializing;
  const selectedContact = contacts.find((contact) => contact.id === selectedId);
  const selectedMessages = selectedId ? (messageMap[selectedId] || null) : null;
  const aiDataForChat = aiMessages.filter((message) => message.from === selectedId);

  const NAV_TOP = [
    { key: 'chats', icon: <MessageSquare size={20} />, label: 'Chats' },
    { key: 'analytics', icon: <Activity size={20} />, label: 'Analytics' },
  ];
  const NAV_CRM = [
    { key: 'tasks', icon: <CheckSquare size={20} />, label: 'Tasks' },
    { key: 'pipeline', icon: <Briefcase size={20} />, label: 'Pipeline' },
    { key: 'broadcast', icon: <Radio size={20} />, label: 'Broadcast' },
    { key: 'labels', icon: <Tag size={20} />, label: 'Labels' },
  ];
  const NAV_BOT = [
    { key: 'staff', icon: <Users size={20} />, label: 'Staff' },
    { key: 'setup', icon: <Settings size={20} />, label: 'Setup' },
  ];

  return (
    <div style={{ height: '100vh', display: 'flex', background: C.dark, color: C.text, fontFamily: "'Inter', 'Segoe UI', sans-serif", overflow: 'hidden' }}>
      <div style={{ width: 64, background: C.panel, borderRight: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '0.625rem', flexShrink: 0, zIndex: 20 }}>
        <div style={{ marginBottom: '0.875rem', padding: '0.375rem' }} title="WhatsApp CRM">
          <BotIcon />
        </div>

        <div style={{ width: '100%', padding: '0 0.5rem', marginBottom: '0.625rem' }}>
          <div style={{ borderRadius: '0.75rem', background: 'rgba(0,168,132,0.08)', border: '1px solid rgba(0,168,132,0.18)', padding: '0.6rem 0.5rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem' }}>
            <ShieldCheck size={16} color="#00a884" />
            <div style={{ fontSize: '0.62rem', fontWeight: 700, color: '#e9edef', textAlign: 'center', lineHeight: 1.2 }}>{currentUser.name}</div>
            <div style={{ fontSize: '0.5rem', color: '#8696a0', textTransform: 'uppercase', letterSpacing: '0.08em', textAlign: 'center' }}>{currentUser.role}</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem', width: '100%', padding: '0 0.5rem' }}>
          {NAV_TOP.map((item) => <SideNavBtn key={item.key} icon={item.icon} label={item.label} active={activeView === item.key} onClick={() => setActiveView(item.key)} primary={C.primary} />)}
        </div>

        <div style={{ width: 36, height: 1, background: C.border, margin: '0.5rem 0' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem', width: '100%', padding: '0 0.5rem' }}>
          {NAV_CRM.map((item) => <SideNavBtn key={item.key} icon={item.icon} label={item.label} active={activeView === item.key} onClick={() => setActiveView(item.key)} primary={C.primary} />)}
        </div>

        <div style={{ width: 36, height: 1, background: C.border, margin: '0.5rem 0' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.125rem', width: '100%', padding: '0 0.5rem' }}>
          {NAV_BOT.map((item) => <SideNavBtn key={item.key} icon={item.icon} label={item.label} active={activeView === item.key} onClick={() => setActiveView(item.key)} primary={C.primary} />)}
        </div>

        <div style={{ flex: 1 }} />

        <div style={{ padding: '0 0.5rem', width: '100%', marginBottom: '0.25rem' }}>
          <button onClick={toggleAutoReply}
            title={autoReplyEnabled ? 'Auto-Reply ON — click to disable' : 'Auto-Reply OFF — click to enable'}
            style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', background: autoReplyEnabled ? '#00a88415' : 'transparent', border: `1px solid ${autoReplyEnabled ? '#00a88440' : 'transparent'}`, borderRadius: '0.5rem', padding: '0.4rem 0', cursor: 'pointer', color: autoReplyEnabled ? '#00a884' : '#8696a0', transition: 'all 0.2s' }}
            onMouseEnter={(event) => { if (!autoReplyEnabled) { event.currentTarget.style.background = '#ffffff08'; event.currentTarget.style.color = '#e9edef'; } }}
            onMouseLeave={(event) => { if (!autoReplyEnabled) { event.currentTarget.style.background = 'transparent'; event.currentTarget.style.color = '#8696a0'; } }}>
            <Zap size={18} fill={autoReplyEnabled ? '#00a884' : 'none'} />
            <span style={{ fontSize: '0.5rem', fontWeight: 700, letterSpacing: '0.3px', textTransform: 'uppercase' }}>{autoReplyEnabled ? 'AUTO ON' : 'AUTO'}</span>
          </button>
        </div>

        <div style={{ padding: '0 0.5rem', width: '100%', marginBottom: '0.25rem' }}>
          <button onClick={handleAccountLogout} title="Sign out"
            style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', background: 'transparent', border: '1px solid transparent', borderRadius: '0.5rem', padding: '0.4rem 0', cursor: 'pointer', color: '#8696a0', transition: 'all 0.15s' }}
            onMouseEnter={(event) => { event.currentTarget.style.background = 'rgba(248,113,113,0.12)'; event.currentTarget.style.color = '#f87171'; }}
            onMouseLeave={(event) => { event.currentTarget.style.background = 'transparent'; event.currentTarget.style.color = '#8696a0'; }}>
            <LogOut size={18} />
            <span style={{ fontSize: '0.5rem', fontWeight: 700, letterSpacing: '0.3px', textTransform: 'uppercase' }}>SIGN OUT</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', paddingBottom: '0.625rem' }}>
          <div title={isConnected ? 'Backend Online' : 'Backend Offline'} style={{ width: 7, height: 7, borderRadius: '50%', background: isConnected ? '#4ade80' : '#ef4444', boxShadow: isConnected ? '0 0 5px #4ade80' : 'none' }} />
          <div title={st.text} style={{ width: 7, height: 7, borderRadius: '50%', background: st.dot, boxShadow: waStatus === 'ready' ? `0 0 5px ${st.dot}` : 'none' }} />
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {activeView === 'chats' && (
          <>
            <div style={{ width: 340, borderRight: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', flexShrink: 0, background: C.sidebar }}>
                <div style={{ minHeight: 56, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0.55rem 1rem', borderBottom: `1px solid ${C.border}`, flexShrink: 0, gap: '0.45rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                    <span style={{ flex: 1, fontWeight: 700, fontSize: '1rem', background: 'linear-gradient(to right, #00a884, #818cf8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                      WhatsApp CRM
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '0.2rem 0.5rem', background: 'rgba(0,0,0,0.2)', borderRadius: '9999px', fontSize: '0.6rem', color: st.color, border: `1px solid ${st.color}30`, whiteSpace: 'nowrap' }}>
                      <div style={{ width: 5, height: 5, borderRadius: '50%', background: st.dot }} />
                      {st.text}
                    </div>
                  </div>
                  {(chatSyncProgress.active || chatSyncProgress.progress > 0) && (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                        <span style={{ fontSize: '0.65rem', color: '#9fb0b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {chatSyncProgress.label || 'Syncing chats...'}
                        </span>
                        <span style={{ fontSize: '0.62rem', color: '#00a884', fontWeight: 700 }}>
                          {chatSyncProgress.progress}%
                        </span>
                      </div>
                      <div style={{ height: 4, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                        <div style={{ width: `${chatSyncProgress.progress}%`, height: '100%', background: 'linear-gradient(90deg, #00a884, #22c55e)', transition: 'width 180ms ease' }} />
                      </div>
                    </div>
                  )}
              </div>
              <ChatListPane contacts={contacts} selectedId={selectedId} onSelect={selectChat} onLoadMore={loadMoreChats} pagination={chatPagination} waStatus={waStatus} colors={C} />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <ConversationPane
                contact={selectedContact}
                messages={selectedMessages}
                aiData={aiDataForChat}
                draft={drafts[selectedId] || ''}
                onDraftChange={(value) => setDrafts((prev) => ({ ...prev, [selectedId]: value }))}
                onSend={sendManualMessage}
                onRefreshMessages={(chatId) => requestMessages(chatId, { prepend: false })}
                onLoadOlderMessages={loadOlderMessages}
                messageMeta={selectedId ? (messageMetaMap[selectedId] || { hasMoreOlder: true, loading: false, initialized: false }) : { hasMoreOlder: false, loading: false, initialized: false }}
                colors={C}
              />
            </div>
          </>
        )}

        {activeView === 'analytics' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <PageHeader title="Analytics" subtitle="Message volume and AI classification breakdown" icon={<Activity size={20} />} />
            <div style={{ flex: 1, padding: '1.5rem 2rem', overflowY: 'auto' }}><AnalyticsPane analyticsData={analytics} /></div>
          </div>
        )}

        {activeView === 'setup' && (
          <div style={{ flex: 1, overflowY: 'auto' }}>
            <SetupTab qrCode={qrCode} status={waStatus} currentUser={currentUser} onWhatsAppLogout={handleWhatsAppLogout} chatSyncProgress={chatSyncProgress} />
          </div>
        )}

        {activeView === 'staff' && (
          <div style={{ flex: 1, overflow: 'hidden', overflowY: 'auto' }}>
            <StaffSettings colors={C} currentUser={currentUser} />
          </div>
        )}

        {activeView === 'tasks' && <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}><TasksPane /></div>}
        {activeView === 'pipeline' && <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}><PipelinePane /></div>}
        {activeView === 'broadcast' && <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}><BroadcastPane contacts={contacts} /></div>}
        {activeView === 'labels' && <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}><LabelsPane /></div>}
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function SideNavBtn({ icon, label, active, onClick, primary }) {
  return (
    <button onClick={onClick} title={label}
      style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', background: active ? `${primary}18` : 'transparent', color: active ? primary : '#8696a0', border: `1px solid ${active ? `${primary}30` : 'transparent'}`, borderRadius: '0.5rem', cursor: 'pointer', padding: '0.45rem 0', transition: 'all 0.15s' }}
      onMouseEnter={(event) => { if (!active) { event.currentTarget.style.background = '#ffffff08'; event.currentTarget.style.color = '#e9edef'; } }}
      onMouseLeave={(event) => { if (!active) { event.currentTarget.style.background = 'transparent'; event.currentTarget.style.color = '#8696a0'; } }}>
      {icon}
      <span style={{ fontSize: '0.5rem', fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase', lineHeight: 1 }}>{label}</span>
    </button>
  );
}

function PageHeader({ title, subtitle, icon, children }) {
  return (
    <div style={{ height: 56, background: '#202c33', borderBottom: '1px solid #2a3942', display: 'flex', alignItems: 'center', padding: '0 1.5rem', flexShrink: 0, gap: '0.875rem' }}>
      <div style={{ color: '#00a884', display: 'flex', alignItems: 'center' }}>{icon}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700, fontSize: '1rem', color: '#e9edef' }}>{title}</div>
        {subtitle && <div style={{ fontSize: '0.7rem', color: '#8696a0', marginTop: '1px' }}>{subtitle}</div>}
      </div>
      {children}
    </div>
  );
}

function BotIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#00a884" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 8V4H8" /><rect width="16" height="12" x="4" y="8" rx="2" />
      <path d="M2 14h2" /><path d="M20 14h2" />
      <path d="M15 13v2" /><path d="M9 13v2" />
    </svg>
  );
}
