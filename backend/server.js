const express = require('express');
const cors = require('cors');
const http = require('http');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');
const { authenticate, getSessionUser, destroySession, getSeededAdmins } = require('./authService');

const { 
  initializeWhatsApp, handleNewSocket, setAutoReply, 
  fetchChatMessages, getMessageMedia, sendMessage, sendMedia,
  logoutWhatsApp, getTicket, updateTicket, getRemarksForChat,
  addRemark, getStaffList, saveStaffList, getProfilePic, getChatMetadata,
  getChatsPage, getSessionInfo, getWhatsAppCapabilities,
  getChatContactInfo, setContactBlocked,
  performChatAction, performMessageAction,
  manageGroupParticipants, updateGroupSettings, getGroupInviteCode,
  searchMessages
} = require('./whatsappService');

const {
  getContact, upsertContact,
  listUsers,
  getLabels, createLabel, deleteLabel, getChatLabels, setChatLabel, getChatsForLabel,
  getQuickReplies, createQuickReply, updateQuickReply, deleteQuickReply,
  getTasks, createTask, updateTask, deleteTask,
  getBroadcasts, createBroadcast, updateBroadcast, deleteBroadcast,
  getDeals, createDeal, updateDeal, deleteDeal,
  setPinned, setArchived, getArchivedChatIds, getPinnedChatIds,
  getEnhancedAnalytics
} = require('./dbService');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  const user = getSessionUser(token);
  if (!user) {
    return next(new Error('Unauthorized'));
  }
  socket.user = user;
  next();
});

app.use(cors());
app.use(express.json());

// Multer setup
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);
const upload = multer({ dest: 'uploads/' });

app.get('/api/status', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/auth/bootstrap', (req, res) => {
  res.json({
    seededAdmins: getSeededAdmins().map((user) => ({
      ...user,
      samplePassword: `${user.name}@123`
    }))
  });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });
  const result = authenticate(username, password);
  if (!result) return res.status(401).json({ error: 'Invalid username or password' });
  res.json(result);
});

const PUBLIC_API_PREFIXES = [
  '/api/status',
  '/api/auth/login',
  '/api/auth/bootstrap',
  '/api/media/',
  '/api/avatars/',
];

const resolveBearerToken = (req) => {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
};

app.use((req, res, next) => {
  if (req.method === 'OPTIONS') return next();
  if (PUBLIC_API_PREFIXES.some((prefix) => req.path === prefix || req.path.startsWith(prefix))) {
    return next();
  }

  const user = getSessionUser(resolveBearerToken(req));
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  req.user = user;
  next();
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.user });
});

app.post('/api/auth/logout', (req, res) => {
  destroySession(resolveBearerToken(req));
  res.json({ success: true });
});

app.get('/api/users', (req, res) => {
  res.json(listUsers());
});

app.get('/api/whatsapp/session', async (req, res) => {
  res.json(await getSessionInfo());
});

app.get('/api/whatsapp/capabilities', (req, res) => {
  res.json(getWhatsAppCapabilities());
});

app.get('/api/chats', async (req, res) => {
  try {
    const page = await getChatsPage({
      offset: req.query.offset,
      limit: req.query.limit,
      search: req.query.search,
      includeArchived: req.query.includeArchived !== 'false',
      chatType: req.query.chatType || 'all',
      forceRefresh: req.query.force === 'true'
    });
    res.json(page);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/chats/:id/messages', async (req, res) => {
  try {
    const shouldLogHistory = ['1', 'true', 'yes', 'on'].includes(String(process.env.DEBUG_HISTORY || '').toLowerCase());
    const debugChatId = String(process.env.DEBUG_HISTORY_CHAT_ID || '').trim();
    if (shouldLogHistory && (!debugChatId || debugChatId === req.params.id)) {
      console.log(`[history-debug] chat=${req.params.id} stage=rest_request limit=${req.query.limit || 40} before=${req.query.before || 0}`);
    }

    const result = await fetchChatMessages(req.params.id, {
      limit: req.query.limit || 40,
      before: req.query.before || 0
    });

    if (shouldLogHistory && (!debugChatId || debugChatId === req.params.id)) {
      console.log(`[history-debug] chat=${req.params.id} stage=rest_response returned=${(result.messages || []).length} hasMoreOlder=${!!result.hasMoreOlder} loaded=${Number(result.loaded || 0)}`);
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/chats/:id/actions', async (req, res) => {
  try {
    const result = await performChatAction(req.params.id, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/media/:msgId', async (req, res) => {
  try {
    const media = await getMessageMedia(req.params.msgId);
    if (!media || !media.data) {
      return res.status(404).json({ error: 'Media not found' });
    }
    const buffer = Buffer.from(media.data, 'base64');
    res.setHeader('Content-Type', media.mimetype);
    if (media.filename) {
      res.setHeader('Content-Disposition', `inline; filename="${media.filename}"`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
    }
    res.send(buffer);
  } catch (err) {
    console.error('Media endpoint error:', err.message);
    res.status(500).json({ error: 'Failed to fetch media' });
  }
});

app.get('/api/debug/:chatId', async (req, res) => {
  const { getClient } = require('./whatsappService');
  const client = getClient();
  if (!client) return res.send('No client');
  try {
    const data = await client.pupPage.evaluate(async (cid) => {
      try {
        const chat = window.Store.Chat.get(cid);
        if (!chat) return 'Chat not found';
        
        let initialLen = chat.msgs ? chat.msgs.length : -1;
        
        // Force WA Web to pull it down by "opening" the chat virtually
        if (window.Store.Cmd && window.Store.Cmd.openChatAt) {
          await window.Store.Cmd.openChatAt(chat);
        }

        // Wait a tiny bit for the async React dispatch to populate the store
        await new Promise(r => setTimeout(r, 1500));
        
        let finalLen = chat.msgs ? chat.msgs.length : -1;

        return {
          initialLen,
          finalLen,
          opened: !!(window.Store.Cmd && window.Store.Cmd.openChatAt)
        };
      } catch (e) {
        return e.message;
      }
    }, req.params.chatId);
    res.json(data);
  } catch (err) {
    res.json({ error: err.message });
  }
});

app.get('/api/avatars/:id', async (req, res) => {
  const { getProfilePic } = require('./whatsappService');
  try {
    const dataUrl = await getProfilePic(req.params.id);
    if (!dataUrl) return res.status(404).send('No avatar');
    
    // Check if it is a Base64 Data URL (e.g. data:image/jpeg;base64,...)
    if (dataUrl.startsWith('data:image')) {
      const parts = dataUrl.split(',');
      const mime = parts[0].match(/:(.*?);/)[1];
      const base64Data = parts[1];
      const buffer = Buffer.from(base64Data, 'base64');
      
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buffer);
    }

    // Fallback to proxying if it is still a URL
    const response = await fetch(dataUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://web.whatsapp.com/',
        'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
      }
    });

    if (!response.ok) {
      return res.status(response.status).send('Failed to fetch from CDN');
    }

    const buffer = await response.arrayBuffer();
    res.setHeader('Content-Type', response.headers.get('content-type') || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(buffer));
  } catch (err) {
    res.status(500).send('Error');
  }
});

// 🎫 TICKETING
app.get('/api/chats/:id/ticket', (req, res) => {
  res.json(getTicket(req.params.id));
});

app.post('/api/chats/:id/ticket', (req, res) => {
  updateTicket(req.params.id, req.body);
  res.json({ success: true });
});

app.get('/api/chats/:id/metadata', async (req, res) => {
  try {
    const metadata = await getChatMetadata(req.params.id);
    res.json(metadata || {});
  } catch (err) {
    res.status(500).json({ error: 'Metadata failed' });
  }
});

// 👥 STAFF MANAGEMENT
app.get('/api/staff', (req, res) => {
  res.json({ staff: getStaffList() });
});

app.post('/api/staff', (req, res) => {
  const { staff } = req.body;
  if (!Array.isArray(staff)) return res.status(400).json({ error: 'Staff must be an array' });
  saveStaffList(staff);
  res.json({ success: true });
});

// 🎫 TICKETING
app.get('/api/chats/:id/ticket', (req, res) => {
  res.json(getTicket(req.params.id));
});

app.post('/api/chats/:id/ticket', (req, res) => {
  updateTicket(req.params.id, req.body);
  res.json({ success: true });
});

// 🗒️ REMARKS
app.get('/api/chats/:id/remarks', (req, res) => {
  res.json(getRemarksForChat(req.params.id));
});

app.post('/api/messages/:id/remarks', (req, res) => {
  const { text, author } = req.body;
  if (!text) return res.status(400).json({ error: 'Text required' });
  addRemark(req.params.id, text, author || 'Agent');
  res.json({ success: true });
});

app.post('/api/send-message', async (req, res) => {
  const { chatId, body } = req.body;
  try {
    const sent = await sendMessage(chatId, body);
    res.json({ success: true, message: sent });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/send-media', upload.single('file'), async (req, res) => {
  const { chatId, caption } = req.body;
  const file = req.file;
  if (!chatId || !file) return res.status(400).json({ error: 'Missing chatId or file' });

  try {
    const sent = await sendMedia(chatId, file.path, file.originalname, caption);
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    res.json({ success: true, message: sent });
  } catch (err) {
    if (file && fs.existsSync(file.path)) fs.unlinkSync(file.path);
    res.status(500).json({ success: false, error: err.message });
  }
});
app.post('/api/logout', async (req, res) => {
  try {
    await logoutWhatsApp(io);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── CONTACT / CUSTOMER PROFILE ────────────────────────────────────────────
app.get('/api/contacts/:chatId', (req, res) => {
  res.json(getContact(req.params.chatId) || {});
});

app.get('/api/contacts/:chatId/whatsapp', async (req, res) => {
  try {
    res.json((await getChatContactInfo(req.params.chatId)) || {});
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/contacts/:chatId/block', async (req, res) => {
  try {
    const result = await setContactBlocked(req.params.chatId, req.body?.blocked !== false);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/contacts/:chatId', (req, res) => {
  try {
    const contact = upsertContact(req.params.chatId, req.body);
    res.json(contact);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── LABELS ─────────────────────────────────────────────────────────────────
app.get('/api/labels', (req, res) => {
  res.json(getLabels());
});

app.post('/api/labels', (req, res) => {
  const { name, color } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  try {
    res.json(createLabel(name, color));
  } catch (err) {
    res.status(400).json({ error: 'Label name already exists' });
  }
});

app.delete('/api/labels/:id', (req, res) => {
  deleteLabel(parseInt(req.params.id));
  res.json({ success: true });
});

app.get('/api/chats/:id/labels', (req, res) => {
  res.json(getChatLabels(req.params.id));
});

app.post('/api/chats/:id/labels', (req, res) => {
  const { labelId, active } = req.body;
  if (!labelId) return res.status(400).json({ error: 'labelId required' });
  setChatLabel(req.params.id, labelId, active !== false);
  res.json({ success: true });
});

app.get('/api/labels/:id/chats', (req, res) => {
  res.json(getChatsForLabel(parseInt(req.params.id)));
});

// ─── QUICK REPLIES ───────────────────────────────────────────────────────────
app.get('/api/quick-replies', (req, res) => {
  res.json(getQuickReplies());
});

app.post('/api/quick-replies', (req, res) => {
  const { title, body } = req.body;
  if (!title || !body) return res.status(400).json({ error: 'title and body required' });
  res.json(createQuickReply(req.body));
});

app.put('/api/quick-replies/:id', (req, res) => {
  res.json(updateQuickReply(parseInt(req.params.id), req.body));
});

app.delete('/api/quick-replies/:id', (req, res) => {
  deleteQuickReply(parseInt(req.params.id));
  res.json({ success: true });
});

// ─── TASKS ──────────────────────────────────────────────────────────────────
app.get('/api/tasks', (req, res) => {
  res.json(getTasks(req.query));
});

app.post('/api/tasks', (req, res) => {
  const { title } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  res.json(createTask(req.body));
});

app.put('/api/tasks/:id', (req, res) => {
  res.json(updateTask(parseInt(req.params.id), req.body));
});

app.delete('/api/tasks/:id', (req, res) => {
  deleteTask(parseInt(req.params.id));
  res.json({ success: true });
});

// ─── BROADCASTS ──────────────────────────────────────────────────────────────
app.get('/api/broadcasts', (req, res) => {
  const broadcasts = getBroadcasts().map(b => ({ ...b, recipients: JSON.parse(b.recipients || '[]') }));
  res.json(broadcasts);
});

app.post('/api/broadcasts', (req, res) => {
  const { title, message } = req.body;
  if (!title || !message) return res.status(400).json({ error: 'title and message required' });
  const broadcast = createBroadcast(req.body);
  res.json({ ...broadcast, recipients: JSON.parse(broadcast.recipients || '[]') });
});

app.put('/api/broadcasts/:id', (req, res) => {
  const broadcast = updateBroadcast(parseInt(req.params.id), req.body);
  res.json({ ...broadcast, recipients: JSON.parse(broadcast.recipients || '[]') });
});

app.delete('/api/broadcasts/:id', (req, res) => {
  deleteBroadcast(parseInt(req.params.id));
  res.json({ success: true });
});

// Send a broadcast
app.post('/api/broadcasts/:id/send', async (req, res) => {
  const broadcast = getBroadcasts().find(b => b.id === parseInt(req.params.id));
  if (!broadcast) return res.status(404).json({ error: 'Broadcast not found' });
  const recipients = JSON.parse(broadcast.recipients || '[]');
  if (!recipients.length) return res.status(400).json({ error: 'No recipients' });
  
  updateBroadcast(broadcast.id, { status: 'sending' });
  let sent = 0; let failed = 0;
  for (const chatId of recipients) {
    try {
      await sendMessage(chatId, broadcast.message);
      sent++;
      await new Promise(r => setTimeout(r, 1200)); // Rate limit: 1.2s between messages
    } catch (err) {
      failed++;
    }
  }
  const now = Math.floor(Date.now() / 1000);
  const updated = updateBroadcast(broadcast.id, { status: 'sent', sent_count: sent, failed_count: failed, sent_at: now });
  res.json({ ...updated, recipients });
});

// ─── DEALS / PIPELINE ────────────────────────────────────────────────────────
app.get('/api/deals', (req, res) => {
  res.json(getDeals(req.query));
});

app.post('/api/deals', (req, res) => {
  const { title } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  res.json(createDeal(req.body));
});

app.put('/api/deals/:id', (req, res) => {
  res.json(updateDeal(parseInt(req.params.id), req.body));
});

app.delete('/api/deals/:id', (req, res) => {
  deleteDeal(parseInt(req.params.id));
  res.json({ success: true });
});

// ─── PIN / ARCHIVE ───────────────────────────────────────────────────────────
app.post('/api/chats/:id/pin', (req, res) => {
  Promise.resolve().then(async () => {
    const { pinned } = req.body;
    setPinned(req.params.id, !!pinned);
    try {
      await performChatAction(req.params.id, { action: pinned ? 'pin' : 'unpin' });
    } catch (err) {}
    res.json({ success: true });
  }).catch(err => res.status(400).json({ error: err.message }));
});

app.post('/api/chats/:id/archive', (req, res) => {
  Promise.resolve().then(async () => {
    const { archived } = req.body;
    setArchived(req.params.id, !!archived);
    try {
      await performChatAction(req.params.id, { action: archived ? 'archive' : 'unarchive' });
    } catch (err) {}
    res.json({ success: true });
  }).catch(err => res.status(400).json({ error: err.message }));
});

app.get('/api/chats/archived-ids', (req, res) => {
  res.json(getArchivedChatIds());
});

app.get('/api/chats/pinned-ids', (req, res) => {
  res.json(getPinnedChatIds());
});

// ─── ENHANCED ANALYTICS ──────────────────────────────────────────────────────
app.get('/api/analytics', (req, res) => {
  res.json(getEnhancedAnalytics());
});

// ─── NEW CHAT ────────────────────────────────────────────────────────────────
app.post('/api/new-chat', async (req, res) => {
  const { phone, message } = req.body;
  if (!phone) return res.status(400).json({ error: 'phone required' });
  // Normalize phone: strip + and spaces, add @c.us
  const normalized = phone.replace(/\D/g, '');
  const chatId = `${normalized}@c.us`;
  try {
    if (message) {
      const sent = await sendMessage(chatId, message);
      res.json({ success: true, chatId, message: sent });
    } else {
      res.json({ success: true, chatId });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── MESSAGE ACTIONS / SEARCH ───────────────────────────────────────────────
app.get('/api/search/messages', async (req, res) => {
  try {
    if (!req.query.q) return res.status(400).json({ error: 'q required' });
    const results = await searchMessages(req.query.q, {
      page: req.query.page,
      limit: req.query.limit,
      chatId: req.query.chatId
    });
    res.json(results);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/messages/:id/actions', async (req, res) => {
  try {
    const result = await performMessageAction(req.params.id, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ─── GROUP MANAGEMENT ────────────────────────────────────────────────────────
app.get('/api/groups/:id/invite-code', async (req, res) => {
  try {
    res.json(await getGroupInviteCode(req.params.id));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/groups/:id/participants', async (req, res) => {
  try {
    res.json(await manageGroupParticipants(req.params.id, req.body || {}));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/groups/:id/settings', async (req, res) => {
  try {
    res.json(await updateGroupSettings(req.params.id, req.body || {}));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ONE unified connection handler (no duplicates)
io.on('connection', (socket) => {
  console.log(`🖥️  Dashboard connected: ${socket.id} (${socket.user?.username || 'unknown'})`);

  // Replay current WhatsApp state to this socket
  handleNewSocket(socket);

  // Frontend toggles auto-reply
  socket.on('whatsapp:set_auto_reply', ({ enabled }) => {
    setAutoReply(!!enabled);
    // Broadcast state to all dashboards
    io.emit('whatsapp:auto_reply_state', { enabled: !!enabled });
  });

  // Frontend requests messages for a specific chat
  socket.on('whatsapp:fetch_messages', async ({ chatId, limit, before = 0, mode = 'replace', forceRefresh = false }) => {
    const shouldLogHistory = ['1', 'true', 'yes', 'on'].includes(String(process.env.DEBUG_HISTORY || '').toLowerCase());
    const debugChatId = String(process.env.DEBUG_HISTORY_CHAT_ID || '').trim();
    if (shouldLogHistory && (!debugChatId || debugChatId === chatId)) {
      console.log(`[history-debug] chat=${chatId} stage=socket_request socket=${socket.id} limit=${limit || 40} before=${before || 0} mode=${mode} forceRefresh=${!!forceRefresh}`);
    }

    const result = await fetchChatMessages(chatId, {
      limit: limit || 40,
      before: before || 0,
      refreshTargetSocketId: socket.id,
      forceRefresh: !!forceRefresh
    });

    if (shouldLogHistory && (!debugChatId || debugChatId === chatId)) {
      console.log(`[history-debug] chat=${chatId} stage=socket_response socket=${socket.id} returned=${(result.messages || []).length} hasMoreOlder=${!!result.hasMoreOlder} loaded=${Number(result.loaded || 0)} mode=${mode}`);
    }

    socket.emit('whatsapp:messages_loaded', {
      chatId,
      messages: result.messages || [],
      hasMoreOlder: !!result.hasMoreOlder,
      loaded: Number(result.loaded || 0),
      mode: mode === 'prepend' ? 'prepend' : 'replace'
    });
  });

  // Frontend requests more chats (infinite scroll)
  socket.on('whatsapp:load_more_chats', async ({ offset, limit, search, includeArchived, chatType }) => {
    try {
      const nextPage = await getChatsPage({ offset, limit, search, includeArchived, chatType });
      if (nextPage.chats.length > 0) {
        socket.emit('whatsapp:chats_loaded', {
          ...nextPage,
          isAppend: true
        });
      }
    } catch (err) {
      socket.emit('whatsapp:error', { error: err.message });
    }
  });

  socket.on('whatsapp:fetch_chats', async ({ offset = 0, limit = 50, search = '', includeArchived = true, chatType = 'all', forceRefresh = false } = {}) => {
    try {
      const page = await getChatsPage({ offset, limit, search, includeArchived, chatType, forceRefresh });
      socket.emit('whatsapp:chats_loaded', {
        ...page,
        isAppend: Number(offset) > 0
      });
    } catch (err) {
      socket.emit('whatsapp:error', { error: err.message });
    }
  });

  socket.on('disconnect', () => {
    console.log(`🖥️  Dashboard disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3001;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Port ${PORT} is in use! Run: lsof -t -i:${PORT} | xargs kill -9\n`);
    process.exit(1);
  }
});

server.listen(PORT, () => {
  console.log(`\n✅ Server listening on http://localhost:${PORT}`);
  setTimeout(() => {
    console.log('🔌 Starting WhatsApp background connection...');
    initializeWhatsApp(io);
  }, 500);
});
