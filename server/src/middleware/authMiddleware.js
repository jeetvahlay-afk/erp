const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Role = require('../models/Role');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { normalizeDataScope } = require('../utils/departmentScope');
const { publishEvent, subscribeEvent } = require('../redis/pubsubService');

const AUTH_INVALIDATE_CHANNEL = 'teamhub:auth:invalidate';

const extractToken = (req) => {
  const authorization = req.get('authorization') || '';
  const [scheme, bearerToken] = authorization.split(' ');
  if (scheme === 'Bearer' && bearerToken && bearerToken.split('.').length === 3) return bearerToken;
  return req.cookies?.[env.sessionCookieName];
};

const roleCache = new Map();
const ROLE_CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const userAuthCache = new Map();
const USER_AUTH_CACHE_TTL = 15 * 1000; // 15 seconds
const USER_AUTH_CACHE_MAX = 2000;

const getCachedRoleDataScope = async (roleName) => {
  const cached = roleCache.get(roleName);
  if (cached && Date.now() - cached.timestamp < ROLE_CACHE_TTL) {
    return cached.dataScope;
  }
  const roleDoc = await Role.findOne({ name: roleName, isActive: true }).select('dataScope').lean();
  const dataScope = normalizeDataScope(roleDoc?.dataScope);
  roleCache.set(roleName, { dataScope, timestamp: Date.now() });
  return dataScope;
};

const clearLocalRoleCache = () => {
  roleCache.clear();
  userAuthCache.clear();
};

const clearLocalUserAuthCache = (userId) => {
  if (!userId) {
    userAuthCache.clear();
    return;
  }
  userAuthCache.delete(String(userId));
};

subscribeEvent(AUTH_INVALIDATE_CHANNEL, ({ type, userId } = {}) => {
  if (type === 'role') clearLocalRoleCache();
  else clearLocalUserAuthCache(userId);
}).catch(() => {});

const invalidateRoleCache = () => {
  clearLocalRoleCache();
  publishEvent(AUTH_INVALIDATE_CHANNEL, { type: 'role' }).catch(() => {});
};

const invalidateUserAuthCache = (userId) => {
  clearLocalUserAuthCache(userId);
  publishEvent(AUTH_INVALIDATE_CHANNEL, { type: 'user', userId: userId ? String(userId) : null }).catch(() => {});
};

const getCachedAuthUser = async (userId) => {
  const key = String(userId || '');
  if (!key) return null;
  const cached = userAuthCache.get(key);
  if (cached && Date.now() - cached.timestamp < USER_AUTH_CACHE_TTL) {
    return { ...cached.user };
  }
  const user = await User.findById(userId).select('+tokenVersion');
  if (user) {
    if (userAuthCache.size >= USER_AUTH_CACHE_MAX) {
      const oldestKey = userAuthCache.keys().next().value;
      if (oldestKey) userAuthCache.delete(oldestKey);
    }
    userAuthCache.set(key, { user, timestamp: Date.now() });
  }
  return user ? { ...user } : null;
};

const protect = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) throw new AppError('Authentication is required', 401, 'AUTH_REQUIRED');

  const decoded = jwt.verify(token, env.jwtSecret, { issuer: 'teamhub-erp', audience: 'teamhub-web' });
  const user = await getCachedAuthUser(decoded.id);

  if (!user || user.deletedAt) {
    throw new AppError('The account associated with this session no longer exists', 401, 'ACCOUNT_NOT_FOUND');
  }
  if (!user.isActive) throw new AppError('This account has been disabled', 403, 'ACCOUNT_DISABLED');
  if ((decoded.tokenVersion || 0) !== (user.tokenVersion || 0)) {
    throw new AppError('This session is no longer valid. Please sign in again', 401, 'SESSION_REVOKED');
  }

  const roleName = String(user.role || '').trim().toLowerCase();
  if (['super admin', 'admin'].includes(roleName)) {
    user.dataScope = 'all';
  } else {
    user.dataScope = await getCachedRoleDataScope(roleName);
  }

  req.user = user;
  req.authMethod = req.cookies?.[env.sessionCookieName] === token ? 'cookie' : 'bearer';
  next();
});

const authorize = (...roles) => (req, _res, next) => {
  if (String(req.user?.role || '').trim().toLowerCase() === 'super admin') return next();
  const normalizedRoles = roles.map((role) => role.toLowerCase());
  if (!req.user || !normalizedRoles.includes(String(req.user.role).toLowerCase())) {
    return next(new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN'));
  }
  return next();
};


const authorizeAccess = ({ roles = [], permissions = [] } = {}) => (req, _res, next) => {
  if (!req.user) return next(new AppError('Authentication is required', 401, 'AUTH_REQUIRED'));
  const role = String(req.user.role || '').trim().toLowerCase();
  if (role === 'super admin') return next();
  const roleAllowed = roles.map((item) => String(item).toLowerCase()).includes(role);
  const assigned = new Set(req.user.permissions || []);
  const permissionAllowed = assigned.has('*') || permissions.some((permission) => assigned.has(permission));

  const hasRouteAccess = Array.isArray(req.user.allowedRoutes) && req.user.allowedRoutes.includes('/manage-employee');
  const isEmployeeAction = permissions.some((perm) =>
    String(perm).startsWith('employees.') ||
    (req.method === 'GET' && (perm === 'roles.read' || perm === 'settings.read'))
  );

  if (!roleAllowed && !permissionAllowed && !(hasRouteAccess && isEmployeeAction)) {
    return next(new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN'));
  }
  return next();
};

module.exports = { protect, authorize, authorizeAccess, extractToken, invalidateRoleCache, invalidateUserAuthCache };
