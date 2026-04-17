const crypto = require('crypto');
const {
  verifyUserCredentials,
  getUserById,
  listUsers,
  createAuthSession,
  getAuthSessionByTokenHash,
  touchAuthSession,
  revokeAuthSession,
  revokeAuthSessionByIdForUser,
  revokeAllOtherAuthSessions,
  listAuthSessionsByUser,
  purgeRevokedExpiredAuthSessions,
} = require('./dbService');

const SESSION_TTL_SEC = null;

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const resolveExpiresAt = () => {
  if (!SESSION_TTL_SEC) return null;
  return Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
};

const cleanupInterval = setInterval(() => {
  try {
    purgeRevokedExpiredAuthSessions();
  } catch (err) {}
}, 10 * 60 * 1000);
if (typeof cleanupInterval.unref === 'function') cleanupInterval.unref();

const createSession = (user, metadata = {}) => {
  const token = crypto.randomBytes(32).toString('hex');
  createAuthSession({
    tokenHash: hashToken(token),
    userId: user.id,
    expiresAt: resolveExpiresAt(),
    userAgent: metadata.userAgent || null,
    ipAddress: metadata.ipAddress || null,
    deviceName: metadata.deviceName || null,
  });
  return token;
};

const destroySession = (token, reason = 'logout') => {
  if (!token) return;
  revokeAuthSession(hashToken(token), reason);
};

const getSessionContext = (token) => {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = getAuthSessionByTokenHash(tokenHash);
  if (!session) return null;
  touchAuthSession(tokenHash);
  const user = getUserById(session.user_id);
  if (!user) return null;
  return { user, session };
};

const getSessionUser = (token) => {
  return getSessionContext(token)?.user || null;
};

const authenticate = (username, password, metadata = {}) => {
  const user = verifyUserCredentials(username, password);
  if (!user) return null;
  const token = createSession(user, metadata);
  return { token, user };
};

const listSessionsForUser = (userId, currentToken = null) => {
  const currentHash = currentToken ? hashToken(currentToken) : null;
  const currentSessionId = currentHash ? getAuthSessionByTokenHash(currentHash)?.id : null;
  return listAuthSessionsByUser(userId).map((session) => ({
    id: session.id,
    createdAt: session.created_at,
    lastSeenAt: session.last_seen_at,
    expiresAt: session.expires_at,
    revokedAt: session.revoked_at,
    revokedReason: session.revoked_reason,
    userAgent: session.user_agent,
    ipAddress: session.ip_address,
    deviceName: session.device_name,
    active: !!session.is_active,
    current: !!(currentSessionId && currentSessionId === session.id),
  }));
};

const revokeSessionForUser = (userId, sessionId) => {
  return revokeAuthSessionByIdForUser(sessionId, userId, 'manual_revoke');
};

const revokeAllOtherSessionsForUser = (userId, currentToken) => {
  if (!currentToken) return 0;
  return revokeAllOtherAuthSessions(userId, hashToken(currentToken), 'logout_other_devices');
};

const getSeededAdmins = () => listUsers().filter((user) => user.role === 'admin');

module.exports = {
  authenticate,
  getSessionUser,
  getSessionContext,
  destroySession,
  listSessionsForUser,
  revokeSessionForUser,
  revokeAllOtherSessionsForUser,
  getSeededAdmins,
};