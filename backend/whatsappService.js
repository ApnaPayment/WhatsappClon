const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const { processMessage } = require('./aiService');
const { 
  saveMessage, saveMessagesBatch, saveChatsBatch, getCachedChats: getPersistedChats, getCachedChatsPage,
  getRecentCachedChats, hasMessagesForChat, getMessagesPage, getSetting, setSetting, updateStatus, getTicket, updateTicket, 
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
const RECENT_MESSAGE_SYNC_LIMIT = 80;
const FULL_CHAT_SYNC_INTERVAL_SEC = 12 * 60 * 60;
const MESSAGE_REFRESH_COOLDOWN_MS = 15000;
const AVATAR_DEBUG_ENABLED = ['1', 'true', 'yes', 'on'].includes(String(process.env.DEBUG_AVATAR || '').toLowerCase());
const historyFetchFailures = new Map();
const refreshInFlight = new Map();
const refreshLastRunAt = new Map();
const CHAT_LOAD_RETRY_ATTEMPTS = 4;
const CHAT_LOAD_RETRY_DELAY_MS = 2000;
const DESTRUCTIVE_SESSION_REPAIR_RETRY = 3;
const HISTORY_DEBUG_ENABLED = ['1', 'true', 'yes', 'on'].includes(String(process.env.DEBUG_HISTORY || '').toLowerCase());
const HISTORY_DEBUG_CHAT_ID = String(process.env.DEBUG_HISTORY_CHAT_ID || '').trim();

const shouldLogHistoryDebug = (chatId) => {
  if (!HISTORY_DEBUG_ENABLED) return false;
  if (!HISTORY_DEBUG_CHAT_ID) return true;
  return String(chatId || '') === HISTORY_DEBUG_CHAT_ID;
};

const historyDebugLog = (chatId, stage, details = {}) => {
  if (!shouldLogHistoryDebug(chatId)) return;
  try {
    console.log(`[history-debug] chat=${chatId} stage=${stage} ${JSON.stringify(details)}`);
  } catch (_) {
    console.log(`[history-debug] chat=${chatId} stage=${stage}`);
  }
};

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
  const timestamp = toUnixSeconds(msg?.timestamp || msg?._data?.t, Math.floor(Date.now() / 1000));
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

const resolveGroupName = (chat) => {
  // For groups, prefer the explicit subject over formattedTitle which can be a participant list
  if (chat?.isGroup) {
    const subject = chat?.groupMetadata?.subject || chat?._data?.subject;
    if (subject) return subject;
  }
  const title = chat?.formattedTitle || chat?.name || '';
  // Detect participant-list fallback: long comma-separated strings are not real names
  if (chat?.isGroup && title.length > 60 && (title.match(/,/g) || []).length > 3) {
    return chat?.id?.user || serializeChatId(chat?.id);
  }
  return title || chat?.id?.user || serializeChatId(chat?.id);
};

const mapChatSummary = (chat) => ({
  id: serializeChatId(chat?.id),
  name: resolveGroupName(chat),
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

const isConversationChatId = (chatId) => {
  if (!chatId || typeof chatId !== 'string') return false;
  return chatId.endsWith('@c.us') || chatId.endsWith('@g.us');
};

const isDetachedFrameError = (err) => {
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('detached frame') || msg.includes('execution context was destroyed');
};

const isChatLoadingRuntimeError = (err) => {
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('waitforchatloading') || msg.includes('cannot read properties of undefined');
};

const cacheMessagesForChat = (chatId, messages) => {
  if (!chatId || !Array.isArray(messages)) return;
  const deduped = new Map();
  const existing = messageCache.get(chatId) || [];

  // Merge with existing cache to avoid accidental history shrink when WA returns a short slice.
  [...existing, ...messages].forEach((message) => {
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

let _chatCacheDirty = false;
let _chatCacheFlushTimer = null;
const CHAT_CACHE_FLUSH_MS = 500;

const scheduleChatCacheFlush = () => {
  if (_chatCacheFlushTimer) return;
  _chatCacheDirty = true;
  _chatCacheFlushTimer = setTimeout(() => {
    _chatCacheFlushTimer = null;
    if (!_chatCacheDirty) return;
    _chatCacheDirty = false;
    cachedChatList.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }, CHAT_CACHE_FLUSH_MS);
};

const refreshChatCacheEntry = (chatId, partial) => {
  if (!chatId) return;
  const idx = cachedChatList.findIndex((item) => item.id === chatId);
  if (idx === -1) {
    cachedChatList.unshift({ id: chatId, ...partial });
  } else {
    cachedChatList[idx] = { ...cachedChatList[idx], ...partial };
  }
  scheduleChatCacheFlush();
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
  let bestChats = [];

  console.log('📚 Loading chat list from WhatsApp...');

  for (let attempt = 1; attempt <= CHAT_LOAD_RETRY_ATTEMPTS; attempt += 1) {
    chats = await client.getChats();
    if (Array.isArray(chats) && chats.length > bestChats.length) {
      bestChats = chats;
    }

    if (attempt < CHAT_LOAD_RETRY_ATTEMPTS) {
      if (!Array.isArray(chats) || chats.length === 0) {
        console.warn(`⚠️ Chat list empty on attempt ${attempt}; retrying...`);
      }
      await new Promise((resolve) => setTimeout(resolve, CHAT_LOAD_RETRY_DELAY_MS));
    }
  }

  const fetchedChats = (bestChats || [])
    .map(mapChatSummary)
    .filter((chat) => !!chat.id)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const existingChats = getCachedChatsSnapshot();
  const mergedById = new Map();

  existingChats.forEach((chat) => {
    if (chat?.id) mergedById.set(chat.id, chat);
  });

  fetchedChats.forEach((chat) => {
    if (!chat?.id) return;
    const existing = mergedById.get(chat.id);
    mergedById.set(chat.id, {
      ...(existing || {}),
      ...chat,
      // Preserve previous lastMessage if WA returns a sparse chat snapshot without one.
      lastMessage: chat.lastMessage || existing?.lastMessage || null,
      timestamp: Number(chat.timestamp || chat.lastMessage?.timestamp || existing?.timestamp || 0)
    });
  });

  cachedChatList = [...mergedById.values()]
    .filter((chat) => !!chat?.id)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  chatsLoadedAt = Date.now();
  persistChatCache(cachedChatList);
  if (fetchedChats.length < existingChats.length) {
    console.warn(`⚠️ WhatsApp returned fewer chats than DB snapshot (${fetchedChats.length} < ${existingChats.length}); merged cache retained ${cachedChatList.length} chats.`);
  }
  console.log(`💾 Cached ${cachedChatList.length} chats in DB (fetched ${fetchedChats.length}).`);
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
    if (!isConversationChatId(cachedChat.id)) continue;

    const alreadyPersisted = hasMessagesForChat(cachedChat.id);
    if (cachedChat.isGroup && alreadyPersisted) {
      continue;
    }

    try {
      const liveChat = await client.getChatById(cachedChat.id);
      if (!liveChat) continue;

      const mappedChat = mapChatSummary(liveChat);
      refreshChatCacheEntry(mappedChat.id, mappedChat);

      const knownTimestamp = Number(cachedChat.lastMessage?.timestamp || cachedChat.timestamp || 0);
      const liveTimestamp = Number(mappedChat.lastMessage?.timestamp || mappedChat.timestamp || 0);
      const shouldFetchMessages = (liveTimestamp > knownTimestamp) || !alreadyPersisted;
      if (!shouldFetchMessages) continue;

      const mappedMessages = await fetchChatMessagesRobust(liveChat, mappedChat.id, RECENT_MESSAGE_SYNC_LIMIT);
      cacheMessagesForChat(mappedChat.id, mappedMessages);
      saveMessagesBatch(mappedMessages, mappedChat.id);
      historyFetchFailures.delete(mappedChat.id);
    } catch (err) {
      const previousFailures = historyFetchFailures.get(cachedChat.id) || 0;
      historyFetchFailures.set(cachedChat.id, previousFailures + 1);
      if (previousFailures === 0) {
        console.warn(`⚠️ Recent sync skipped for ${cachedChat.id}: ${err.message}`);
      }
      if (isChatLoadingRuntimeError(err)) {
        continue;
      }
      if (isDetachedFrameError(err)) {
        console.warn('⚠️ Recent sync paused due to detached browser frame. Will continue on next cycle.');
        break;
      }
    }

    emitChatSyncProgress(io, {
      phase: 'syncing_recent',
      progress: 70 + Math.round(((index + 1) / recentChats.length) * 25),
      processed: index + 1,
      total: recentChats.length,
      label: `Refreshing recent conversations (${index + 1}/${recentChats.length})...`
    });

    // Throttle per-chat history fetches to keep browser context stable.
    await new Promise((r) => setTimeout(r, 140));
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

const STARTUP_SYNC_CAP = 75; // only sync the 75 most-recent chats on startup to stay within memory/time budget
const BACKGROUND_SYNC_CHAT_CAP = 100;

const primeRecentMessagesCache = async (io) => {
  const recentChats = getRecentCachedChats(STARTUP_SYNC_CAP).filter((chat) => isConversationChatId(chat?.id));
  await syncRecentChatConversations(io, recentChats);
};

// ─── Background Sync (incremental, every 5 min) ───────────────────────────
const BACKGROUND_SYNC_INTERVAL_MS = 5 * 60 * 1000;
const BACKGROUND_SYNC_MSG_LIMIT = 30;
let backgroundSyncTimer = null;

const runBackgroundSync = async () => {
  if (!client || currentStatus !== 'ready') return;
  const io = ioRef;
  const recentChats = getRecentCachedChats(BACKGROUND_SYNC_CHAT_CAP).filter((chat) => isConversationChatId(chat?.id));

  for (const cachedChat of recentChats) {
    if (!client || currentStatus !== 'ready') break;
    const alreadyPersisted = hasMessagesForChat(cachedChat.id);
    if (cachedChat.isGroup && alreadyPersisted) {
      continue;
    }
    try {
      const liveChat = await client.getChatById(cachedChat.id);
      if (!liveChat) continue;
      const mappedChat = mapChatSummary(liveChat);
      refreshChatCacheEntry(mappedChat.id, mappedChat);
      const knownTs = Number(cachedChat.lastMessage?.timestamp || cachedChat.timestamp || 0);
      const liveTs = Number(mappedChat.lastMessage?.timestamp || mappedChat.timestamp || 0);
      const shouldFetchMessages = (liveTs > knownTs) || !alreadyPersisted;

      if (shouldFetchMessages) {
        const robustFetched = await fetchChatMessagesRobust(liveChat, cachedChat.id, BACKGROUND_SYNC_MSG_LIMIT);
        const mapped = robustFetched.filter((m) => (m.timestamp || 0) > knownTs);
        if (mapped.length > 0 || !alreadyPersisted) {
          const payload = mapped.length > 0 ? mapped : robustFetched;
          saveMessagesBatch(payload, cachedChat.id);
          cacheMessagesForChat(cachedChat.id, [...(messageCache.get(cachedChat.id) || []), ...payload]);
        }
        if (io) io.emit('whatsapp:chat_updated', mappedChat);
      }
    } catch (err) {
      if (isChatLoadingRuntimeError(err)) {
        continue;
      }
      if (isDetachedFrameError(err)) {
        console.warn('⚠️ Background sync paused due to detached browser frame. Will retry next interval.');
        break;
      }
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

const toUnixSeconds = (value, fallback = null) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return fallback;
  }
  return numeric > 1e12 ? Math.floor(numeric / 1000) : Math.floor(numeric);
};

const buildSyntheticLastMessage = (chatId) => {
  const cached = cachedChatList.find((item) => item.id === chatId);
  if (!cached?.lastMessage?.body && !cached?.lastMessage?.timestamp) return null;

  const ts = toUnixSeconds(cached.lastMessage?.timestamp || cached.timestamp, Math.floor(Date.now() / 1000));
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
    timestamp: toUnixSeconds(msg.timestamp, 0),
    summary: msg.body || summarizeMessage(msg)
  }));
};

const fetchChatMessagesRobust = async (chat, chatId, limit) => {
  const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 50));

  try {
    const fetched = await chat.fetchMessages({ limit: safeLimit });
    return (Array.isArray(fetched) ? fetched : [])
      .map(mapMessage)
      .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  } catch (err) {
    try {
      await chat.syncHistory();
      const retried = await chat.fetchMessages({ limit: safeLimit });
      return (Array.isArray(retried) ? retried : [])
        .map(mapMessage)
        .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    } catch (retryErr) {
      const fromStore = await fetchMessagesViaStore(chatId, safeLimit);
      if (Array.isArray(fromStore) && fromStore.length > 0) {
        return fromStore.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      }
      throw retryErr;
    }
  }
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

  // Clear stale locks on every restart, but preserve session storage unless repeated startup repair is needed.
  try {
    const sessionPath = path.join(__dirname, '.wwebjs_auth', 'session');
    const shouldRunDestructiveRepair = retryCount >= DESTRUCTIVE_SESSION_REPAIR_RETRY;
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

    if (shouldRunDestructiveRepair) {
      console.warn('⚠️ Repeated startup failures detected. Running destructive browser cache repair while preserving auth data.');
      const repairDirs = [
        path.join(sessionPath, 'Default', 'Service Worker'),
        path.join(sessionPath, 'Default', 'Cache Storage')
      ];

      repairDirs.forEach(d => {
        if (fs.existsSync(d)) {
          console.log(`🧹 Purging repair directory: ${path.basename(d)}`);
          try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {}
        }
      });
    }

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
const refreshChatMessagesInBackground = async (chatId, limit, targetSocketId = null, forceRefresh = false) => {
  const io = ioRef;
  if (!client || !io) return;

  const now = Date.now();
  const lastRunAt = refreshLastRunAt.get(chatId) || 0;
  if (!forceRefresh && (now - lastRunAt) < MESSAGE_REFRESH_COOLDOWN_MS) return;

  if (refreshInFlight.has(chatId)) return;

  const refreshPromise = (async () => {
    try {
      const chat = await client.getChatById(chatId);
      if (!chat) return;
      refreshLastRunAt.set(chatId, Date.now());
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
  const forceRefresh = !!options?.forceRefresh;

  historyDebugLog(chatId, 'request_start', {
    limit,
    before,
    forceRefresh,
    viaSocket: !!refreshTargetSocketId,
    hasClient: !!client
  });

  // DB-first: serve cached data immediately for initial loads, refresh async in background
  if (!client) {
    const dbOnly = getMessagesPage(chatId, { limit, before });
    historyDebugLog(chatId, 'return_db_only_no_client', {
      messages: dbOnly.messages?.length || 0,
      hasMoreOlder: !!dbOnly.hasMoreOlder,
      loaded: Number(dbOnly.loaded || 0)
    });
    return dbOnly;
  }

  if (before <= 0) {
    // Use both in-memory and DB snapshots; prefer whichever is richer.
    const inMemory = messageCache.get(chatId) || [];
    const memoryPage = {
      messages: inMemory.slice(-limit),
      hasMoreOlder: inMemory.length > limit,
      loaded: Math.min(limit, inMemory.length)
    };
    const dbPage = getMessagesPage(chatId, { limit, before });
    const preferredPage = (dbPage.messages.length >= memoryPage.messages.length) ? dbPage : memoryPage;

    historyDebugLog(chatId, 'initial_cache_probe', {
      inMemoryCount: inMemory.length,
      memoryPageCount: memoryPage.messages?.length || 0,
      dbPageCount: dbPage.messages?.length || 0,
      dbHasMoreOlder: !!dbPage.hasMoreOlder,
      dbLoaded: Number(dbPage.loaded || 0)
    });

    if (preferredPage.messages.length > 0) {
      // Return cached data immediately; refresh from WhatsApp in the background
      setImmediate(() => refreshChatMessagesInBackground(chatId, limit, refreshTargetSocketId, forceRefresh));

      // Cache can be partial (especially before deep history sync), so allow one older-page probe.
      const shouldProbeOlder = !preferredPage.hasMoreOlder;
      const cachedResponse = shouldProbeOlder
        ? { ...preferredPage, hasMoreOlder: true }
        : preferredPage;

      historyDebugLog(chatId, 'return_cached_page_with_background_refresh', {
        source: preferredPage === dbPage ? 'db' : 'memory',
        messages: preferredPage.messages?.length || 0,
        hasMoreOlder: !!cachedResponse.hasMoreOlder,
        loaded: Number(cachedResponse.loaded || 0),
        probeOlderEnabled: shouldProbeOlder
      });
      return cachedResponse;
    }

    // No cached data — fall through to live fetch below
  }

  try {
    const chat = await client.getChatById(chatId);
    if (!chat) {
      const fromDb = getMessagesPage(chatId, { limit, before });
      if (fromDb.messages.length > 0) {
        historyDebugLog(chatId, 'return_db_chat_missing', {
          messages: fromDb.messages?.length || 0,
          hasMoreOlder: !!fromDb.hasMoreOlder,
          loaded: Number(fromDb.loaded || 0)
        });
        return fromDb;
      }
      if (before > 0) {
        historyDebugLog(chatId, 'return_empty_chat_missing', { before });
        return emptyMessagesPage(before);
      }
      const synthetic = buildSyntheticLastMessage(chatId);
      if (synthetic) {
        historyDebugLog(chatId, 'return_synthetic_chat_missing', { loaded: 1 });
        return { messages: [synthetic], hasMoreOlder: false, loaded: 1 };
      }
      historyDebugLog(chatId, 'return_empty_chat_missing_no_synthetic', { loaded: 0 });
      return emptyMessagesPage(0);
    }
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 40));
    const safeBefore = Math.max(0, before);
    const totalToFetch = safeBefore + safeLimit;

    let fetchedMessages;
    try {
      fetchedMessages = await chat.fetchMessages({ limit: totalToFetch });
      historyDebugLog(chatId, 'live_fetch_ok', { totalToFetch, fetchedCount: Array.isArray(fetchedMessages) ? fetchedMessages.length : 0 });
    } catch (err) {
      try {
        await chat.syncHistory();
        fetchedMessages = await chat.fetchMessages({ limit: totalToFetch });
        historyDebugLog(chatId, 'live_fetch_after_sync_ok', { totalToFetch, fetchedCount: Array.isArray(fetchedMessages) ? fetchedMessages.length : 0 });
      } catch (retryErr) {
        fetchedMessages = await fetchMessagesViaStore(chatId, totalToFetch);
        historyDebugLog(chatId, 'live_fetch_from_store', { totalToFetch, fetchedCount: Array.isArray(fetchedMessages) ? fetchedMessages.length : 0 });
        if (!Array.isArray(fetchedMessages) || fetchedMessages.length === 0) {
          throw retryErr;
        }
      }
    }
    let mappedMessages = fetchedMessages.map(mapMessage).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    if (safeBefore > 0 && mappedMessages.length < totalToFetch) {
      let previousLength = mappedMessages.length;

      for (let attempt = 0; attempt < 3 && mappedMessages.length < totalToFetch; attempt += 1) {
        try {
          await chat.syncHistory();
          historyDebugLog(chatId, 'sync_attempt', { attempt: attempt + 1, needed: totalToFetch, current: mappedMessages.length });
        } catch (syncErr) {
          historyDebugLog(chatId, 'sync_attempt_failed', { attempt: attempt + 1, error: syncErr?.message || 'sync_error' });
          break;
        }

        let attemptMessages = [];
        try {
          const synced = await chat.fetchMessages({ limit: totalToFetch });
          attemptMessages = (Array.isArray(synced) ? synced : [])
            .map(mapMessage)
            .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        } catch (syncFetchErr) {
          const fromStore = await fetchMessagesViaStore(chatId, totalToFetch);
          attemptMessages = (Array.isArray(fromStore) ? fromStore : [])
            .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        }

        if (attemptMessages.length > mappedMessages.length) {
          mappedMessages = attemptMessages;
          historyDebugLog(chatId, 'sync_attempt_grew_history', { attempt: attempt + 1, newCount: mappedMessages.length });
        }

        if (mappedMessages.length <= previousLength) {
          historyDebugLog(chatId, 'sync_attempt_no_growth_stop', { attempt: attempt + 1, count: mappedMessages.length });
          break;
        }
        previousLength = mappedMessages.length;
      }
    }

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
      historyDebugLog(chatId, 'return_live_page', {
        totalMapped: mappedMessages.length,
        returned: pageResult.messages.length,
        hasMoreOlder: !!pageResult.hasMoreOlder,
        loaded: Number(pageResult.loaded || 0),
        before: safeBefore,
        limit: safeLimit
      });
    } else if (safeBefore <= 0) {
      const synthetic = buildSyntheticLastMessage(chatId);
      if (synthetic) {
        pageResult = {
          messages: [synthetic],
          hasMoreOlder: false,
          loaded: 1
        };
        historyDebugLog(chatId, 'return_live_synthetic', { loaded: 1 });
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
      historyDebugLog(chatId, 'return_db_fallback', {
        error: err?.message || 'unknown_error',
        messages: dbFallback.messages?.length || 0,
        hasMoreOlder: !!dbFallback.hasMoreOlder,
        loaded: Number(dbFallback.loaded || 0)
      });
      return dbFallback;
    }

    if (before <= 0) {
      const synthetic = buildSyntheticLastMessage(chatId);
      if (synthetic) {
        historyDebugLog(chatId, 'return_synthetic_fallback', {
          error: err?.message || 'unknown_error'
        });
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
      historyDebugLog(chatId, 'return_memory_fallback_prepend', {
        error: err?.message || 'unknown_error',
        fallbackCount: fallback.length,
        returned: olderChunk.length,
        hasMoreOlder: Math.max(0, cutIndex - limit) > 0,
        loaded: before + olderChunk.length
      });
      return {
        messages: olderChunk,
        hasMoreOlder: Math.max(0, cutIndex - limit) > 0,
        loaded: before + olderChunk.length
      };
    }
    const firstPage = fallback.slice(-Math.max(1, Number(limit) || 40));
    historyDebugLog(chatId, 'return_memory_fallback_first_page', {
      error: err?.message || 'unknown_error',
      fallbackCount: fallback.length,
      returned: firstPage.length,
      hasMoreOlder: fallback.length > firstPage.length,
      loaded: firstPage.length
    });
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
  if (!client) {
    if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} no_client`);
    return null;
  }
  const now = Date.now();
  if (avatarUrlCache[id] && (now - avatarUrlCache[id].timestamp < 6 * 60 * 60 * 1000)) {
    if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} cache_hit`);
    return avatarUrlCache[id].url;
  }
  
  try {
    let lookupId = id;
    if (!id.includes('@')) lookupId = `${id}@c.us`;

    const extractThumbUrl = (entity) => {
      const thumb = entity?.profilePicThumbObj || entity?.profilePicThumb || entity?._data?.profilePicThumbObj || null;
      return thumb?.eurl || thumb?.imgFull || thumb?.img || null;
    };

    if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} lookup=${lookupId} begin`);

    // Primary path: resolve contact from chat and fetch via contact API.
    let profilePicUrl = null;
    try {
      const chat = await client.getChatById(lookupId);
      if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} getChatById=${!!chat}`);
      if (chat) {
        profilePicUrl = extractThumbUrl(chat);
        if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} from_chat_thumb=${!!profilePicUrl}`);

        const contact = await chat.getContact();
        if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} chat.getContact=${!!contact}`);
        if (!profilePicUrl) {
          profilePicUrl = extractThumbUrl(contact);
          if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} from_chat_contact_thumb=${!!profilePicUrl}`);
        }
        if (contact?.getProfilePicUrl) {
          const fromApi = await contact.getProfilePicUrl();
          if (fromApi) profilePicUrl = fromApi;
          if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} from_chat_contact=${!!fromApi}`);
        }
      }
    } catch (err) {
      if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} from_chat_contact_error=${err?.message || 'unknown'}`);
    }

    // Secondary path: direct contact lookup.
    if (!profilePicUrl) {
      try {
        const contact = await client.getContactById(lookupId);
        if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} getContactById=${!!contact}`);
        profilePicUrl = extractThumbUrl(contact);
        if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} from_direct_contact_thumb=${!!profilePicUrl}`);
        if (contact?.getProfilePicUrl) {
          const fromApi = await contact.getProfilePicUrl();
          if (fromApi) profilePicUrl = fromApi;
          if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} from_direct_contact=${!!fromApi}`);
        }
      } catch (err) {
        if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} from_direct_contact_error=${err?.message || 'unknown'}`);
      }
    }

    // Tertiary path: client helper (available in some whatsapp-web.js builds).
    if (!profilePicUrl && typeof client.getProfilePicUrl === 'function') {
      profilePicUrl = await client.getProfilePicUrl(lookupId).catch(() => null);
      if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} from_client_helper=${!!profilePicUrl}`);
    }

    if (profilePicUrl) {
      avatarUrlCache[id] = { url: profilePicUrl, timestamp: now };
      if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} success`);
      return profilePicUrl;
    }

    // Fallback path: in-page Store API for environments where getProfilePicUrl is unavailable.
    if (!client.pupPage || client.pupPage.isClosed()) {
      if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} no_puppeteer_page_for_fallback`);
      return null;
    }

    const fallbackValue = await client.pupPage.evaluate(async (cid) => {
      try {
        if (window.WWebJS) {
          try {
            if (typeof window.WWebJS.getProfilePicThumbToBase64 === 'function') {
              const b64 = await window.WWebJS.getProfilePicThumbToBase64(cid);
              if (b64 && typeof b64 === 'string') return b64;
            }
          } catch (_) {}

          try {
            if (typeof window.WWebJS.getProfilePicUrl === 'function') {
              const url = await window.WWebJS.getProfilePicUrl(cid);
              if (url && typeof url === 'string') return url;
            }
          } catch (_) {}
        }

        if (!window.Store) return null;

        const toUrl = (obj) => {
          if (!obj) return null;
          if (typeof obj === 'string') return obj;
          if (Array.isArray(obj)) {
            for (const item of obj) {
              const nested = toUrl(item);
              if (nested) return nested;
            }
            return null;
          }
          return obj.eurl || obj.imgFull || obj.img || obj.url || null;
        };

        const widFactory = window.Store.WidFactory || {};
        const wid =
          (typeof widFactory.createWid === 'function' && widFactory.createWid(cid)) ||
          (typeof widFactory.createUserWid === 'function' && widFactory.createUserWid(cid)) ||
          cid;

        let chat = null;
        try {
          chat = window.Store.Chat?.get?.(cid) || null;
          if (!chat && typeof window.Store.Chat?.find === 'function') {
            chat = await window.Store.Chat.find(cid);
          }
        } catch (_) {}

        if (chat && typeof window.Store.Cmd?.openChatAt === 'function') {
          try { await window.Store.Cmd.openChatAt(chat); } catch (_) {}
          try { await new Promise((resolve) => setTimeout(resolve, 200)); } catch (_) {}
        }

        // Prefer already available thumb objects on chat/contact.
        let directThumbUrl = toUrl(chat?.profilePicThumbObj) || toUrl(chat?.contact?.profilePicThumbObj);
        if (!directThumbUrl) {
          try {
            const contactModel =
              window.Store.Contact?.get?.(wid) ||
              window.Store.Contact?.get?.(cid) ||
              (typeof window.Store.Contact?.find === 'function' ? await window.Store.Contact.find(wid) : null) ||
              (typeof window.Store.Contact?.find === 'function' ? await window.Store.Contact.find(cid) : null);
            directThumbUrl = toUrl(contactModel?.profilePicThumbObj) || toUrl(contactModel?.profilePicThumb);
          } catch (_) {}
        }
        if (directThumbUrl) return directThumbUrl;

        const profilePicApi = window.Store.ProfilePic || {};
        const methodNames = [
          'requestProfilePicFromServer',
          'profilePicFind',
          'find',
          'findProfilePic',
          'findFirst'
        ];

        for (const methodName of methodNames) {
          const fn = profilePicApi?.[methodName];
          if (typeof fn !== 'function') continue;
          try {
            const argCandidates = [wid, cid];
            for (const arg of argCandidates) {
              const result = await fn.call(profilePicApi, arg);
              const url = toUrl(result);
              if (url) return url;
            }
          } catch (_) {}
        }

        return null;
      } catch (e) { return null; }
    }, lookupId).catch(() => null);

    if (fallbackValue) {
      avatarUrlCache[id] = { url: fallbackValue, timestamp: now };
      if (AVATAR_DEBUG_ENABLED) {
        const mode = String(fallbackValue).startsWith('data:image') ? 'fallback_base64_success' : 'fallback_url_success';
        console.log(`[avatar-debug] ${id} ${mode}`);
      }
    }
    if (AVATAR_DEBUG_ENABLED && !fallbackValue) console.log(`[avatar-debug] ${id} fallback_empty`);
    return fallbackValue;
  } catch (err) {
    if (AVATAR_DEBUG_ENABLED) console.log(`[avatar-debug] ${id} error=${err?.message || 'unknown'}`);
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
