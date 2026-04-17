const { verifyUserCredentials, getUserById, listUsers, createDbSession, destroyDbSession, getDbSessionUser, cleanExpiredSessions } = require('./dbService');

// Purge expired sessions on startup and every hour
cleanExpiredSessions();
setInterval(cleanExpiredSessions, 60 * 60 * 1000);

const createSession = (user) => createDbSession(user.id);

const destroySession = (token) => destroyDbSession(token);

const getSessionUser = (token) => getDbSessionUser(token);

const authenticate = (username, password) => {
  const user = verifyUserCredentials(username, password);
  if (!user) return null;
  const token = createSession(user);
  return { token, user };
};

const getSeededAdmins = () => listUsers().filter((user) => user.role === 'admin');

module.exports = {
  authenticate,
  getSessionUser,
  destroySession,
  getSeededAdmins,
};