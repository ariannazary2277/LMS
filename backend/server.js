'use strict';
/**
 * server.js — نقطه ورود سامانه.
 * Express: فایل‌های فرانت‌اند را سرو می‌کند، JSON می‌خواند و مسیرهای API
 * را سوار می‌کند. اگر PostgreSQL در دسترس نباشد، سرور با هشدار وارد
 * «حالت نمایشی» (حافظه‌ای) می‌شود و ادامه می‌دهد؛ داده‌ها در این حالت
 * با ری‌استارت از بین می‌روند.
 */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./src/db');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// فایل‌های فرانت‌اند (رابط کاربری سامانه — دیاگرام استقرار: فایل‌های ایستای وب)
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.get('/api/health', async (req, res) => {
  const pg = await db.pgAvailable();
  res.json({ ok: true, db: pg ? 'postgres' : 'memory', mode: pg ? 'production' : 'demo' });
});

app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/courses', require('./src/routes/courses'));
app.use('/api/library', require('./src/routes/library'));
app.use('/api/exams', require('./src/routes/exams'));
app.use('/api/admin', require('./src/routes/admin'));

// هر مسیر دیگری -> صفحه اصلی فرانت‌اند (SPA)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// خطای سراسری (از جمله خطای multer برای فایل غیرمجاز یا بزرگ)
app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: `حجم فایل بیشتر از ${process.env.MAX_FILE_MB || 20} مگابایت است.` });
  }
  console.error(err);
  return res.status(500).json({ error: err.message || 'خطای داخلی سرور.' });
});

app.listen(PORT, async () => {
  const pg = await db.pgAvailable();
  console.log(`LMS running on http://localhost:${PORT}`);
  if (pg) {
    console.log('Database: PostgreSQL (connected)');
  } else {
    console.warn('WARNING: PostgreSQL is not reachable (DATABASE_URL=' + (process.env.DATABASE_URL ? 'set' : 'not set') + ').');
    console.warn('Running in DEMO mode with an in-memory store. Data will be lost on restart.');
    console.warn('To use PostgreSQL: docker compose up --build');
  }
});
