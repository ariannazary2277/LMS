'use strict';
/**
 * auth.js — هش رمز عبور، توکن JWT، میان‌افزارهای احراز هویت و نقش،
 * و ثبت گزارش فعالیت (UC-26).
 */
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const dal = require('./dal');

const JWT_SECRET = process.env.JWT_SECRET || 'change-me';
const JWT_EXPIRES = '24h';

function hashPassword(plain) {
  return bcrypt.hashSync(plain, 10);
}

function comparePassword(plain, hash) {
  return bcrypt.compareSync(plain, hash);
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

/** میان‌افزار: توکن Bearer را بررسی می‌کند و req.user را می‌سازد. */
async function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'ابتدا وارد سامانه شوید.' });
  let payload;
  try {
    payload = verifyToken(token);
  } catch (e) {
    return res.status(401).json({ error: 'نشست معتبر نیست یا منقضی شده است.' });
  }
  const user = await dal.findUserById(payload.id);
  if (!user) return res.status(401).json({ error: 'کاربر یافت نشد.' });
  if (user.status !== 'active') {
    return res.status(403).json({ error: 'حساب کاربری شما غیرفعال است.' });
  }
  req.user = dal.toPublic(user);
  return next();
}

/** میان‌افزار: فقط نقش‌های داده‌شده اجازه عبور دارند. */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'دسترسی شما به این بخش مجاز نیست.' });
    }
    return next();
  };
}

/** ثبت یک رویداد در گزارش فعالیت‌ها؛ خطا در ثبت، درخواست را خراب نمی‌کند. */
async function logActivity(userId, type, details) {
  try {
    await dal.addLog(userId, type, details || '');
  } catch (e) {
    console.error('logActivity failed:', e.message);
  }
}

module.exports = {
  hashPassword, comparePassword, signToken, verifyToken,
  authRequired, requireRole, logActivity,
};
