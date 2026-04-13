const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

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

  CREATE TABLE IF NOT EXISTS tickets (
    chat_id TEXT PRIMARY KEY,
    status TEXT DEFAULT 'open', -- open, pending, resolved
    priority TEXT DEFAULT 'med', -- low, med, high
    assigned_to TEXT,
    last_client_msg_time INTEGER,
    last_agent_msg_time INTEGER,
    subject TEXT
  );

  CREATE TABLE IF NOT EXISTS remarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id TEXT,
    text TEXT,
    author TEXT,
    created_at INTEGER
  );
`);

// 🧩  HELPER: Staff Identification
const getStaffList = () => {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('staff_ids');
  return row ? JSON.parse(row.value) : [];
};

const saveStaffList = (ids) => {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('staff_ids', JSON.stringify(ids));
};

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

module.exports = {
  saveMessage,
  updateStatus,
  getTicket,
  updateTicket,
  addRemark,
  getRemarksForChat,
  getStaffList,
  saveStaffList,
  getAnalytics
};
