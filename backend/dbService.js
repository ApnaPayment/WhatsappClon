const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const dbPath = path.join(__dirname, 'crm.db');
const db = new Database(dbPath);

// 🛠️  DATABASE INITIALIZATION
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    chat_id TEXT,
    body TEXT,
    from_me INTEGER,
    is_agent INTEGER,
    timestamp INTEGER,
    status INTEGER,
    category TEXT,
    ai_reply TEXT
  );

  CREATE TABLE IF NOT EXISTS chat_cache (
    chat_id TEXT PRIMARY KEY,
    name TEXT,
    is_group INTEGER DEFAULT 0,
    archived INTEGER DEFAULT 0,
    pinned INTEGER DEFAULT 0,
    unread_count INTEGER DEFAULT 0,
    mute_expiration INTEGER DEFAULT 0,
    timestamp INTEGER DEFAULT 0,
    last_message_body TEXT,
    last_message_from_me INTEGER DEFAULT 0,
    last_message_timestamp INTEGER DEFAULT 0,
    last_message_type TEXT DEFAULT 'chat',
    last_message_ack INTEGER DEFAULT 0,
    updated_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS tickets (
    chat_id TEXT PRIMARY KEY,
    status TEXT DEFAULT 'open',
    priority TEXT DEFAULT 'med',
    assigned_to TEXT,
    last_client_msg_time INTEGER,
    last_agent_msg_time INTEGER,
    subject TEXT,
    is_pinned INTEGER DEFAULT 0,
    is_archived INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS remarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id TEXT,
    text TEXT,
    author TEXT,
    created_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS contacts (
    chat_id TEXT PRIMARY KEY,
    name TEXT,
    company TEXT,
    email TEXT,
    phone TEXT,
    notes TEXT,
    tags TEXT DEFAULT '[]',
    custom_fields TEXT DEFAULT '{}',
    created_at INTEGER,
    updated_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS labels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    color TEXT DEFAULT '#8696a0'
  );

  CREATE TABLE IF NOT EXISTS chat_labels (
    chat_id TEXT,
    label_id INTEGER,
    PRIMARY KEY (chat_id, label_id)
  );

  CREATE TABLE IF NOT EXISTS quick_replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    body TEXT,
    shortcut TEXT,
    category TEXT DEFAULT 'general'
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id TEXT,
    message_id TEXT,
    title TEXT,
    description TEXT,
    due_date INTEGER,
    status TEXT DEFAULT 'todo',
    priority TEXT DEFAULT 'med',
    assigned_to TEXT,
    created_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS broadcasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    message TEXT,
    recipients TEXT DEFAULT '[]',
    sent_count INTEGER DEFAULT 0,
    failed_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'draft',
    created_at INTEGER,
    sent_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS deals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id TEXT,
    title TEXT,
    value REAL DEFAULT 0,
    stage TEXT DEFAULT 'lead',
    notes TEXT,
    expected_close INTEGER,
    created_at INTEGER,
    updated_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    name TEXT NOT NULL,
    role TEXT DEFAULT 'admin',
    phone TEXT,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    created_at INTEGER,
    updated_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT UNIQUE,
    user_id INTEGER NOT NULL,
    created_at INTEGER,
    last_seen_at INTEGER,
    expires_at INTEGER,
    revoked_at INTEGER,
    revoked_reason TEXT,
    user_agent TEXT,
    ip_address TEXT,
    device_name TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_auth_sessions_token_hash ON auth_sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_auth_sessions_revoked_at ON auth_sessions(revoked_at);
  CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at ON auth_sessions(expires_at);
`);

// 🔄 MIGRATIONS — safely add columns that may be missing from older DB files
const migrations = [
  "ALTER TABLE tickets ADD COLUMN is_pinned INTEGER DEFAULT 0",
  "ALTER TABLE tickets ADD COLUMN is_archived INTEGER DEFAULT 0",
];
for (const sql of migrations) {
  try { db.exec(sql); } catch (_) { /* column already exists — ignore */ }
}

const DEFAULT_ADMIN_USERS = [
  { username: 'tarun.admin', name: 'Tarun', role: 'admin', phone: '919800000001', password: 'Tarun@123' },
  { username: 'lalita.admin', name: 'Lalita', role: 'admin', phone: '919800000002', password: 'Lalita@123' },
  { username: 'monika.admin', name: 'Monika', role: 'admin', phone: '919800000003', password: 'Monika@123' },
];

const createPasswordHash = (password, salt = crypto.randomBytes(16).toString('hex')) => ({
  salt,
  hash: crypto.scryptSync(password, salt, 64).toString('hex')
});

const comparePassword = (password, salt, expectedHash) => {
  if (!salt || !expectedHash) return false;
  const computedHash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(computedHash, 'hex'), Buffer.from(expectedHash, 'hex'));
};

const sanitizeUser = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    phone: row.phone,
    is_active: !!row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

const seedDefaultUsers = () => {
  const now = Math.floor(Date.now() / 1000);
  const insertUser = db.prepare(`
    INSERT INTO users (username, name, role, phone, password_hash, password_salt, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  DEFAULT_ADMIN_USERS.forEach((user) => {
    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(user.username);
    if (!existing) {
      const { hash, salt } = createPasswordHash(user.password);
      insertUser.run(user.username, user.name, user.role, user.phone, hash, salt, now, now);
    }
  });

  const staffRow = db.prepare('SELECT value FROM settings WHERE key = ?').get('staff_ids');
  if (!staffRow) {
    saveStaffList(DEFAULT_ADMIN_USERS.map((user) => user.phone));
  }
};

// 🧩  HELPER: Staff Identification
const getStaffList = () => {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('staff_ids');
  return row ? JSON.parse(row.value) : [];
};

const saveStaffList = (ids) => {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('staff_ids', JSON.stringify(ids));
};

const getSetting = (key, fallback = null) => {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
};

const setSetting = (key, value) => {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value));
};

seedDefaultUsers();

// 📩  MESSAGE OPERATIONS
const saveMessage = async (msgData) => {
  const { id, from, body, fromMe, isAgent, timestamp, status, category, aiReply } = msgData;
  
  const insert = db.prepare(`
    INSERT OR REPLACE INTO messages (id, chat_id, body, from_me, is_agent, timestamp, status, category, ai_reply)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  
  insert.run(id, from, body, fromMe ? 1 : 0, isAgent ? 1 : 0, timestamp, status || 1, category, aiReply);

  // Auto-update ticket times
  const ticket = db.prepare('SELECT * FROM tickets WHERE chat_id = ?').get(from);
  if (!ticket) {
    db.prepare('INSERT INTO tickets (chat_id, last_client_msg_time, last_agent_msg_time) VALUES (?, ?, ?)')
      .run(from, fromMe ? 0 : timestamp, fromMe ? timestamp : 0);
  } else {
    if (fromMe || isAgent) {
      db.prepare('UPDATE tickets SET last_agent_msg_time = ? WHERE chat_id = ?').run(timestamp, from);
    } else {
      db.prepare('UPDATE tickets SET last_client_msg_time = ? WHERE chat_id = ?').run(timestamp, from);
    }
  }
  
  return msgData;
};

const saveMessagesBatch = (messages, chatIdOverride = null) => {
  if (!Array.isArray(messages) || messages.length === 0) return 0;

  const insert = db.prepare(`
    INSERT OR REPLACE INTO messages (id, chat_id, body, from_me, is_agent, timestamp, status, category, ai_reply)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const runBatch = db.transaction((items) => {
    let written = 0;
    for (const msg of items) {
      const id = msg?.id;
      const chatId = chatIdOverride || msg?.chat_id || msg?.from || msg?.to;
      if (!id || !chatId) continue;

      insert.run(
        id,
        chatId,
        msg?.body || '',
        msg?.fromMe ? 1 : 0,
        msg?.isAgent ? 1 : 0,
        Number(msg?.timestamp || Math.floor(Date.now() / 1000)),
        Number(msg?.ack ?? 1),
        msg?.category || null,
        msg?.aiReply || null
      );
      written += 1;
    }
    return written;
  });

  return runBatch(messages);
};

const normalizeChatCacheRow = (row) => {
  if (!row) return null;
  return {
    id: row.chat_id,
    name: row.name,
    isGroup: !!row.is_group,
    archived: !!row.archived,
    pinned: !!row.pinned,
    unreadCount: Number(row.unread_count || 0),
    muteExpiration: Number(row.mute_expiration || 0),
    timestamp: Number(row.timestamp || 0),
    lastMessage: row.last_message_timestamp || row.last_message_body ? {
      body: row.last_message_body || '',
      fromMe: !!row.last_message_from_me,
      timestamp: Number(row.last_message_timestamp || 0),
      type: row.last_message_type || 'chat',
      ack: Number(row.last_message_ack || 0)
    } : null
  };
};

const saveChatsBatch = (chats) => {
  if (!Array.isArray(chats) || chats.length === 0) return 0;

  const insert = db.prepare(`
    INSERT OR REPLACE INTO chat_cache (
      chat_id, name, is_group, archived, pinned, unread_count, mute_expiration,
      timestamp, last_message_body, last_message_from_me, last_message_timestamp,
      last_message_type, last_message_ack, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = Math.floor(Date.now() / 1000);
  const runBatch = db.transaction((items) => {
    let written = 0;
    for (const chat of items) {
      const chatId = chat?.id || chat?.chat_id;
      if (!chatId) continue;
      const lastMessage = chat?.lastMessage || null;
      insert.run(
        chatId,
        chat?.name || chatId,
        chat?.isGroup ? 1 : 0,
        chat?.archived ? 1 : 0,
        chat?.pinned ? 1 : 0,
        Number(chat?.unreadCount || 0),
        Number(chat?.muteExpiration || 0),
        Number(chat?.timestamp || lastMessage?.timestamp || 0),
        lastMessage?.body || null,
        lastMessage?.fromMe ? 1 : 0,
        Number(lastMessage?.timestamp || 0),
        lastMessage?.type || 'chat',
        Number(lastMessage?.ack || 0),
        now
      );
      written += 1;
    }
    return written;
  });

  return runBatch(chats);
};

const getCachedChats = () => {
  return db.prepare(`
    SELECT *
    FROM chat_cache
    ORDER BY timestamp DESC, updated_at DESC
  `).all().map(normalizeChatCacheRow);
};

const getCachedChatsPage = (options = {}) => {
  const chats = getCachedChats();
  const normalizedSearch = String(options.search || '').trim().toLowerCase();
  const includeArchived = options.includeArchived !== false;
  const chatType = options.chatType || 'all';

  const filtered = chats.filter((chat) => {
    if (!includeArchived && chat.archived) return false;
    if (chatType === 'groups' && !chat.isGroup) return false;
    if (chatType === 'direct' && chat.isGroup) return false;
    if (!normalizedSearch) return true;
    return (chat.name || '').toLowerCase().includes(normalizedSearch) || String(chat.id || '').toLowerCase().includes(normalizedSearch);
  });

  const safeOffset = Math.max(0, Number(options.offset) || 0);
  const safeLimit = Math.min(200, Math.max(1, Number(options.limit) || 50));
  return {
    chats: filtered.slice(safeOffset, safeOffset + safeLimit),
    total: filtered.length,
    hasMore: filtered.length > safeOffset + safeLimit,
    offset: safeOffset,
    limit: safeLimit
  };
};

const getRecentCachedChats = (limit = 50) => {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  return db.prepare(`
    SELECT *
    FROM chat_cache
    ORDER BY timestamp DESC, updated_at DESC
    LIMIT ?
  `).all(safeLimit).map(normalizeChatCacheRow);
};

const getMessagesPage = (chatId, options = {}) => {
  const safeLimit = Math.min(200, Math.max(1, Number(options.limit) || 40));
  const safeBefore = Math.max(0, Number(options.before) || 0);

  const rows = db.prepare(`
    SELECT id, chat_id, body, from_me, is_agent, timestamp, status
    FROM messages
    WHERE chat_id = ?
    ORDER BY timestamp DESC
    LIMIT ? OFFSET ?
  `).all(chatId, safeLimit, safeBefore);

  const mapped = rows
    .map((row) => ({
      id: row.id,
      from: row.chat_id,
      body: row.body || '',
      fromMe: !!row.from_me,
      isAgent: !!row.is_agent,
      timestamp: row.timestamp || 0,
      ack: Number(row.status || 0),
      type: 'chat',
      hasMedia: false,
      summary: row.body || ''
    }))
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  return {
    messages: mapped,
    hasMoreOlder: rows.length === safeLimit,
    loaded: safeBefore + mapped.length
  };
};

const updateStatus = async (msgId, status) => {
  db.prepare('UPDATE messages SET status = ? WHERE id = ?').run(status, msgId);
};

// 🎫  TICKETING OPERATIONS
const getTicket = (chatId) => {
  return db.prepare('SELECT * FROM tickets WHERE chat_id = ?').get(chatId) || { status: 'open', priority: 'med' };
};

const updateTicket = (chatId, data) => {
  const { status, priority, subject } = data;
  db.prepare(`
    INSERT OR REPLACE INTO tickets (chat_id, status, priority, subject, last_client_msg_time, last_agent_msg_time)
    VALUES (?, 
      COALESCE(?, (SELECT status FROM tickets WHERE chat_id = ?)), 
      COALESCE(?, (SELECT priority FROM tickets WHERE chat_id = ?)),
      COALESCE(?, (SELECT subject FROM tickets WHERE chat_id = ?)),
      (SELECT last_client_msg_time FROM tickets WHERE chat_id = ?),
      (SELECT last_agent_msg_time FROM tickets WHERE chat_id = ?)
    )
  `).run(chatId, status, chatId, priority, chatId, subject, chatId, chatId, chatId);
};

// 🗒️  REMARK OPERATIONS
const addRemark = (messageId, text, author) => {
  db.prepare('INSERT INTO remarks (message_id, text, author, created_at) VALUES (?, ?, ?, ?)')
    .run(messageId, text, author, Math.floor(Date.now() / 1000));
};

const getRemarksForChat = (chatId) => {
  return db.prepare(`
    SELECT r.*, m.body as msg_body 
    FROM remarks r 
    JOIN messages m ON r.message_id = m.id 
    WHERE m.chat_id = ?
    ORDER BY r.created_at DESC
  `).all(chatId);
};

const getAnalytics = async () => {
  const total = db.prepare('SELECT COUNT(*) as count FROM messages').get().count;
  const categories = db.prepare('SELECT category, COUNT(*) as count FROM messages GROUP BY category').all();
  
  const catMap = {};
  categories.forEach(c => { if(c.category) catMap[c.category.toLowerCase()] = c.count; });

  return {
    totalMessages: total,
    categories: catMap
  };
};

// 📇 CONTACT / CUSTOMER PROFILE OPERATIONS
const getContact = (chatId) => {
  return db.prepare('SELECT * FROM contacts WHERE chat_id = ?').get(chatId) || null;
};

const upsertContact = (chatId, data) => {
  const now = Math.floor(Date.now() / 1000);
  const existing = db.prepare('SELECT * FROM contacts WHERE chat_id = ?').get(chatId);
  if (existing) {
    db.prepare(`UPDATE contacts SET name=COALESCE(?,name), company=COALESCE(?,company), email=COALESCE(?,email),
      phone=COALESCE(?,phone), notes=COALESCE(?,notes), tags=COALESCE(?,tags), custom_fields=COALESCE(?,custom_fields), updated_at=? WHERE chat_id=?`)
      .run(data.name||null, data.company||null, data.email||null, data.phone||null, data.notes||null, data.tags ? JSON.stringify(data.tags) : null, data.custom_fields ? JSON.stringify(data.custom_fields) : null, now, chatId);
  } else {
    db.prepare(`INSERT INTO contacts (chat_id, name, company, email, phone, notes, tags, custom_fields, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(chatId, data.name||null, data.company||null, data.email||null, data.phone||null, data.notes||null, JSON.stringify(data.tags||[]), JSON.stringify(data.custom_fields||{}), now, now);
  }
  const row = db.prepare('SELECT * FROM contacts WHERE chat_id = ?').get(chatId);
  return { ...row, tags: JSON.parse(row.tags||'[]'), custom_fields: JSON.parse(row.custom_fields||'{}') };
};

// 🏷️ LABEL OPERATIONS
const getLabels = () => db.prepare('SELECT * FROM labels ORDER BY name').all();

const createLabel = (name, color) => {
  const result = db.prepare('INSERT INTO labels (name, color) VALUES (?, ?)').run(name, color || '#8696a0');
  return db.prepare('SELECT * FROM labels WHERE id = ?').get(result.lastInsertRowid);
};

const deleteLabel = (id) => {
  db.prepare('DELETE FROM chat_labels WHERE label_id = ?').run(id);
  db.prepare('DELETE FROM labels WHERE id = ?').run(id);
};

const getChatLabels = (chatId) => {
  return db.prepare(`SELECT l.* FROM labels l JOIN chat_labels cl ON l.id = cl.label_id WHERE cl.chat_id = ?`).all(chatId);
};

const setChatLabel = (chatId, labelId, active) => {
  if (active) {
    db.prepare('INSERT OR IGNORE INTO chat_labels (chat_id, label_id) VALUES (?, ?)').run(chatId, labelId);
  } else {
    db.prepare('DELETE FROM chat_labels WHERE chat_id = ? AND label_id = ?').run(chatId, labelId);
  }
};

const getChatsForLabel = (labelId) => {
  return db.prepare('SELECT chat_id FROM chat_labels WHERE label_id = ?').all(labelId).map(r => r.chat_id);
};

// ⚡ QUICK REPLY OPERATIONS
const getQuickReplies = () => db.prepare('SELECT * FROM quick_replies ORDER BY category, title').all();

const createQuickReply = (data) => {
  const result = db.prepare('INSERT INTO quick_replies (title, body, shortcut, category) VALUES (?, ?, ?, ?)')
    .run(data.title, data.body, data.shortcut||null, data.category||'general');
  return db.prepare('SELECT * FROM quick_replies WHERE id = ?').get(result.lastInsertRowid);
};

const updateQuickReply = (id, data) => {
  db.prepare('UPDATE quick_replies SET title=COALESCE(?,title), body=COALESCE(?,body), shortcut=COALESCE(?,shortcut), category=COALESCE(?,category) WHERE id=?')
    .run(data.title||null, data.body||null, data.shortcut||null, data.category||null, id);
  return db.prepare('SELECT * FROM quick_replies WHERE id = ?').get(id);
};

const deleteQuickReply = (id) => {
  db.prepare('DELETE FROM quick_replies WHERE id = ?').run(id);
};

// ✅ TASK OPERATIONS
const getTasks = (filters = {}) => {
  let query = 'SELECT * FROM tasks';
  const params = [];
  const conditions = [];
  if (filters.chat_id) { conditions.push('chat_id = ?'); params.push(filters.chat_id); }
  if (filters.status) { conditions.push('status = ?'); params.push(filters.status); }
  if (filters.assigned_to) { conditions.push('assigned_to = ?'); params.push(filters.assigned_to); }
  if (conditions.length) query += ' WHERE ' + conditions.join(' AND ');
  query += " ORDER BY CASE WHEN status='todo' THEN 0 WHEN status='in_progress' THEN 1 ELSE 2 END, COALESCE(due_date, 9999999999), created_at DESC";
  return db.prepare(query).all(...params);
};

const createTask = (data) => {
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare(`INSERT INTO tasks (chat_id, message_id, title, description, due_date, status, priority, assigned_to, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(data.chat_id||null, data.message_id||null, data.title, data.description||null, data.due_date||null, data.status||'todo', data.priority||'med', data.assigned_to||null, now);
  return db.prepare('SELECT * FROM tasks WHERE id = ?').get(result.lastInsertRowid);
};

const updateTask = (id, data) => {
  const fields = [];
  const params = [];
  ['title','description','due_date','status','priority','assigned_to','chat_id'].forEach(f => {
    if (data[f] !== undefined) { fields.push(`${f}=?`); params.push(data[f]); }
  });
  if (!fields.length) return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  params.push(id);
  db.prepare(`UPDATE tasks SET ${fields.join(',')} WHERE id=?`).run(...params);
  return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
};

const deleteTask = (id) => {
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
};

// 📢 BROADCAST OPERATIONS
const getBroadcasts = () => db.prepare('SELECT * FROM broadcasts ORDER BY created_at DESC').all();

const createBroadcast = (data) => {
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare('INSERT INTO broadcasts (title, message, recipients, status, created_at) VALUES (?,?,?,?,?)')
    .run(data.title, data.message, JSON.stringify(data.recipients||[]), 'draft', now);
  return db.prepare('SELECT * FROM broadcasts WHERE id = ?').get(result.lastInsertRowid);
};

const updateBroadcast = (id, data) => {
  const fields = [];
  const params = [];
  if (data.title !== undefined) { fields.push('title=?'); params.push(data.title); }
  if (data.message !== undefined) { fields.push('message=?'); params.push(data.message); }
  if (data.recipients !== undefined) { fields.push('recipients=?'); params.push(JSON.stringify(data.recipients)); }
  if (data.status !== undefined) { fields.push('status=?'); params.push(data.status); }
  if (data.sent_count !== undefined) { fields.push('sent_count=?'); params.push(data.sent_count); }
  if (data.failed_count !== undefined) { fields.push('failed_count=?'); params.push(data.failed_count); }
  if (data.sent_at !== undefined) { fields.push('sent_at=?'); params.push(data.sent_at); }
  if (!fields.length) return db.prepare('SELECT * FROM broadcasts WHERE id = ?').get(id);
  params.push(id);
  db.prepare(`UPDATE broadcasts SET ${fields.join(',')} WHERE id=?`).run(...params);
  return db.prepare('SELECT * FROM broadcasts WHERE id = ?').get(id);
};

const deleteBroadcast = (id) => {
  db.prepare('DELETE FROM broadcasts WHERE id = ?').run(id);
};

// 💼 DEAL / PIPELINE OPERATIONS
const getDeals = (filters = {}) => {
  let query = 'SELECT * FROM deals';
  const params = [];
  if (filters.chat_id) { query += ' WHERE chat_id = ?'; params.push(filters.chat_id); }
  query += ' ORDER BY updated_at DESC';
  return db.prepare(query).all(...params);
};

const createDeal = (data) => {
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare(`INSERT INTO deals (chat_id, title, value, stage, notes, expected_close, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(data.chat_id||null, data.title, data.value||0, data.stage||'lead', data.notes||null, data.expected_close||null, now, now);
  return db.prepare('SELECT * FROM deals WHERE id = ?').get(result.lastInsertRowid);
};

const updateDeal = (id, data) => {
  const now = Math.floor(Date.now() / 1000);
  const fields = ['updated_at=?'];
  const params = [now];
  ['title','value','stage','notes','expected_close','chat_id'].forEach(f => {
    if (data[f] !== undefined) { fields.push(`${f}=?`); params.push(data[f]); }
  });
  params.push(id);
  db.prepare(`UPDATE deals SET ${fields.join(',')} WHERE id=?`).run(...params);
  return db.prepare('SELECT * FROM deals WHERE id = ?').get(id);
};

const deleteDeal = (id) => {
  db.prepare('DELETE FROM deals WHERE id = ?').run(id);
};

// 📌 PIN / ARCHIVE OPERATIONS
const setPinned = (chatId, pinned) => {
  const existing = db.prepare('SELECT * FROM tickets WHERE chat_id = ?').get(chatId);
  if (existing) {
    db.prepare('UPDATE tickets SET is_pinned = ? WHERE chat_id = ?').run(pinned ? 1 : 0, chatId);
  } else {
    db.prepare('INSERT INTO tickets (chat_id, is_pinned) VALUES (?, ?)').run(chatId, pinned ? 1 : 0);
  }
};

const setArchived = (chatId, archived) => {
  const existing = db.prepare('SELECT * FROM tickets WHERE chat_id = ?').get(chatId);
  if (existing) {
    db.prepare('UPDATE tickets SET is_archived = ? WHERE chat_id = ?').run(archived ? 1 : 0, chatId);
  } else {
    db.prepare('INSERT INTO tickets (chat_id, is_archived) VALUES (?, ?)').run(chatId, archived ? 1 : 0);
  }
};

const getArchivedChatIds = () => {
  return db.prepare('SELECT chat_id FROM tickets WHERE is_archived = 1').all().map(r => r.chat_id);
};

const getPinnedChatIds = () => {
  return db.prepare('SELECT chat_id FROM tickets WHERE is_pinned = 1').all().map(r => r.chat_id);
};

// 📊 ENHANCED ANALYTICS
const getEnhancedAnalytics = () => {
  const total = db.prepare('SELECT COUNT(*) as count FROM messages').get().count;
  const categories = db.prepare('SELECT category, COUNT(*) as count FROM messages GROUP BY category').all();
  const catMap = {};
  categories.forEach(c => { if(c.category) catMap[c.category.toLowerCase()] = c.count; });

  const openTickets = db.prepare("SELECT COUNT(*) as count FROM tickets WHERE status='open'").get().count;
  const pendingTickets = db.prepare("SELECT COUNT(*) as count FROM tickets WHERE status='pending'").get().count;
  const resolvedTickets = db.prepare("SELECT COUNT(*) as count FROM tickets WHERE status='resolved'").get().count;
  const totalTasks = db.prepare("SELECT COUNT(*) as count FROM tasks").get().count;
  const doneTasks = db.prepare("SELECT COUNT(*) as count FROM tasks WHERE status='done'").get().count;
  const totalDeals = db.prepare("SELECT COUNT(*) as count, SUM(value) as total_value FROM deals").get();
  const wonDeals = db.prepare("SELECT COUNT(*) as count, SUM(value) as total_value FROM deals WHERE stage='won'").get();

  // Daily message volume (last 7 days)
  const sevenDaysAgo = Math.floor(Date.now() / 1000) - 7 * 86400;
  const dailyVolume = db.prepare(`
    SELECT date(timestamp, 'unixepoch') as day, COUNT(*) as count
    FROM messages WHERE timestamp > ?
    GROUP BY day ORDER BY day
  `).all(sevenDaysAgo);

  return {
    totalMessages: total,
    categories: catMap,
    tickets: { open: openTickets, pending: pendingTickets, resolved: resolvedTickets },
    tasks: { total: totalTasks, done: doneTasks },
    deals: { total: totalDeals.count || 0, totalValue: totalDeals.total_value || 0, won: wonDeals.count || 0, wonValue: wonDeals.total_value || 0 },
    dailyVolume
  };
};

// 👤 USER OPERATIONS
const listUsers = () => db.prepare('SELECT * FROM users ORDER BY name').all().map(sanitizeUser);

const getUserByUsername = (username) => db.prepare('SELECT * FROM users WHERE lower(username) = lower(?)').get(username);

const getUserById = (id) => {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  return sanitizeUser(row);
};

const verifyUserCredentials = (username, password) => {
  const user = getUserByUsername(username);
  if (!user || !user.is_active) return null;
  if (!comparePassword(password, user.password_salt, user.password_hash)) return null;
  return sanitizeUser(user);
};

// 🔐 PERSISTENT AUTH SESSION OPERATIONS
const createAuthSession = ({ tokenHash, userId, expiresAt = null, userAgent = null, ipAddress = null, deviceName = null }) => {
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare(`
    INSERT INTO auth_sessions (
      token_hash, user_id, created_at, last_seen_at, expires_at, revoked_at, revoked_reason,
      user_agent, ip_address, device_name
    ) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)
  `).run(tokenHash, userId, now, now, expiresAt, userAgent, ipAddress, deviceName);

  return db.prepare('SELECT * FROM auth_sessions WHERE id = ?').get(result.lastInsertRowid);
};

const getAuthSessionByTokenHash = (tokenHash) => {
  const now = Math.floor(Date.now() / 1000);
  return db.prepare(`
    SELECT *
    FROM auth_sessions
    WHERE token_hash = ?
      AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > ?)
  `).get(tokenHash, now) || null;
};

const touchAuthSession = (tokenHash) => {
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    UPDATE auth_sessions
    SET last_seen_at = ?
    WHERE token_hash = ?
      AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > ?)
  `).run(now, tokenHash, now);
};

const revokeAuthSession = (tokenHash, reason = 'logout') => {
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    UPDATE auth_sessions
    SET revoked_at = ?, revoked_reason = COALESCE(?, revoked_reason, 'logout')
    WHERE token_hash = ?
      AND revoked_at IS NULL
  `).run(now, reason, tokenHash);
};

const revokeAuthSessionByIdForUser = (sessionId, userId, reason = 'manual_revoke') => {
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare(`
    UPDATE auth_sessions
    SET revoked_at = ?, revoked_reason = COALESCE(?, revoked_reason, 'manual_revoke')
    WHERE id = ?
      AND user_id = ?
      AND revoked_at IS NULL
  `).run(now, reason, sessionId, userId);
  return result.changes > 0;
};

const revokeAllOtherAuthSessions = (userId, tokenHash, reason = 'logout_other_devices') => {
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare(`
    UPDATE auth_sessions
    SET revoked_at = ?, revoked_reason = COALESCE(?, revoked_reason, 'logout_other_devices')
    WHERE user_id = ?
      AND token_hash != ?
      AND revoked_at IS NULL
  `).run(now, reason, userId, tokenHash);
  return result.changes;
};

const listAuthSessionsByUser = (userId) => {
  const now = Math.floor(Date.now() / 1000);
  return db.prepare(`
    SELECT
      id,
      user_id,
      created_at,
      last_seen_at,
      expires_at,
      revoked_at,
      revoked_reason,
      user_agent,
      ip_address,
      device_name,
      CASE
        WHEN revoked_at IS NOT NULL THEN 0
        WHEN expires_at IS NOT NULL AND expires_at <= ? THEN 0
        ELSE 1
      END AS is_active
    FROM auth_sessions
    WHERE user_id = ?
    ORDER BY created_at DESC
  `).all(now, userId);
};

const purgeRevokedExpiredAuthSessions = () => {
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare(`
    DELETE FROM auth_sessions
    WHERE revoked_at IS NOT NULL
       OR (expires_at IS NOT NULL AND expires_at <= ?)
  `).run(now);
  return result.changes;
};

module.exports = {
  getSetting,
  setSetting,
  saveMessage,
  saveMessagesBatch,
  saveChatsBatch,
  getCachedChats,
  getCachedChatsPage,
  getRecentCachedChats,
  getMessagesPage,
  updateStatus,
  getTicket,
  updateTicket,
  addRemark,
  getRemarksForChat,
  getStaffList,
  saveStaffList,
  getAnalytics,
  getEnhancedAnalytics,
  // Contacts
  getContact,
  upsertContact,
  // Labels
  getLabels,
  createLabel,
  deleteLabel,
  getChatLabels,
  setChatLabel,
  getChatsForLabel,
  // Quick Replies
  getQuickReplies,
  createQuickReply,
  updateQuickReply,
  deleteQuickReply,
  // Tasks
  getTasks,
  createTask,
  updateTask,
  deleteTask,
  // Broadcasts
  getBroadcasts,
  createBroadcast,
  updateBroadcast,
  deleteBroadcast,
  // Deals
  getDeals,
  createDeal,
  updateDeal,
  deleteDeal,
  // Pin / Archive
  setPinned,
  setArchived,
  getArchivedChatIds,
  getPinnedChatIds,
  // Users
  listUsers,
  getUserById,
  getUserByUsername,
  verifyUserCredentials,
  // Persistent auth sessions
  createAuthSession,
  getAuthSessionByTokenHash,
  touchAuthSession,
  revokeAuthSession,
  revokeAuthSessionByIdForUser,
  revokeAllOtherAuthSessions,
  listAuthSessionsByUser,
  purgeRevokedExpiredAuthSessions,
};
