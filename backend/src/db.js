'use strict';
/**
 * db.js — لایه اتصال به پایگاه داده.
 *
 * اگر DATABASE_URL تنظیم شده و PostgreSQL در دسترس باشد، از pg Pool استفاده
 * می‌شود؛ در غیر این صورت سرور با یک هشدار وارد «حالت نمایشی» (حافظه‌ای)
 * می‌شود و همان داده‌های نمایشی seed را در حافظه نگه می‌دارد تا بتوان
 * سامانه را بدون پایگاه داده هم اجرا و بررسی کرد. داده‌های حالت حافظه‌ای
 * با ری‌استارت سرور از بین می‌روند.
 */
require('dotenv').config();

let Pool = null;
try {
  ({ Pool } = require('pg'));
} catch (e) {
  Pool = null; // pg نصب نیست -> حالت حافظه‌ای
}

const bcrypt = require('bcryptjs');

const pool = Pool && process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : null;

let pgOk = null; // null = هنوز بررسی نشده

async function pgAvailable() {
  if (!pool) return false;
  if (pgOk !== null) return pgOk;
  try {
    await pool.query('SELECT 1');
    pgOk = true;
  } catch (e) {
    pgOk = false;
  }
  return pgOk;
}

async function query(text, params) {
  if (!pool) throw new Error('DATABASE_UNAVAILABLE');
  return pool.query(text, params);
}

/* ------------------------- حالت حافظه‌ای (demo) ------------------------- */

function hash(pw) {
  return bcrypt.hashSync(pw, 10);
}

function now(offsetMs) {
  return new Date(Date.now() + (offsetMs || 0)).toISOString();
}

const store = {
  seq: {
    users: 4, courses: 2, memberships: 2, materials: 3, attachments: 0,
    resources: 2, resourceFiles: 0, moderation: 0, exams: 1, questions: 3,
    attempts: 0, answers: 0, logs: 3, resetCodes: 0,
  },
  users: [
    { id: 1, username: 'admin', password_hash: hash('123456'), full_name: 'مدیر سامانه', email: 'admin@example.com', role: 'admin', student_number: null, teacher_code: null, status: 'active', created_at: now(), updated_at: now() },
    { id: 2, username: 'ostad1', password_hash: hash('123456'), full_name: 'استاد نمونه', email: 'ostad1@example.com', role: 'professor', student_number: null, teacher_code: 'T-101', status: 'active', created_at: now(), updated_at: now() },
    { id: 3, username: 'daneshjoo1', password_hash: hash('123456'), full_name: 'دانشجوی یک', email: 'daneshjoo1@example.com', role: 'student', student_number: 'S-1001', teacher_code: null, status: 'active', created_at: now(), updated_at: now() },
    { id: 4, username: 'daneshjoo2', password_hash: hash('123456'), full_name: 'دانشجوی دو', email: 'daneshjoo2@example.com', role: 'student', student_number: 'S-1002', teacher_code: null, status: 'active', created_at: now(), updated_at: now() },
  ],
  courses: [
    { id: 1, title: 'شبکه‌های کامپیوتری', description: 'مبانی شبکه، مدل OSI و TCP/IP، مسیریابی و سوئیچینگ', schedule: 'شنبه و دوشنبه ۱۰ تا ۱۲', owner_id: 2, status: 'active', created_at: now(), updated_at: now() },
    { id: 2, title: 'پایگاه داده', description: 'مدل رابطه‌ای، SQL و طراحی پایگاه داده', schedule: 'یکشنبه و سه‌شنبه ۸ تا ۱۰', owner_id: 2, status: 'active', created_at: now(), updated_at: now() },
  ],
  memberships: [
    { id: 1, course_id: 1, student_id: 3, status: 'approved', reason: null, request_date: now(-5 * 864e5), decision_date: now(-4 * 864e5) },
    { id: 2, course_id: 1, student_id: 4, status: 'pending', reason: null, request_date: now(-864e5), decision_date: null },
  ],
  materials: [
    { id: 1, course_id: 1, title: 'مبانی مدل OSI', text: 'در این مطلب لایه‌های هفت‌گانه مدل OSI و وظیفه هر لایه مرور می‌شود.', status: 'published', publish_date: now(-4 * 864e5), created_at: now(), updated_at: now() },
    { id: 2, course_id: 1, title: 'آشنایی با TCP/IP', text: 'پیش‌نویس: مقایسه مدل TCP/IP با OSI و معرفی پروتکل‌های اصلی.', status: 'draft', publish_date: null, created_at: now(), updated_at: now() },
    { id: 3, course_id: 2, title: 'معرفی مدل رابطه‌ای', text: 'جدول، کلید اصلی و کلید خارجی و ارتباط میان جدول‌ها.', status: 'published', publish_date: now(-3 * 864e5), created_at: now(), updated_at: now() },
  ],
  attachments: [],
  resources: [
    { id: 1, title: 'جزوه شبکه‌های کامپیوتری', description: 'جزوه خلاصه فصل‌های اول تا سوم درس شبکه', category: 'شبکه', sender_id: 2, status: 'active', download_count: 3, created_at: now(), updated_at: now() },
    { id: 2, title: 'مقاله امنیت شبکه', description: 'مقاله‌ای درباره اصول امنیت در شبکه‌های محلی', category: 'امنیت', sender_id: 3, status: 'pending', download_count: 0, created_at: now(), updated_at: now() },
  ],
  resourceFiles: [],
  moderation: [],
  exams: [
    { id: 1, course_id: 1, title: 'آزمون میان‌ترم شبکه', description: 'آزمون میان‌ترم درس شبکه‌های کامپیوتری', start_at: now(-864e5), end_at: now(7 * 864e5), duration_minutes: 45, created_by: 2, created_at: now() },
  ],
  questions: [
    { id: 1, exam_id: 1, type: 'mcq', text: 'کدام لایه از مدل OSI وظیفه مسیریابی بسته‌ها را بر عهده دارد؟', options: ['لایه فیزیکی', 'لایه شبکه', 'لایه انتقال', 'لایه کاربرد'], correct_option: 1, score: 5, sort_order: 1 },
    { id: 2, exam_id: 1, type: 'mcq', text: 'پورت پیش‌فرض پروتکل HTTP کدام است؟', options: ['80', '443', '21', '25'], correct_option: 0, score: 5, sort_order: 2 },
    { id: 3, exam_id: 1, type: 'descriptive', text: 'مدل OSI را نام ببرید و وظیفه هر لایه را در یک یا دو جمله توضیح دهید.', options: null, correct_option: null, score: 10, sort_order: 3 },
  ],
  attempts: [],
  answers: [],
  logs: [
    { id: 1, user_id: 2, type: 'course_created', details: 'دوره «شبکه‌های کامپیوتری» ایجاد شد', created_at: now() },
    { id: 2, user_id: 3, type: 'login', details: 'ورود دانشجو به سامانه', created_at: now() },
    { id: 3, user_id: 3, type: 'resource_submitted', details: 'منبع «مقاله امنیت شبکه» ارسال شد و در انتظار بررسی قرار گرفت', created_at: now() },
  ],
  resetCodes: [],
};

function nextId(key) {
  store.seq[key] += 1;
  return store.seq[key];
}

module.exports = { pool, pgAvailable, query, store, nextId };
