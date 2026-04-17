const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const { processMessage } = require('./aiService');
const { 
  saveMessage, saveMessagesBatch, saveChatsBatch, getCachedChats: getPersistedChats, getCachedChatsPage,
  getRecentCachedChats, getMessagesPage, getSetting, setSetting, updateStatus, getTicket, updateTicket, 
  getRemarksForChat, addRemark, getStaffList, saveStaffList 
} = require('./dbService');
const fs = require('fs');
const path = require('path');

let client = null;
let currentQr = null;
let currentStatus = 'initializing';
let isLaunching = false;         // Singleton guard
let cachedChatList = [];       // persisted after getChats()
let autoReplyEnabled = false;  // controlled by frontend toggle
let avatarUrlCache = {};       // { [chatId]: { url, timestamp } }
let chatsLoadPromise = null;
let chatsLoadedAt = 0;
let ioRef = null;              // module-level io reference for background tasks
const messageCache = new Map();

const CHAT_CACHE_TTL_MS = 60 * 1000;
const DEFAULT_CHAT_PAGE_SIZE = 50;
const MAX_MESSAGE_CACHE = 250;
const RECENT_CHAT_SYNC_LIMIT = 75;
const RECENT_MESSAGE_SYNC_LIMIT = 80;
const FULL_CHAT_SYNC_INTERVAL_SEC = 12 * 60 * 60;
const historyFetchFailures = new Map();
const refreshInFlight = new Map();
const CHAT_LOAD_RETRY_ATTEMPTS = 4;
const CHAT_LOAD_RETRY_DELAY_MS = 2000;

const getCachedChatsSnapshot = () => {
  try {
    return getPersistedChats();
  } catch (err) {
    return [];
  }
};

cachedChatList = getCachedChatsSnapshot();
if (cachedChatList.length > 0) {
  chatsLoadedAt = Date.now();
}

const MEDIA_TYPE_LABELS = {
  image: '📷 Photo',
  video: '📹 Video',
  audio: '🎵 Audio',
  ptt: '🎤 Voice message',
  sticker: '🎨 Sticker',
  document: '📄 Document'
};

const serializeChatId = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value._serialized) return value._serialized;
  if (value.id && value.id._serialized) return value.id._serialized;
  return String(value);
};

const serializeMessageId = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value._serialized) return value._serialized;
  return String(value);
};

const summarizeMessage = (msg) => {
  if (!msg) return '';
  const msgType = msg.type || 'chat';
  const textBody = msg.body || msg.caption || '';
  if (textBody) return textBody;
  if (MEDIA_TYPE_LABELS[msgType]) return MEDIA_TYPE_LABELS[msgType];
  return msgType === 'chat' ? '' : `📎 ${msgType}`;
};

const mapQuotedMessage = (quotedMsg) => {
  if (!quotedMsg) return null;
  return {
    body: quotedMsg.body || quotedMsg.caption || (quotedMsg.type && quotedMsg.type !== 'chat' ? `[${quotedMsg.type}]` : ''),
    participant: serializeChatId(quotedMsg.participant),
    type: quotedMsg.type || 'chat'
  };
};

const mapMessage = (msg) => {
  const isMedia = !!(msg?.hasMedia || msg?._data?.directPath || ['image', 'video', 'audio', 'ptt', 'sticker', 'document'].includes(msg?.type));
  const quoted = mapQuotedMessage(msg?._data?.quotedMsg || msg?.quotedMsg);
  const fromId = serializeChatId(msg?.from);
  const toId = serializeChatId(msg?.to);
  const authorId = serializeChatId(msg?.author);
  const timestamp = msg?.timestamp || msg?._data?.t || Math.floor(Date.now() / 1000);
  const isAgent = !!(msg?.fromMe || checkIfStaff(authorId) || checkIfStaff(fromId));

  return {
    id: serializeMessageId(msg?.id),
    body: isMedia ? (msg?.caption || msg?.body || '') : (msg?.body || ''),
    fromMe: !!msg?.fromMe,
    from: fromId,
    to: toId,
    author: authorId,
    isAgent,
    timestamp,
    type: msg?.type || 'chat',
    ack: typeof msg?.ack === 'number' ? msg.ack : 0,
    hasMedia: isMedia,
    quotedMsg: quoted,
    summary: summarizeMessage(msg)
  }; 
};

const mapChatSummary = (chat) => ({
  id: serializeChatId(chat?.id),
  name: chat?.formattedTitle || chat?.name || chat?.id?.user || serializeChatId(chat?.id),
  isGroup: !!chat?.isGroup,
  archived: !!chat?.archived,
  pinned: !!chat?.pinned,
  unreadCount: chat?.unreadCount || 0,
  muteExpiration: chat?.muteExpiration || 0,
  timestamp: chat?.timestamp || chat?.lastMessage?.timestamp || 0,
  lastMessage: chat?.lastMessage ? {
    body: summarizeMessage(chat.lastMessage),
    fromMe: !!chat.lastMessage?.fromMe,
    timestamp: chat.lastMessage?.timestamp || 0,
    type: chat.lastMessage?.type || 'chat',
    ack: typeof chat.lastMessage?.ack === 'number' ? chat.lastMessage.ack : 0
  } : null
});

const cacheMessagesForChat = (chatId, messages) => {
  if (!chatId || !Array.isArray(messages)) return;
  const deduped = new Map();
  messages.forEach((message) => {
    if (message?.id) deduped.set(message.id, message);
  });
  const merged = [...deduped.values()].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  messageCache.set(chatId, merged.slice(-MAX_MESSAGE_CACHE));
};

const mergeMessageIntoCache = (chatId, message) => {
  if (!chatId || !message?.id) return;
  const existing = messageCache.get(chatId) || [];
  if (existing.some((item) => item.id === message.id)) return;
  cacheMessagesForChat(chatId, [...existing, message]);
};

const refreshChatCacheEntry = (chatId, partial) => {
  if (!chatId) return;
  const idx = cachedChatList.findIndex((item) => item.id === chatId);
  if (idx === -1) {
    cachedChatList.unshift({ id: chatId, ...partial });
  } else {
    cachedChatList[idx] = { ...cachedChatList[idx], ...partial };
  }
  cachedChatList.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  const savedChat = cachedChatList.find((item) => item.id === chatId);
  if (savedChat) saveChatsBatch([savedChat]);
};

const persistChatCache = (chats) => {
  if (!Array.isArray(chats) || chats.length === 0) return;
  saveChatsBatch(chats);
};

const shouldRunFullChatSync = () => {
  const lastSync = Number(getSetting('chat_cache_last_full_sync', '0') || 0);
  const now = Math.floor(Date.now() / 1000);
  return !lastSync || (now - lastSync) >= FULL_CHAT_SYNC_INTERVAL_SEC;
};

const markFullChatSync = () => {
  setSetting('chat_cache_last_full_sync', Math.floor(Date.now() / 1000));
};

const emitChatSyncProgress = (io, payload = {}) => {
  if (!io) return;
  io.emit('whatsapp:chat_sync_progress', {
    active: payload.active !== false,
    phase: payload.phase || 'syncing',
    progress: Math.max(0, Math.min(100, Number(payload.progress ?? 0))),
    processed: Number(payload.processed || 0),
    total: Number(payload.total || 0),
    label: payload.label || 'Syncing chats from WhatsApp...'
  });
};

const loadChatsFromWhatsApp = async () => {
  let chats = [];

  console.log('📚 Loading chat list from WhatsApp...');

  for (let attempt = 1; attempt <= CHAT_LOAD_RETRY_ATTEMPTS; attempt += 1) {
    chats = await client.getChats();
    if (Array.isArray(chats) && chats.length > 0) break;
    if (attempt < CHAT_LOAD_RETRY_ATTEMPTS) {
      console.warn(`⚠️ Chat list empty on attempt ${attempt}; retrying...`);
      await new Promise((resolve) => setTimeout(resolve, CHAT_LOAD_RETRY_DELAY_MS));
    }
  }

  cachedChatList = (chats || [])
    .map(mapChatSummary)
    .filter((chat) => !!chat.id)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  chatsLoadedAt = Date.now();
  persistChatCache(cachedChatList);
  console.log(`💾 Cached ${cachedChatList.length} chats in DB.`);
  return cachedChatList;
};

const syncRecentChatConversations = async (io, recentChats = []) => {
  if (!client || recentChats.length === 0) return;

  emitChatSyncProgress(io, {
    phase: 'syncing_recent',
    progress: 70,
    processed: 0,
    total: recentChats.length,
    label: `Refreshing recent conversations (0/${recentChats.length})...`
  });

  for (let index = 0; index < recentChats.length; index += 1) {
    const cachedChat = recentChats[index];
    if (!client) break;

    try {
      const liveChat = await client.getChatById(cachedChat.id);
      if (!liveChat) continue;

      const mappedChat = mapChatSummary(liveChat);
      refreshChatCacheEntry(mappedChat.id, mappedChat);

      const knownTimestamp = Number(cachedChat.lastMessage?.timestamp || cachedChat.timestamp || 0);
      const liveTimestamp = Number(mappedChat.lastMessage?.timestamp || mappedChat.timestamp || 0);
      if (liveTimestamp <= knownTimestamp) continue;

      const fetchedMessages = await liveChat.fetchMessages({ limit: RECENT_MESSAGE_SYNC_LIMIT });
      const mappedMessages = fetchedMessages.map(mapMessage).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      cacheMessagesForChat(mappedChat.id, mappedMessages);
      saveMessagesBatch(mappedMessages, mappedChat.id);
      historyFetchFailures.delete(mappedChat.id);
    } catch (err) {
      const previousFailures = historyFetchFailures.get(cachedChat.id) || 0;
      historyFetchFailures.set(cachedChat.id, previousFailures + 1);
      if (previousFailures === 0) {
        console.warn(`⚠️ Recent sync skipped for ${cachedChat.id}: ${err.message}`);
      }
    }

    emitChatSyncProgress(io, {
      phase: 'syncing_recent',
      progress: 70 + Math.round(((index + 1) / recentChats.length) * 25),
      processed: index + 1,
      total: recentChats.length,
      label: `Refreshing recent conversations (${index + 1}/${recentChats.length})...`
    });
  }

  if (io && cachedChatList.length > 0) {
    io.emit('whatsapp:chats_loaded', {
      chats: cachedChatList.slice(0, DEFAULT_CHAT_PAGE_SIZE),
      hasMore: cachedChatList.length > DEFAULT_CHAT_PAGE_SIZE,
      total: cachedChatList.length,
      offset: 0,
      limit: DEFAULT_CHAT_PAGE_SIZE,
      isAppend: false
    });
  }
};

const primeRecentMessagesCache = async (io) => {
  const recentChats = getRecentCachedChats(Math.min(RECENT_CHAT_SYNC_LIMIT, 25));
  await syncRecentChatConversations(io, recentChats);
};

// ─── Background Sync (incremental, every 5 min) ───────────────────────────
const BACKGROUND_SYNC_INTERVAL_MS = 5 * 60 * 1000;
const BACKGROUND_SYNC_CHAT_LIMIT = 20;
const BACKGROUND_SYNC_MSG_LIMIT = 30;
let backgroundSyncTimer = null;

const runBackgroundSync = async () => {
  if (!client || currentStatus !== 'ready') return;
  const io = ioRef;
  const recentChats = getRecentCachedChats(BACKGROUND_SYNC_CHAT_LIMIT);

  for (const cachedChat of recentChats) {
    if (!client || currentStatus !== 'ready') break;
    try {
      const liveChat = await client.getChatById(cachedChat.id);
      if (!liveChat) continue;
      const mappedChat = mapChatSummary(liveChat);
      const knownTs = Number(cachedChat.lastMessage?.timestamp || cachedChat.timestamp || 0);
      const liveTs = Number(mappedChat.lastMessage?.timestamp || mappedChat.timestamp || 0);

      if (liveTs > knownTs) {
        refreshChatCacheEntry(mappedChat.id, mappedChat);
        const fetched = await liveChat.fetchMessages({ limit: BACKGROUND_SYNC_MSG_LIMIT });
        const mapped = fetched.map(mapMessage).filter((m) => (m.timestamp || 0) > knownTs);
        if (mapped.length > 0) {
          saveMessagesBatch(mapped, cachedChat.id);
          cacheMessagesForChat(cachedChat.id, [...(messageCache.get(cachedChat.id) || []), ...mapped]);
        }
        if (io) io.emit('whatsapp:chat_updated', mappedChat);
      }
    } catch (err) {
      // Per-chat failures are non-fatal
    }
    await new Promise((r) => setTimeout(r, 400)); // throttle between chats
  }
};

const startBackgroundSync = () => {
  if (backgroundSyncTimer) clearInterval(backgroundSyncTimer);
  backgroundSyncTimer = setInterval(() => {
    runBackgroundSync().catch((err) => console.error('Background sync error:', err.message));
  }, BACKGROUND_SYNC_INTERVAL_MS);
  console.log(`🔄 Background sync scheduled every ${BACKGROUND_SYNC_INTERVAL_MS / 1000}s.`);
};

// ─── Puppeteer Heartbeat ───────────────────────────────────────────────────
const HEARTBEAT_INTERVAL_MS = 30 * 1000;
let heartbeatTimer = null;

const startHeartbeat = (io) => {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(async () => {
    if (!client || currentStatus !== 'ready') return;
    try {
      if (!client.pupPage || client.pupPage.isClosed()) throw new Error('Puppeteer page is closed');
      await client.pupPage.evaluate(() => true); // lightweight ping
    } catch (err) {
      console.error(`❌ Heartbeat failure: ${err.message}. Triggering recovery...`);
      isLaunching = false;
      currentStatus = 'disconnected';
      if (backgroundSyncTimer) { clearInterval(backgroundSyncTimer); backgroundSyncTimer = null; }
      io.emit('whatsapp:status', { status: 'disconnected', reason: 'Heartbeat failure — auto-recovering' });
      initializeWhatsApp(io, 0);
    }
  }, HEARTBEAT_INTERVAL_MS);
};

const ensureChatsLoaded = async (force = false) => {
  if (!client) {
    if (cachedChatList.length === 0) {
      cachedChatList = getCachedChatsSnapshot();
      if (cachedChatList.length > 0) chatsLoadedAt = Date.now();
    }
    return cachedChatList;
  }
  const isCacheFresh = !force && cachedChatList.length > 0 && (Date.now() - chatsLoadedAt) < CHAT_CACHE_TTL_MS;
  if (isCacheFresh) return cachedChatList;
  if (chatsLoadPromise) return chatsLoadPromise;

  chatsLoadPromise = loadChatsFromWhatsApp()
    .finally(() => {
      chatsLoadPromise = null;
    });

  return chatsLoadPromise;
};

const getChatsPage = async ({ offset = 0, limit = DEFAULT_CHAT_PAGE_SIZE, search = '', includeArchived = true, chatType = 'all', forceRefresh = false } = {}) => {
  if (!client && !forceRefresh) {
    return getCachedChatsPage({ offset, limit, search, includeArchived, chatType });
  }

  const chats = await ensureChatsLoaded(!!forceRefresh);
  const normalizedSearch = String(search || '').trim().toLowerCase();

  const filtered = chats.filter((chat) => {
    if (!includeArchived && chat.archived) return false;
    if (chatType === 'groups' && !chat.isGroup) return false;
    if (chatType === 'direct' && chat.isGroup) return false;
    if (!normalizedSearch) return true;
    return (chat.name || '').toLowerCase().includes(normalizedSearch) || String(chat.id || '').toLowerCase().includes(normalizedSearch);
  });

  const safeOffset = Math.max(0, Number(offset) || 0);
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || DEFAULT_CHAT_PAGE_SIZE));
  const page = filtered.slice(safeOffset, safeOffset + safeLimit);

  return {
    chats: page,
    total: filtered.length,
    hasMore: filtered.length > safeOffset + safeLimit,
    offset: safeOffset,
    limit: safeLimit
  };
};

const getSessionInfo = async () => {
  if (!client) {
    return { status: currentStatus, connected: false };
  }

  let state = null;
  let version = null;
  try { state = await client.getState(); } catch (err) {}
  try { version = await client.getWWebVersion(); } catch (err) {}

  return {
    status: currentStatus,
    connected: currentStatus === 'ready' || currentStatus === 'authenticated',
    qrReady: currentStatus === 'qr_ready',
    state,
    version,
    info: client.info ? {
      pushname: client.info.pushname,
      wid: serializeChatId(client.info.wid),
      platform: client.info.platform,
      phone: client.info.phone,
      me: client.info.me
    } : null,
    cachedChats: cachedChatList.length
  };
};

const getWhatsAppCapabilities = () => ({
  chats: ['list', 'paginate', 'archive', 'unarchive', 'pin', 'unpin', 'mute', 'unmute', 'markUnread', 'sendSeen', 'typing', 'recording', 'syncHistory', 'clearMessages', 'delete'],
  messages: ['list', 'edit', 'delete', 'react', 'forward', 'star', 'unstar', 'pin', 'unpin', 'info', 'downloadMedia'],
  contacts: ['profile', 'about', 'commonGroups', 'block', 'unblock', 'profilePic', 'businessFlags'],
  groups: ['participants', 'subject', 'description', 'inviteCode'],
  search: ['messages'],
  notes: 'Buttons and lists are deprecated in whatsapp-web.js and are intentionally not surfaced.'
});

const isRetriableInitError = (errorMessage = '') => {
  const msg = String(errorMessage || '').toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('protocol error') ||
    msg.includes('execution context was destroyed') ||
    msg.includes('target closed') ||
    msg.includes('session closed') ||
    msg.includes('navigation')
  );
};

const emptyMessagesPage = (loaded = 0) => ({
  messages: [],
  hasMoreOlder: false,
  loaded: Number(loaded || 0)
});

const toSerializedId = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value._serialized) return value._serialized;
  return String(value);
};

const buildSyntheticLastMessage = (chatId) => {
  const cached = cachedChatList.find((item) => item.id === chatId);
  if (!cached?.lastMessage?.body && !cached?.lastMessage?.timestamp) return null;

  const ts = Number(cached.lastMessage?.timestamp || cached.timestamp || Math.floor(Date.now() / 1000));
  return {
    id: `synthetic:${chatId}:${ts}`,
    body: cached.lastMessage?.body || '',
    fromMe: !!cached.lastMessage?.fromMe,
    from: chatId,
    to: null,
    author: null,
    isAgent: !!cached.lastMessage?.fromMe,
    timestamp: ts,
    type: cached.lastMessage?.type || 'chat',
    ack: Number(cached.lastMessage?.ack || 0),
    hasMedia: false,
    quotedMsg: null,
    summary: cached.lastMessage?.body || ''
  };
};

const fetchMessagesViaStore = async (chatId, totalToFetch) => {
  if (!client?.pupPage || client.pupPage.isClosed()) return [];

  const rawMessages = await client.pupPage.evaluate(async (cid, maxItems) => {
    try {
      if (!window.Store || !window.Store.Chat) return [];

      let chat = window.Store.Chat.get(cid);
      if (!chat && window.Store.Chat.find) {
        try {
          chat = await window.Store.Chat.find(cid);
        } catch (err) {
          chat = null;
        }
      }
      if (!chat || !chat.msgs || !chat.msgs.getModelsArray) return [];

      const models = chat.msgs.getModelsArray();
      const sliceStart = Math.max(0, models.length - maxItems);
      return models.slice(sliceStart).map((m) => {
        const messageId = m?.id?._serialized || m?.id || null;
        const msgType = m?.type || 'chat';
        const mediaTypes = ['image', 'video', 'audio', 'ptt', 'sticker', 'document'];
        const hasMedia = !!(m?.isMedia || mediaTypes.includes(msgType) || m?.directPath);
        return {
          id: messageId,
          body: hasMedia ? (m?.caption || m?.body || '') : (m?.body || ''),
          fromMe: !!m?.id?.fromMe,
          from: m?.from?._serialized || m?.from || cid,
          to: m?.to?._serialized || m?.to || null,
          author: m?.author?._serialized || m?.author || null,
          timestamp: Number(m?.t || 0),
          type: msgType,
          ack: Number(m?.ack || 0),
          hasMedia,
          quotedMsg: m?.quotedMsg ? {
            body: m.quotedMsg.body || m.quotedMsg.caption || '',
            participant: m.quotedMsg.participant?._serialized || m.quotedMsg.participant || null,
            type: m.quotedMsg.type || 'chat'
          } : null
        };
      }).filter((m) => !!m.id);
    } catch (err) {
      return [];
    }
  }, chatId, Math.min(5000, Math.max(1, Number(totalToFetch) || 100)));

  if (!Array.isArray(rawMessages) || rawMessages.length === 0) return [];
  return rawMessages.map((msg) => ({
    ...msg,
    id: toSerializedId(msg.id),
    from: toSerializedId(msg.from),
    to: toSerializedId(msg.to),
    author: toSerializedId(msg.author),
    summary: msg.body || summarizeMessage(msg)
  }));
};

// Helper to check if a sender is a staff member
const checkIfStaff = (id) => {
  if (!id) return false;
  const staff = getStaffList();
  const cleanId = id.split('@')[0];
  return staff.some(s => s.includes(cleanId));
};

// Called by server.js for every new socket connection
const handleNewSocket = (socket) => {
  // Replay current state to late-connecting frontend
  if (currentStatus !== 'initializing') {
    socket.emit('whatsapp:status', { status: currentStatus });
  }
  if (currentStatus !== 'ready') {
    socket.emit('whatsapp:chat_sync_progress', {
      active: false,
      phase: currentStatus,
      progress: 0,
      processed: 0,
      total: 0,
      label: ''
    });
  }
  if (currentQr && currentStatus === 'qr_ready') {
    socket.emit('whatsapp:qr', currentQr);
  }
  if (cachedChatList.length === 0) {
    cachedChatList = getCachedChatsSnapshot();
  }
  if (cachedChatList.length > 0) {
    // Send first batch
    socket.emit('whatsapp:chats_loaded', { 
      chats: cachedChatList.slice(0, DEFAULT_CHAT_PAGE_SIZE), 
      hasMore: cachedChatList.length > DEFAULT_CHAT_PAGE_SIZE,
      total: cachedChatList.length 
    });
  }
  // Send current auto-reply state
  socket.emit('whatsapp:auto_reply_state', { enabled: autoReplyEnabled });
};

// Toggle auto-reply from frontend
const setAutoReply = (enabled) => {
  autoReplyEnabled = enabled;
  console.log(`🤖 Auto-reply ${enabled ? 'ENABLED' : 'DISABLED'}`);
};
const logoutWhatsApp = async (io) => {
  console.log('🚪 Logout requested. Purging session data...');
  try {
    if (client) {
      // 1. Try a clean logout if possible, but don't hang if it fails
      try {
        await Promise.race([
          client.logout(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Logout timeout')), 5000))
        ]);
      } catch (e) { console.log('Notice: Client logout timeout or skipped.'); }
      
      // 2. Hard destroy the browser
      await client.destroy();
    }
  } catch (err) {
    console.error('Logout error:', err.message);
  } finally {
    // 3. WIPE DIRECTORIES IMMEDIATELY
    const authPath = path.join(__dirname, '.wwebjs_auth');
    const cachePath = path.join(__dirname, '.wwebjs_cache');
    
    [authPath, cachePath].forEach(dir => {
      if (fs.existsSync(dir)) {
        console.log(`🧹 Deleting: ${dir}`);
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    // 4. RESET STATE
    client = null;
    currentQr = null;
    currentStatus = 'disconnected';
    cachedChatList = getCachedChatsSnapshot();
    chatsLoadPromise = null;
    chatsLoadedAt = cachedChatList.length > 0 ? Date.now() : 0;
    messageCache.clear();
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    if (backgroundSyncTimer) { clearInterval(backgroundSyncTimer); backgroundSyncTimer = null; }
    
    io.emit('whatsapp:status', { status: 'disconnected' });
    io.emit('whatsapp:chats_loaded', { chats: [], hasMore: false, total: 0 });

    // 5. AUTO-RESTART
    console.log('🔄 Restarting WhatsApp engine...');
    initializeWhatsApp(io);
  }
};

const initializeWhatsApp = async (io, retryCount = 0) => {
  if (isLaunching) {
    console.log('⏳ Initialization already in progress, skipping redundant request.');
    return;
  }

  ioRef = io;
  console.log(`🔌 Starting WhatsApp background connection (Attempt ${retryCount + 1})...`);
  isLaunching = true;
  
  if (client) {
    try { 
      // Safe teardown attempt
      await Promise.race([
        client.destroy(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Destroy timeout')), 5000))
      ]);
    } catch (e) { 
      console.log('⚠️  Standard destroy failed, proceeding to hard cleanup...'); 
    }
    client = null;
  }

  // 🧹 HARD CLEANUP: Clear locks and corrupted browser artifacts
  try {
    const sessionPath = path.join(__dirname, '.wwebjs_auth', 'session');
    const lockFiles = [
      path.join(sessionPath, 'SingletonLock'),
      path.join(sessionPath, 'Default', 'SingletonLock'),
      path.join(sessionPath, 'LOCK'),
      path.join(sessionPath, 'Default', 'LOCK')
    ];
    
    lockFiles.forEach(f => {
      if (fs.existsSync(f)) {
        console.log(`🧹 Removing stale lock: ${f}`);
        try { fs.chmodSync(f, 0o666); fs.unlinkSync(f); } catch (e) {}
      }
    });

    // 🚀 DEEP CLEANUP: Remove corrupted browser-level data that causes boot hangs
    const corruptDirs = [
      path.join(sessionPath, 'Default', 'Service Worker'),
      path.join(sessionPath, 'Default', 'Cache Storage'),
      path.join(sessionPath, 'Default', 'IndexedDB') // Sometimes necessary if DB is locked
    ];

    corruptDirs.forEach(d => {
      if (fs.existsSync(d)) {
        console.log(`🧹 Purging corrupted directory: ${path.basename(d)}`);
        try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {}
      }
    });

    const { exec } = require('child_process');
    // Kill stale browser processes across Linux/macOS names to avoid userDataDir lock errors.
    const browserKillPatterns = [
      'Chromium',
      'Google Chrome',
      'chrome-linux',
      'chrome --user-data-dir=/workspaces/WhatsappClon/backend/.wwebjs_auth/session',
      '/.wwebjs_auth/session --headless',
    ];
    browserKillPatterns.forEach((pattern) => {
      exec(`pkill -f "${pattern}"`, () => {});
    });
    
    // 🚿 Safety delay: Wait 2 seconds for OS filesystems to release handles
    await new Promise(r => setTimeout(r, 2000));
  } catch (err) {
    console.warn('Cleanup warning:', err.message);
  }

  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const hasChrome = fs.existsSync(chromePath);

  client = new Client({
    authStrategy: new LocalAuth({ dataPath: '.wwebjs_auth' }),
    puppeteer: {
      headless: true,
      executablePath: hasChrome ? chromePath : undefined, // 🚀 FORCE SYSTEM CHROME ON MAC
      protocolTimeout: 300000, 
      args: [
        '--no-sandbox', 
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-extensions'
      ]
    }
  });

  // Watchdog timer to detect stalls during initialization
  currentStatus = 'initializing'; // Explicitly set to ensure watchdog catches it
  const initTimeout = setTimeout(() => {
    if (currentStatus === 'initializing' || currentStatus === 'loading') {
      console.error('❌ Initialization STALLED (Watchdog triggered). Triggering smart recovery...');
      isLaunching = false;
      if (retryCount < 3) initializeWhatsApp(io, retryCount + 1);
    }
  }, 180000); // 3 minute watchdog

  client.on('qr', (qr) => {
    clearTimeout(initTimeout);
    isLaunching = false;
    console.log('📱 QR Code ready — open Setup tab to scan!');
    currentQr = qr;
    currentStatus = 'qr_ready';
    emitChatSyncProgress(io, { active: false, phase: 'qr_ready', progress: 0, label: '' });
    io.emit('whatsapp:qr', qr);
  });

  client.on('loading_screen', (percent, message) => {
    currentStatus = 'loading';
    io.emit('whatsapp:status', { status: 'loading', percent, message });
  });

  client.on('authenticated', () => {
    clearTimeout(initTimeout);
    isLaunching = false;
    console.log('🔐 Authenticated via saved session.');
    currentStatus = 'authenticated';
    currentQr = null;
    emitChatSyncProgress(io, { active: true, phase: 'authenticated', progress: 5, label: 'WhatsApp authenticated. Preparing chats...' });
    io.emit('whatsapp:status', { status: 'authenticated' });
  });
  client.on('ready', async () => {
    clearTimeout(initTimeout);
    isLaunching = false;
    console.log('✅ WhatsApp READY. Loading chat cache...');
    currentStatus = 'ready';
    currentQr = null;
    io.emit('whatsapp:status', { status: 'ready' });

    try {
      emitChatSyncProgress(io, { active: true, phase: 'loading_cached', progress: 10, label: 'Preparing saved chats...' });
      if (cachedChatList.length === 0) {
        cachedChatList = getCachedChatsSnapshot();
      }

      if (cachedChatList.length > 0) {
        emitChatSyncProgress(io, {
          active: true,
          phase: 'loading_cached',
          progress: 20,
          processed: Math.min(DEFAULT_CHAT_PAGE_SIZE, cachedChatList.length),
          total: cachedChatList.length,
          label: `Loaded ${cachedChatList.length} saved chats from database.`
        });
        io.emit('whatsapp:chats_loaded', {
          chats: cachedChatList.slice(0, DEFAULT_CHAT_PAGE_SIZE),
          hasMore: cachedChatList.length > DEFAULT_CHAT_PAGE_SIZE,
          total: cachedChatList.length,
          offset: 0,
          limit: DEFAULT_CHAT_PAGE_SIZE,
          isAppend: false
        });
      }

      if (cachedChatList.length === 0 || shouldRunFullChatSync()) {
        emitChatSyncProgress(io, { active: true, phase: 'loading_whatsapp', progress: 35, label: 'Loading chat list from WhatsApp...' });
        await ensureChatsLoaded(true);
        markFullChatSync();
        emitChatSyncProgress(io, {
          active: true,
          phase: 'loading_whatsapp',
          progress: 65,
          processed: cachedChatList.length,
          total: cachedChatList.length,
          label: `Loaded ${cachedChatList.length} chats from WhatsApp.`
        });
      }

      await primeRecentMessagesCache(io);

      const firstPage = await getChatsPage({ offset: 0, limit: DEFAULT_CHAT_PAGE_SIZE, includeArchived: true });
      io.emit('whatsapp:chats_loaded', firstPage);
      emitChatSyncProgress(io, {
        active: false,
        phase: 'ready',
        progress: 100,
        processed: firstPage.chats.length,
        total: firstPage.total,
        label: `Chats ready (${firstPage.total} total).`
      });

      setTimeout(() => {
        syncAvatarsForBatch(firstPage.chats).catch(e => console.error('Sync process error:', e.message));
      }, 3000);

      // Start background workers
      startHeartbeat(io);
      startBackgroundSync();
    } catch (err) {
      console.error('❌ Chat cache load failed:', err.message);
      io.emit('whatsapp:chats_loaded', { chats: [], hasMore: false, total: 0 });
    }
  });

  client.on('auth_failure', (msg) => {
    isLaunching = false;
    currentStatus = 'auth_failure';
    emitChatSyncProgress(io, { active: false, phase: 'auth_failure', progress: 0, label: msg || 'Authentication failed.' });
    io.emit('whatsapp:status', { status: 'auth_failure', message: msg });
  });

  client.on('disconnected', (reason) => {
    console.log('⚠️  Disconnected:', reason);
    isLaunching = false;
    currentStatus = 'disconnected';
    currentQr = null;
    cachedChatList = getCachedChatsSnapshot();
    chatsLoadPromise = null;
    chatsLoadedAt = cachedChatList.length > 0 ? Date.now() : 0;
    messageCache.clear();
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    if (backgroundSyncTimer) { clearInterval(backgroundSyncTimer); backgroundSyncTimer = null; }
    emitChatSyncProgress(io, { active: false, phase: 'disconnected', progress: 0, label: reason || 'WhatsApp disconnected.' });
    io.emit('whatsapp:status', { status: 'disconnected', reason });
  });

  // 📥 Incoming Message
  client.on('message', async (msg) => {
    if (msg.from === 'status@broadcast') return;

    console.log(`📩 New live message from ${msg.from} (Type: ${msg.type})`);
    const mapped = mapMessage(msg);
    const chatId = mapped.from;
    
    // Instant Push for thread and sidebar
    io.emit('whatsapp:new_message', mapped);
    mergeMessageIntoCache(chatId, mapped);

    // AI Classification (runs in background, only for text/caption)
    if (msg.type === 'chat' || msg.caption) {
      processMessage(msg.body || msg.caption).then(async (aiResult) => {
        if (!aiResult) return;
        
        let sentMsgId = null;
        if (autoReplyEnabled) {
          try {
            const sent = await client.sendMessage(msg.from, aiResult.reply);
            sentMsgId = sent.id._serialized;
          } catch (err) { console.error('Auto-reply failed:', err.message); }
        }

        const savedData = await saveMessage({
          id: msg.id._serialized, 
          from: msg.from, 
          body: msg.body || msg.caption,
          fromMe: false,
          isAgent: mapped.isAgent,
          timestamp: msg.timestamp,
          category: aiResult.category, 
          aiReply: aiResult.reply, 
          aiReplyMsgId: sentMsgId
        });

        io.emit('whatsapp:message_classified', {
          ...savedData,
          autoReplySent: !!sentMsgId,
        });
      });
    }

    // Update internal cache
    updateChatCache(chatId, mapped);

    if (!cachedChatList.some((item) => item.id === chatId)) {
      try {
        const liveChat = await client.getChatById(chatId);
        if (liveChat) {
          refreshChatCacheEntry(chatId, mapChatSummary(liveChat));
        }
      } catch (err) {}
    }
  });

  // 📤 Outgoing Message (Sent from phone or other dashboards)
  client.on('message_create', async (msg) => {
    if (!msg.fromMe) return; 
    
    const mapped = mapMessage(msg);
    io.emit('whatsapp:new_message', mapped);
    mergeMessageIntoCache(mapped.to, mapped);

    // Save outgoing agent message to DB
    await saveMessage({
      id: msg.id._serialized,
      from: msg.to, // in DB we track the 'chat' as from
      body: msg.body,
      fromMe: true,
      isAgent: true,
      timestamp: msg.timestamp,
      status: msg.ack
    });

    updateChatCache(msg.to, mapped);

    if (!cachedChatList.some((item) => item.id === msg.to)) {
      try {
        const liveChat = await client.getChatById(msg.to);
        if (liveChat) {
          refreshChatCacheEntry(msg.to, mapChatSummary(liveChat));
        }
      } catch (err) {}
    }
  });

  function updateChatCache(chatId, mapped) {
    refreshChatCacheEntry(chatId, {
      lastMessage: { body: mapped.summary, fromMe: mapped.fromMe, timestamp: mapped.timestamp, type: mapped.type, ack: mapped.ack },
      timestamp: mapped.timestamp,
      unreadCount: mapped.fromMe ? undefined : ((cachedChatList.find((c) => c.id === chatId)?.unreadCount || 0) + 1)
    });
  }

  client.on('message_ack', async (msg, ack) => {
    const updated = await updateStatus(msg.id._serialized, ack);
    if (updated) {
      io.emit('whatsapp:message_status_update', { id: updated.id, status: ack });
    }
  });

  console.log('🚀 Launching Puppeteer...');
  client.initialize().catch(err => {
    isLaunching = false;
    if (initTimeout) clearTimeout(initTimeout);
    console.error('❌ Client init failed:', err.message);
    if (retryCount < 5 && isRetriableInitError(err.message)) {
      const delayMs = Math.min(15000, 5000 + (retryCount * 2000));
      console.log(`🔄 Retrying due to transient startup error in ${Math.round(delayMs / 1000)}s...`);
      emitChatSyncProgress(io, { active: true, phase: 'retrying', progress: 2, label: 'Retrying WhatsApp startup...' });
      setTimeout(() => initializeWhatsApp(io, retryCount + 1), delayMs);
    } else {
      currentStatus = 'error';
      emitChatSyncProgress(io, { active: false, phase: 'error', progress: 0, label: err.message });
      io.emit('whatsapp:status', { status: 'error', message: err.message });
      io.emit('whatsapp:error', { error: err.message });
    }
  });
};

// Background refresh: fetch latest messages from WA and emit to requesting socket if provided
const refreshChatMessagesInBackground = async (chatId, limit, targetSocketId = null) => {
  const io = ioRef;
  if (!client || !io) return;
  if (refreshInFlight.has(chatId)) return;

  const refreshPromise = (async () => {
    try {
      const chat = await client.getChatById(chatId);
      if (!chat) return;
      const fetched = await chat.fetchMessages({ limit: Math.min(200, limit + 20) });
      if (!Array.isArray(fetched) || fetched.length === 0) return;
      const mapped = fetched.map(mapMessage).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      cacheMessagesForChat(chatId, mapped);
      saveMessagesBatch(mapped, chatId);
      const page = mapped.slice(-limit);

      const payload = {
        chatId,
        messages: page,
        hasMoreOlder: mapped.length > limit,
        loaded: page.length,
        refreshedAt: Date.now()
      };

      if (targetSocketId) {
        io.to(targetSocketId).emit('whatsapp:messages_refreshed', payload);
      } else {
        io.emit('whatsapp:messages_refreshed', payload);
      }
    } catch (err) {
      // Silent — DB data already served to client
    } finally {
      refreshInFlight.delete(chatId);
    }
  })();

  refreshInFlight.set(chatId, refreshPromise);
};

// Fetch messages for a specific chat (called from server.js per socket)
// `before` is the count of newest messages already loaded on the client.
const fetchChatMessages = async (chatId, options = {}) => {
  const limit = Number(options?.limit) || 40;
  const before = Math.max(0, Number(options?.before) || 0);
  const refreshTargetSocketId = options?.refreshTargetSocketId || null;

  // DB-first: serve cached data immediately for initial loads, refresh async in background
  if (!client) {
    return getMessagesPage(chatId, { limit, before });
  }

  if (before <= 0) {
    // Check in-memory cache first, then DB
    const inMemory = messageCache.get(chatId) || [];
    const dbPage = inMemory.length > 0
      ? { messages: inMemory.slice(-limit), hasMoreOlder: inMemory.length > limit, loaded: Math.min(limit, inMemory.length) }
      : getMessagesPage(chatId, { limit, before });

    if (dbPage.messages.length > 0) {
      // Return cached data immediately; refresh from WhatsApp in the background
      setImmediate(() => refreshChatMessagesInBackground(chatId, limit, refreshTargetSocketId));
      return dbPage;
    }

    // No cached data — fall through to live fetch below
  }

  try {
    const chat = await client.getChatById(chatId);
    if (!chat) {
      const fromDb = getMessagesPage(chatId, { limit, before });
      if (fromDb.messages.length > 0) return fromDb;
      if (before > 0) return emptyMessagesPage(before);
      const synthetic = buildSyntheticLastMessage(chatId);
      return synthetic ? { messages: [synthetic], hasMoreOlder: false, loaded: 1 } : emptyMessagesPage(0);
    }
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 40));
    const safeBefore = Math.min(5000, before);
    const totalToFetch = Math.min(5000, safeBefore + safeLimit);

    let fetchedMessages;
    try {
      fetchedMessages = await chat.fetchMessages({ limit: totalToFetch });
    } catch (err) {
      try {
        await chat.syncHistory();
        fetchedMessages = await chat.fetchMessages({ limit: totalToFetch });
      } catch (retryErr) {
        fetchedMessages = await fetchMessagesViaStore(chatId, totalToFetch);
        if (!Array.isArray(fetchedMessages) || fetchedMessages.length === 0) {
          throw retryErr;
        }
      }
    }
    const mappedMessages = fetchedMessages.map(mapMessage).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    cacheMessagesForChat(chatId, mappedMessages);

    let pageResult;

    if (safeBefore <= 0) {
      const latestChunk = mappedMessages.slice(-safeLimit);
      pageResult = {
        messages: latestChunk,
        hasMoreOlder: mappedMessages.length > safeLimit,
        loaded: Math.min(safeLimit, mappedMessages.length)
      };
    } else {
      const cutIndex = Math.max(0, mappedMessages.length - safeBefore);
      const olderChunk = mappedMessages.slice(Math.max(0, cutIndex - safeLimit), cutIndex);
      const hasMoreOlder = Math.max(0, cutIndex - safeLimit) > 0;

      pageResult = {
        messages: olderChunk,
        hasMoreOlder,
        loaded: safeBefore + olderChunk.length
      };
    }

    if (pageResult.messages.length > 0) {
      saveMessagesBatch(pageResult.messages, chatId);
    } else if (safeBefore <= 0) {
      const synthetic = buildSyntheticLastMessage(chatId);
      if (synthetic) {
        pageResult = {
          messages: [synthetic],
          hasMoreOlder: false,
          loaded: 1
        };
      }
    }

    historyFetchFailures.delete(chatId);

    return pageResult;
  } catch (err) {
    const previousFailures = historyFetchFailures.get(chatId) || 0;
    historyFetchFailures.set(chatId, previousFailures + 1);
    if (previousFailures === 0) {
      console.warn(`⚠️ fetchChatMessages fallback for ${chatId}: ${err.message}`);
    }
    const dbFallback = getMessagesPage(chatId, { limit, before });
    if (dbFallback.messages.length > 0) {
      return dbFallback;
    }

    if (before <= 0) {
      const synthetic = buildSyntheticLastMessage(chatId);
      if (synthetic) {
        return {
          messages: [synthetic],
          hasMoreOlder: false,
          loaded: 1
        };
      }
    }

    const fallback = messageCache.get(chatId) || [];
    if (before > 0) {
      const cutIndex = Math.max(0, fallback.length - before);
      const olderChunk = fallback.slice(Math.max(0, cutIndex - limit), cutIndex);
      return {
        messages: olderChunk,
        hasMoreOlder: Math.max(0, cutIndex - limit) > 0,
        loaded: before + olderChunk.length
      };
    }
    const firstPage = fallback.slice(-Math.max(1, Number(limit) || 40));
    return {
      messages: firstPage,
      hasMoreOlder: fallback.length > firstPage.length,
      loaded: firstPage.length
    };
  }
};

const searchMessages = async (query, options = {}) => {
  if (!client || !query) return [];
  try {
    const results = await client.searchMessages(query, {
      page: Number(options.page) || 1,
      limit: Math.min(100, Math.max(1, Number(options.limit) || 20)),
      chatId: options.chatId || undefined
    });
    return results.map(mapMessage);
  } catch (err) {
    console.error('❌ searchMessages error:', err.message);
    return [];
  }
};

const getMessageMedia = async (msgId) => {
  if (!client) return null;
  try {
    const msg = await client.getMessageById(msgId);
    if (!msg || !msg.hasMedia) return null;
    const media = await msg.downloadMedia();
    return media;
  } catch (err) {
    console.error('❌ Failed to download media for', msgId, err.message);
    return null;
  }
};

const sendMessage = async (chatId, body) => {
  if (!client) return null;
  try {
    const sent = await client.sendMessage(chatId, body);
    return {
      id: sent.id._serialized,
      body: sent.body,
      fromMe: true,
      timestamp: sent.timestamp,
      ack: sent.ack
    };
  } catch (err) {
    console.error('❌ sendMessage error:', err.message);
    throw err;
  }
};

const sendMedia = async (chatId, filePath, fileName, caption) => {
  if (!client) return null;
  try {
    const media = MessageMedia.fromFilePath(filePath);
    if (fileName) media.filename = fileName;
    
    const sent = await client.sendMessage(chatId, media, { caption });
    return {
      id: sent.id._serialized,
      body: sent.body || caption || '[Media]',
      fromMe: true,
      timestamp: sent.timestamp,
      ack: sent.ack
    };
  } catch (err) {
    console.error('❌ sendMedia error:', err.message);
    throw err;
  }
};

const getProfilePic = async (id) => {
  if (!client || !client.pupPage || client.pupPage.isClosed()) return null;
  const now = Date.now();
  if (avatarUrlCache[id] && (now - avatarUrlCache[id].timestamp < 6 * 60 * 60 * 1000)) {
    return avatarUrlCache[id].url;
  }
  
  try {
    let lookupId = id;
    if (!id.includes('@')) lookupId = `${id}@c.us`;
    
    // Safety check on page
    if (client.pupPage.isClosed()) return null;

    const base64Data = await client.pupPage.evaluate(async (cid) => {
      try {
        if (!window.Store || !window.Store.ProfilePic || !window.Store.WidFactory) return null;
        const wid = window.Store.WidFactory.createWid(cid);
        
        let pic = await window.Store.ProfilePic.requestProfilePicFromServer(wid);
        if (!pic) pic = await window.Store.ProfilePic.profilePicFind(wid);
        
        const url = pic ? (pic.eurl || pic.img || pic.imgFull) : null;
        if (!url) return null;

        const response = await fetch(url);
        const blob = await response.blob();
        return await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.readAsDataURL(blob);
        });
      } catch (e) { return null; }
    }, lookupId).catch(() => null);

    if (base64Data) {
      avatarUrlCache[id] = { url: base64Data, timestamp: now };
    }
    return base64Data;
  } catch (err) {
    return null;
  }
};

/**
 * Sequential background sync for a batch of chat avatars
 * Processed slowly to avoid protocol crashes
 */
const syncAvatarsForBatch = async (chats) => {
  console.log(`🖼️  Sequentially fetching avatars for ${chats.length} chats...`);
  
  for (const chat of chats) {
    if (!client || !client.pupPage || client.pupPage.isClosed()) break;
    
    try {
      await getProfilePic(chat.id);
      // Staggered delay: 800ms between each chat to keep protocol stable
      await new Promise(r => setTimeout(r, 800));
    } catch (e) {
      console.warn(`⚠️ Sync skipped for ${chat.id}:`, e.message);
    }
  }
  console.log('🖼️  Avatar sync complete.');
};

const getChatMetadata = async (chatId) => {
  if (!client) return null;
  try {
    const chat = await client.getChatById(chatId);
    if (!chat) return null;
    let metadata = {
      isGroup: chat.isGroup,
      archived: !!chat.archived,
      pinned: !!chat.pinned,
      muted: !!chat.isMuted,
      muteExpiration: chat.muteExpiration || 0,
      unreadCount: chat.unreadCount || 0,
      description: chat.isGroup ? chat.description : '',
      participants: []
    };

    if (chat.isGroup) {
      metadata.participants = chat.participants.map(p => ({
        id: p.id._serialized,
        isAdmin: p.isAdmin,
        isSuperAdmin: p.isSuperAdmin
      }));
    }

    return metadata;
  } catch (err) {
    return null;
  }
};

const getChatContactInfo = async (chatId) => {
  if (!client) return null;
  const chat = await client.getChatById(chatId);
  if (!chat) return null;
  const contact = await chat.getContact();
  if (!contact) return null;

  let about = null;
  let profilePicUrl = null;
  let commonGroups = [];
  try { about = await contact.getAbout(); } catch (err) {}
  try { profilePicUrl = await contact.getProfilePicUrl(); } catch (err) {}
  try { commonGroups = await contact.getCommonGroups(); } catch (err) {}

  return {
    id: serializeChatId(contact.id),
    name: contact.name,
    pushname: contact.pushname,
    shortName: contact.shortName,
    number: contact.number,
    isBusiness: !!contact.isBusiness,
    isEnterprise: !!contact.isEnterprise,
    isBlocked: !!contact.isBlocked,
    isGroup: !!contact.isGroup,
    isMyContact: !!contact.isMyContact,
    isUser: !!contact.isUser,
    about,
    profilePicUrl,
    commonGroups: (commonGroups || []).map((group) => ({
      id: serializeChatId(group.id),
      name: group.name || group.formattedTitle || serializeChatId(group.id)
    }))
  };
};

const setContactBlocked = async (chatId, blocked) => {
  if (!client) throw new Error('WhatsApp client not ready');
  const chat = await client.getChatById(chatId);
  if (!chat) throw new Error('Chat not found');
  const contact = await chat.getContact();
  if (!contact) throw new Error('Contact not found');
  if (blocked) await contact.block();
  else await contact.unblock();
  return getChatContactInfo(chatId);
};

const performChatAction = async (chatId, payload = {}) => {
  if (!client) throw new Error('WhatsApp client not ready');
  const action = payload.action;
  const chat = await client.getChatById(chatId);
  if (!chat) throw new Error('Chat not found');

  switch (action) {
    case 'archive':
      await chat.archive();
      break;
    case 'unarchive':
      await chat.unarchive();
      break;
    case 'pin':
      await chat.pin();
      break;
    case 'unpin':
      await chat.unpin();
      break;
    case 'mute': {
      const unmuteAt = payload.unmuteAt ? new Date(payload.unmuteAt) : (payload.minutes ? new Date(Date.now() + (Number(payload.minutes) * 60 * 1000)) : undefined);
      await chat.mute(unmuteAt);
      break;
    }
    case 'unmute':
      await chat.unmute();
      break;
    case 'markUnread':
      await chat.markUnread();
      break;
    case 'sendSeen':
      await chat.sendSeen();
      break;
    case 'typing':
      await chat.sendStateTyping();
      break;
    case 'recording':
      await chat.sendStateRecording();
      break;
    case 'clearState':
      await chat.clearState();
      break;
    case 'syncHistory':
      await chat.syncHistory();
      break;
    case 'clearMessages':
      await chat.clearMessages();
      messageCache.delete(chatId);
      break;
    case 'delete':
      await chat.delete();
      cachedChatList = cachedChatList.filter((item) => item.id !== chatId);
      messageCache.delete(chatId);
      return { success: true, deleted: true };
    default:
      throw new Error(`Unsupported chat action: ${action}`);
  }

  const refreshed = mapChatSummary(await client.getChatById(chatId));
  refreshChatCacheEntry(chatId, refreshed);
  return refreshed;
};

const performMessageAction = async (messageId, payload = {}) => {
  if (!client) throw new Error('WhatsApp client not ready');
  const action = payload.action;
  const message = await client.getMessageById(messageId);
  if (!message) throw new Error('Message not found');

  switch (action) {
    case 'delete':
      await message.delete(!!payload.forEveryone, !!payload.clearMedia);
      return { success: true };
    case 'edit': {
      if (!payload.body) throw new Error('body is required');
      const edited = await message.edit(payload.body);
      return edited ? mapMessage(edited) : { success: true };
    }
    case 'react':
      await message.react(payload.reaction || '👍');
      return { success: true };
    case 'forward': {
      if (!payload.toChatId) throw new Error('toChatId is required');
      const targetChat = await client.getChatById(payload.toChatId);
      if (!targetChat) throw new Error('Target chat not found');
      await message.forward(targetChat);
      return { success: true };
    }
    case 'star':
      await message.star();
      return { success: true };
    case 'unstar':
      await message.unstar();
      return { success: true };
    case 'pin':
      await message.pin(Number(payload.duration) || 24);
      return { success: true };
    case 'unpin':
      await message.unpin();
      return { success: true };
    case 'info':
      return await message.getInfo();
    default:
      throw new Error(`Unsupported message action: ${action}`);
  }
};

const manageGroupParticipants = async (chatId, payload = {}) => {
  if (!client) throw new Error('WhatsApp client not ready');
  const group = await client.getChatById(chatId);
  if (!group?.isGroup) throw new Error('Group chat not found');
  const participantIds = Array.isArray(payload.participantIds) ? payload.participantIds : [payload.participantId].filter(Boolean);
  if (participantIds.length === 0) throw new Error('participantIds required');

  switch (payload.action) {
    case 'add':
      await group.addParticipants(participantIds);
      break;
    case 'remove':
      await group.removeParticipants(participantIds);
      break;
    case 'promote':
      await group.promoteParticipants(participantIds);
      break;
    case 'demote':
      await group.demoteParticipants(participantIds);
      break;
    default:
      throw new Error(`Unsupported participant action: ${payload.action}`);
  }

  return getChatMetadata(chatId);
};

const updateGroupSettings = async (chatId, payload = {}) => {
  if (!client) throw new Error('WhatsApp client not ready');
  const group = await client.getChatById(chatId);
  if (!group?.isGroup) throw new Error('Group chat not found');

  if (typeof payload.subject === 'string') await group.setSubject(payload.subject);
  if (typeof payload.description === 'string') await group.setDescription(payload.description);
  if (typeof payload.messagesAdminsOnly === 'boolean') await group.setMessagesAdminsOnly(payload.messagesAdminsOnly);
  if (typeof payload.infoAdminsOnly === 'boolean') await group.setInfoAdminsOnly(payload.infoAdminsOnly);

  return getChatMetadata(chatId);
};

const getGroupInviteCode = async (chatId) => {
  if (!client) throw new Error('WhatsApp client not ready');
  const group = await client.getChatById(chatId);
  if (!group?.isGroup) throw new Error('Group chat not found');
  const inviteCode = await group.getInviteCode();
  return { inviteCode };
};

const getClient = () => client;
const getCachedChats = () => cachedChatList;

module.exports = { 
  initializeWhatsApp, 
  handleNewSocket, 
  setAutoReply, 
  getChatsPage,
  getSessionInfo,
  getWhatsAppCapabilities,
  fetchChatMessages, 
  searchMessages,
  getMessageMedia, 
  getClient, 
  getCachedChats,
  sendMessage,
  sendMedia,
  getProfilePic,
  getChatMetadata,
  getChatContactInfo,
  setContactBlocked,
  performChatAction,
  performMessageAction,
  manageGroupParticipants,
  updateGroupSettings,
  getGroupInviteCode,
  logoutWhatsApp,
  // CRM API
  getTicket,
  updateTicket,
  getRemarksForChat,
  addRemark,
  getStaffList,
  saveStaffList
};
