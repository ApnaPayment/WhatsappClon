const { Client, LocalAuth } = require('whatsapp-web.js');
const { processMessage } = require('./aiService');
const { 
  saveMessage, updateStatus, getTicket, updateTicket, 
  getRemarksForChat, addRemark, getStaffList, saveStaffList 
} = require('./dbService');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

let client = null;
let currentQr = null;
let currentStatus = 'initializing';
let isLaunching = false;         // Singleton guard
let cachedChatList = [];       // persisted after getChats()
let autoReplyEnabled = false;  // controlled by frontend toggle
let avatarUrlCache = {};       // { [chatId]: { url, timestamp } }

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
  if (currentQr && currentStatus === 'qr_ready') {
    socket.emit('whatsapp:qr', currentQr);
  }
  if (cachedChatList.length > 0) {
    // Send first batch
    socket.emit('whatsapp:chats_loaded', { 
      chats: cachedChatList.slice(0, 50), 
      hasMore: cachedChatList.length > 50,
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
    cachedChatList = [];
    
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
    exec('pkill -f Chromium', () => {});
    exec('pkill -f "Google Chrome"', () => {});
    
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
    console.log('📱 QR Code ready — open Setup tab to scan!');
    currentQr = qr;
    currentStatus = 'qr_ready';
    io.emit('whatsapp:qr', qr);
  });

  client.on('loading_screen', (percent, message) => {
    currentStatus = 'loading';
    io.emit('whatsapp:status', { status: 'loading', percent, message });
  });

  client.on('authenticated', () => {
    clearTimeout(initTimeout);
    console.log('🔐 Authenticated via saved session.');
    currentStatus = 'authenticated';
    currentQr = null;
    io.emit('whatsapp:status', { status: 'authenticated' });
  });
  client.on('ready', async () => {
    clearTimeout(initTimeout);
    console.log('✅ WhatsApp READY. Starting Lazy Chat Sync...');
    currentStatus = 'ready';
    currentQr = null;
    io.emit('whatsapp:status', { status: 'ready' });

    try {
      // 🚀 THE SMART FIX: Use Direct Browser Evaluation to bypass heavy getChats() wrapper
      // This loads the first 50 chats in under 2 seconds even for massive accounts.
      const initialBatch = await client.pupPage.evaluate(async (limit) => {
        if (!window.Store || !window.Store.Chat) return [];
        const chats = window.Store.Chat.getModelsArray();
        
        return chats.slice(0, limit).map(c => {
          const lm = c.lastMsg;
          let summary = '';
          if (lm) {
            if (lm.type === 'chat') {
              summary = lm.body || '';
            } else {
              const labels = { image: '📷 Photo', video: '📹 Video', audio: '🎵 Audio', ptt: '🎤 Voice message', sticker: '🎨 Sticker', document: '📄 Document' };
              summary = labels[lm.type] || `📎 ${lm.type}`;
            }
          }

          return {
            id: c.id._serialized,
            name: c.formattedTitle || c.name || c.id.user || c.id._serialized,
            isGroup: c.isGroup,
            unreadCount: c.unreadCount || 0,
            timestamp: c.t || 0,
            lastMessage: lm ? {
              body: summary,
              fromMe: lm.id ? lm.id.fromMe : false,
              timestamp: lm.t || 0,
              type: lm.type,
            } : null,
          };
        });
      }, 50);

      console.log(`📋 First 50 chats fetched via Lazy Sync.`);
      
      initialBatch.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      cachedChatList = initialBatch;
      
      io.emit('whatsapp:chats_loaded', { 
        chats: initialBatch, 
        hasMore: true,
        total: initialBatch.length // Preliminary total
      });

      // 🖼️  Proactive Avatar Sync (staggered sequentially to avoid protocol crash)
      setTimeout(() => {
        syncAvatarsForBatch(initialBatch).catch(e => console.error('Sync process error:', e.message));
      }, 3000);

      // 🔄 Background Sync: Load more chats without blocking
      setTimeout(async () => {
        try {
          if (!client || !client.pupPage || client.pupPage.isClosed()) return;
          const fullCount = await client.pupPage.evaluate(() => window.Store.Chat.length);
          console.log(`🔄 Total chats available: ${fullCount}. Continuing background sync...`);
          
          if (fullCount > 50) {
            const nextBatch = await client.pupPage.evaluate(async (offset, limit) => {
               const chats = window.Store.Chat.getModelsArray();
               return chats.slice(offset, offset + limit).map(c => ({
                  id: c.id._serialized,
                  name: c.formattedTitle || c.name || c.id.user,
                  isGroup: c.isGroup,
                  unreadCount: c.unreadCount || 0,
                  timestamp: c.t || 0,
                  lastMessage: c.lastMsg ? { body: c.lastMsg.body, fromMe: c.lastMsg.id?.fromMe, timestamp: c.lastMsg.t, type: c.lastMsg.type } : null
               }));
            }, 50, 150);
            
            cachedChatList = [...cachedChatList, ...nextBatch];
            io.emit('whatsapp:chats_loaded', { 
              chats: cachedChatList, 
              hasMore: fullCount > 200,
              total: fullCount 
            });
          }
        } catch (e) {
          console.warn('Background sync warning:', e.message);
        }
      }, 5000);

    } catch (err) {
      console.error('❌ Lazy Chat Sync failed:', err.message);
      try {
        if (client && client.pupPage && !client.pupPage.isClosed()) {
          const chats = await Promise.race([
            client.getChats(),
            new Promise((_, r) => setTimeout(() => r(new Error('Fallback timeout')), 10000))
          ]);
          io.emit('whatsapp:chats_loaded', { chats: chats.slice(0, 50), total: chats.length });
        }
      } catch (e) {}
    }
  });

  client.on('auth_failure', (msg) => {
    currentStatus = 'auth_failure';
    io.emit('whatsapp:status', { status: 'auth_failure', message: msg });
  });

  client.on('disconnected', (reason) => {
    console.log('⚠️  Disconnected:', reason);
    currentStatus = 'disconnected';
    currentQr = null;
    cachedChatList = [];
    io.emit('whatsapp:status', { status: 'disconnected', reason });
  });

  // Common mapper for outgoing/incoming messages
  const mapNewMessage = (msg) => {
    const isMedia = msg.hasMedia || !!msg._data?.directPath || ['image', 'video', 'audio', 'ptt', 'sticker', 'document'].includes(msg.type);
    
    // Determine the summary text for the sidebar
    let summary = msg.body || '';
    if (isMedia && !msg.body) {
      const labels = { image: '📷 Photo', video: '📹 Video', audio: '🎵 Audio', ptt: '🎤 Voice message', sticker: '🎨 Sticker', document: '📄 Document' };
      summary = labels[msg.type] || `📎 ${msg.type}`;
    }

    // Quoted message handling
    let quoted = null;
    if (msg.hasQuotedMsg || msg._data?.quotedMsg) {
      const q = msg._data?.quotedMsg;
      if (q) {
        quoted = {
          body: q.body || (q.type !== 'chat' ? `[${q.type}]` : ''),
          participant: q.participant ? (typeof q.participant === 'string' ? q.participant : q.participant._serialized) : null
        };
      }
    }

    const isAgent = fromMe || (msg.author && checkIfStaff(msg.author)) || checkIfStaff(msg.from);

    return {
      id: msg.id._serialized,
      body: isMedia ? (msg.caption || msg.body || '') : (msg.body || ''),
      fromMe: msg.fromMe,
      from: msg.from,
      to: msg.to,
      author: msg.author, // for groups
      isAgent: isAgent,
      timestamp: msg.timestamp,
      type: msg.type,
      ack: msg.ack,
      hasMedia: isMedia,
      quotedMsg: quoted,
      summary: summary
    };
  };

  // 📥 Incoming Message
  client.on('message', async (msg) => {
    if (msg.from === 'status@broadcast') return;

    console.log(`📩 New live message from ${msg.from} (Type: ${msg.type})`);
    const mapped = mapNewMessage(msg);
    
    // Instant Push for thread and sidebar
    io.emit('whatsapp:new_message', mapped);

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
    updateChatCache(msg.from, mapped);
  });

  // 📤 Outgoing Message (Sent from phone or other dashboards)
  client.on('message_create', async (msg) => {
    if (!msg.fromMe) return; 
    
    const mapped = mapNewMessage(msg);
    io.emit('whatsapp:new_message', mapped);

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
  });

  function updateChatCache(chatId, mapped) {
    const idx = cachedChatList.findIndex(c => c.id === chatId);
    if (idx !== -1) {
      cachedChatList[idx] = {
        ...cachedChatList[idx],
        lastMessage: { body: mapped.summary, fromMe: mapped.fromMe, timestamp: mapped.timestamp, type: mapped.type },
        timestamp: mapped.timestamp,
      };
      cachedChatList.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    }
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
    if (retryCount < 3 && (err.message.includes('timeout') || err.message.includes('Protocol error'))) {
      console.log('🔄 Retrying due to protocol/timeout error...');
      setTimeout(() => initializeWhatsApp(io, retryCount + 1), 5000);
    } else {
      currentStatus = 'error';
      io.emit('whatsapp:error', { error: err.message });
    }
  });
};

// Fetch messages for a specific chat (called from server.js per socket)
const fetchChatMessages = async (chatId, limit = 40) => {
  if (!client) return [];
  try {
    const chat = await client.getChatById(chatId);
    let msgs = [];
    
    try {
      // 🚀 BULLETPROOF WORKAROUND: Directly query WA Web's internal message cache 
      // via Puppeteer window context to dodge the "waitForChatLoading" core bundle crash.
      const cachedMsgs = await client.pupPage.evaluate(async (cid, lim) => {
        if (!window.Store || !window.Store.Chat) return null;
        let chat = window.Store.Chat.get(cid);
        
        // 🚀 CRITICAL: If chat is not in active store, try to find it
        if (!chat) {
          try {
            chat = await window.Store.Chat.find(cid);
          } catch(e) { return null; }
        }
        if (!chat || !chat.msgs) return null;

        // 🚀 FORCE SYNC LOOP: Repeatedly request earlier messages until limit is met
        try {
          let attempts = 0;
          while (chat.msgs.length < lim && attempts < 3) {
            attempts++;
            const loaded = await window.Store.ConversationMsgs.loadEarlierMsgs(chat, chat.msgs);
            if (!loaded || loaded.length === 0) break;
            // Short delay to let the store settle
            await new Promise(r => setTimeout(r, 600));
          }
        } catch (e) { /* ignore Native fetch errors */ }

        return chat.msgs.getModelsArray()
          .slice(-lim)
          .map(m => {
            if (!m) return null;
            const msgId = (m.id && m.id._serialized) || m.id;
            if (!msgId) return null;
            
            const isMedia = m.isMedia || !!m.directPath || ['image', 'video', 'audio', 'ptt', 'sticker', 'document'].includes(m.type);
            
            let quoted = null;
            if (m.quotedMsg) {
              quoted = {
                body: m.quotedMsg.body || (m.quotedMsg.type !== 'chat' ? `[${m.quotedMsg.type}]` : ''),
                participant: m.quotedMsg.participant ? (m.quotedMsg.participant._serialized || m.quotedMsg.participant) : null
              };
            }

            return {
              id: msgId,
              body: isMedia ? (m.caption || '') : (m.body || ''),
              fromMe: m.id ? m.id.fromMe : false,
              from: m.from ? (typeof m.from === 'string' ? m.from : m.from._serialized) : cid,
              to: m.to ? (typeof m.to === 'string' ? m.to : m.to._serialized) : cid,
              timestamp: m.t || Math.floor(Date.now() / 1000),
              type: m.type || 'chat',
              ack: m.ack,
              hasMedia: isMedia,
              quotedMsg: quoted
            };
          }).filter(Boolean);
      }, chatId, limit);

      if (cachedMsgs && cachedMsgs.length > 0) {
        return cachedMsgs; // Return directly, already perfectly mapped!
      } else {
        // Only try the buggy native method if cache is truly empty
        const nativeMsgs = await chat.fetchMessages({ limit });
        msgs = nativeMsgs;
      }
    } catch (innerErr) {
      console.warn(`⚠️ Native fetchMessages failed for ${chatId}: ${innerErr.message}. Formatting to lastMessage.`);
      if (chat.lastMessage) msgs = [chat.lastMessage];
    }

    return msgs.map(m => ({
      id: m.id._serialized || m.id,
      body: m.body || '',
      fromMe: m.fromMe,
      from: m.from,
      to: m.to,
      timestamp: m.timestamp,
      type: m.type,
      ack: m.ack,
      hasMedia: m.hasMedia || false,
    }));
  } catch (err) {
    console.error('❌ fetchChatMessages error:', err.message);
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
  const { MessageMedia } = require('whatsapp-web.js');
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
    let metadata = {
      isGroup: chat.isGroup,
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

const getClient = () => client;
const getCachedChats = () => cachedChatList;

module.exports = { 
  initializeWhatsApp, 
  handleNewSocket, 
  setAutoReply, 
  fetchChatMessages, 
  getMessageMedia, 
  getClient, 
  getCachedChats,
  sendMessage,
  sendMedia,
  getProfilePic,
  getChatMetadata,
  logoutWhatsApp,
  // CRM API
  getTicket,
  updateTicket,
  getRemarksForChat,
  addRemark,
  getStaffList,
  saveStaffList
};
