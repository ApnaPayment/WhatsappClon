const express = require('express');
const cors = require('cors');
const http = require('http');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');

const { 
  initializeWhatsApp, handleNewSocket, setAutoReply, 
  fetchChatMessages, getMessageMedia, sendMessage, sendMedia,
  logoutWhatsApp, getTicket, updateTicket, getRemarksForChat,
  addRemark, getStaffList, saveStaffList, getProfilePic, getChatMetadata
} = require('./whatsappService');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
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

// ONE unified connection handler (no duplicates)
io.on('connection', (socket) => {
  console.log('🖥️  Dashboard connected:', socket.id);

  // Replay current WhatsApp state to this socket
  handleNewSocket(socket);

  // Frontend toggles auto-reply
  socket.on('whatsapp:set_auto_reply', ({ enabled }) => {
    setAutoReply(!!enabled);
    // Broadcast state to all dashboards
    io.emit('whatsapp:auto_reply_state', { enabled: !!enabled });
  });

  // Frontend requests messages for a specific chat
  socket.on('whatsapp:fetch_messages', async ({ chatId, limit }) => {
    const messages = await fetchChatMessages(chatId, limit || 40);
    socket.emit('whatsapp:messages_loaded', { chatId, messages });
  });

  // Frontend requests more chats (infinite scroll)
  socket.on('whatsapp:load_more_chats', ({ offset, limit }) => {
    const { getCachedChats } = require('./whatsappService');
    const allChats = getCachedChats();
    if (!allChats || allChats.length === 0) return;
    
    const nextBatch = allChats.slice(offset, offset + limit);
    if (nextBatch.length > 0) {
      socket.emit('whatsapp:chats_loaded', {
        chats: nextBatch,
        hasMore: allChats.length > offset + limit,
        total: allChats.length,
        isAppend: true
      });
    }
  });

  socket.on('disconnect', () => {
    console.log('🖥️  Dashboard disconnected:', socket.id);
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
