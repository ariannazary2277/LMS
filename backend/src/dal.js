'use strict';
/**
 * dal.js — لایه دسترسی به داده (Data Access Layer).
 *
 * همه مسیرها (routes) فقط از همین توابع استفاده می‌کنند و هیچ SQL خامی
 * در routeها نیست. هر تابع دو پیاده‌سازی دارد: PostgreSQL (وقتی
 * DATABASE_URL در دسترس است) و حافظه‌ای (store در db.js) برای حالت نمایشی.
 * خروجی هر دو پیاده‌سازی شکل یکسانی دارد.
 */
const db = require('./db');

function toPublic(user) {
  if (!user) return null;
  const { password_hash, ...rest } = user;
  return rest;
}

function row(r) { return r.rows[0] || null; }

/* ------------------------------ کاربران ------------------------------ */

async function findUserByUsername(username) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM users WHERE username = $1', [username]));
  }
  return db.store.users.find((u) => u.username === username) || null;
}

async function findUserByEmail(email) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM users WHERE email = $1', [email]));
  }
  return db.store.users.find((u) => u.email === email) || null;
}

async function findUserById(id) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM users WHERE id = $1', [Number(id)]));
  }
  return db.store.users.find((u) => u.id === Number(id)) || null;
}

async function createUser(u) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      `INSERT INTO users (username, password_hash, full_name, email, role, student_number, teacher_code, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [u.username, u.password_hash, u.full_name, u.email, u.role, u.student_number || null, u.teacher_code || null, u.status || 'active']
    );
    return r.rows[0];
  }
  const user = {
    id: db.nextId('users'), username: u.username, password_hash: u.password_hash,
    full_name: u.full_name, email: u.email, role: u.role,
    student_number: u.student_number || null, teacher_code: u.teacher_code || null,
    status: u.status || 'active', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
  db.store.users.push(user);
  return user;
}

async function updateUser(id, fields) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      `UPDATE users SET full_name = COALESCE($2, full_name), email = COALESCE($3, email),
        student_number = COALESCE($4, student_number), teacher_code = COALESCE($5, teacher_code),
        updated_at = now() WHERE id = $1 RETURNING *`,
      [Number(id), fields.full_name || null, fields.email || null, fields.student_number || null, fields.teacher_code || null]
    );
    return r.rows[0] || null;
  }
  const user = db.store.users.find((u) => u.id === Number(id));
  if (!user) return null;
  if (fields.full_name) user.full_name = fields.full_name;
  if (fields.email) user.email = fields.email;
  if (fields.student_number !== undefined) user.student_number = fields.student_number;
  if (fields.teacher_code !== undefined) user.teacher_code = fields.teacher_code;
  user.updated_at = new Date().toISOString();
  return user;
}

async function listUsers(filter) {
  const f = filter || {};
  if (await db.pgAvailable()) {
    const conds = [];
    const params = [];
    if (f.role) { params.push(f.role); conds.push(`role = $${params.length}`); }
    if (f.status) { params.push(f.status); conds.push(`status = $${params.length}`); }
    if (f.q) { params.push(`%${f.q}%`); conds.push(`(username ILIKE $${params.length} OR full_name ILIKE $${params.length})`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const r = await db.query(`SELECT * FROM users ${where} ORDER BY id`, params);
    return r.rows;
  }
  return db.store.users.filter((u) =>
    (!f.role || u.role === f.role) &&
    (!f.status || u.status === f.status) &&
    (!f.q || u.username.includes(f.q) || u.full_name.includes(f.q))
  );
}

async function setUserStatus(id, status) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'UPDATE users SET status = $2, updated_at = now() WHERE id = $1 RETURNING *',
      [Number(id), status]
    );
    return r.rows[0] || null;
  }
  const user = db.store.users.find((u) => u.id === Number(id));
  if (!user) return null;
  user.status = status;
  user.updated_at = new Date().toISOString();
  return user;
}

/* --------------------------- کد بازیابی رمز --------------------------- */

async function createResetCode(userId, code, expiresAt) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO reset_codes (user_id, code, expires_at) VALUES ($1,$2,$3) RETURNING *',
      [Number(userId), code, expiresAt]
    );
    return r.rows[0];
  }
  const rc = { id: db.nextId('resetCodes'), user_id: Number(userId), code, expires_at: expiresAt, used: false, created_at: new Date().toISOString() };
  db.store.resetCodes.push(rc);
  return rc;
}

async function findValidResetCode(userId, code) {
  if (await db.pgAvailable()) {
    return row(await db.query(
      `SELECT * FROM reset_codes WHERE user_id = $1 AND code = $2 AND used = FALSE
       AND expires_at > now() ORDER BY created_at DESC LIMIT 1`,
      [Number(userId), code]
    ));
  }
  return db.store.resetCodes
    .filter((c) => c.user_id === Number(userId) && c.code === code && !c.used && new Date(c.expires_at) > new Date())
    .sort((a, b) => b.id - a.id)[0] || null;
}

async function markResetCodeUsed(id) {
  if (await db.pgAvailable()) {
    await db.query('UPDATE reset_codes SET used = TRUE WHERE id = $1', [Number(id)]);
    return;
  }
  const rc = db.store.resetCodes.find((c) => c.id === Number(id));
  if (rc) rc.used = true;
}

async function setUserPassword(id, passwordHash) {
  if (await db.pgAvailable()) {
    await db.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [Number(id), passwordHash]);
    return;
  }
  const user = db.store.users.find((u) => u.id === Number(id));
  if (user) user.password_hash = passwordHash;
}

/* ------------------------------ دوره‌ها ------------------------------ */

async function listCourses(filter) {
  const f = filter || {};
  if (await db.pgAvailable()) {
    const conds = [];
    const params = [];
    if (f.ownerId) { params.push(f.ownerId); conds.push(`owner_id = $${params.length}`); }
    if (f.status) { params.push(f.status); conds.push(`status = $${params.length}`); }
    if (f.q) { params.push(`%${f.q}%`); conds.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length})`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const r = await db.query(`SELECT * FROM courses ${where} ORDER BY id`, params);
    return r.rows;
  }
  return db.store.courses.filter((c) =>
    (!f.ownerId || c.owner_id === Number(f.ownerId)) &&
    (!f.status || c.status === f.status) &&
    (!f.q || c.title.includes(f.q) || (c.description || '').includes(f.q))
  );
}

async function getCourse(id) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM courses WHERE id = $1', [Number(id)]));
  }
  return db.store.courses.find((c) => c.id === Number(id)) || null;
}

async function createCourse(c) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO courses (title, description, schedule, owner_id) VALUES ($1,$2,$3,$4) RETURNING *',
      [c.title, c.description || null, c.schedule || null, c.owner_id]
    );
    return r.rows[0];
  }
  const course = { id: db.nextId('courses'), title: c.title, description: c.description || null, schedule: c.schedule || null, owner_id: c.owner_id, status: 'active', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  db.store.courses.push(course);
  return course;
}

async function updateCourse(id, fields) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      `UPDATE courses SET title = COALESCE($2, title), description = COALESCE($3, description),
        schedule = COALESCE($4, schedule), updated_at = now() WHERE id = $1 RETURNING *`,
      [Number(id), fields.title || null, fields.description || null, fields.schedule || null]
    );
    return r.rows[0] || null;
  }
  const course = db.store.courses.find((c) => c.id === Number(id));
  if (!course) return null;
  if (fields.title) course.title = fields.title;
  if (fields.description !== undefined) course.description = fields.description;
  if (fields.schedule !== undefined) course.schedule = fields.schedule;
  course.updated_at = new Date().toISOString();
  return course;
}

async function setCourseStatus(id, status) {
  if (await db.pgAvailable()) {
    const r = await db.query('UPDATE courses SET status = $2, updated_at = now() WHERE id = $1 RETURNING *', [Number(id), status]);
    return r.rows[0] || null;
  }
  const course = db.store.courses.find((c) => c.id === Number(id));
  if (!course) return null;
  course.status = status;
  course.updated_at = new Date().toISOString();
  return course;
}

async function deleteCourse(id) {
  if (await db.pgAvailable()) {
    await db.query('DELETE FROM courses WHERE id = $1', [Number(id)]);
    return;
  }
  db.store.courses = db.store.courses.filter((c) => c.id !== Number(id));
}

/* --------------------------- عضویت در دوره --------------------------- */

async function findMembership(courseId, studentId) {
  if (await db.pgAvailable()) {
    return row(await db.query(
      'SELECT * FROM course_memberships WHERE course_id = $1 AND student_id = $2 ORDER BY id DESC LIMIT 1',
      [Number(courseId), Number(studentId)]
    ));
  }
  return db.store.memberships
    .filter((m) => m.course_id === Number(courseId) && m.student_id === Number(studentId))
    .sort((a, b) => b.id - a.id)[0] || null;
}

async function createMembership(courseId, studentId) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO course_memberships (course_id, student_id) VALUES ($1,$2) RETURNING *',
      [Number(courseId), Number(studentId)]
    );
    return r.rows[0];
  }
  const m = { id: db.nextId('memberships'), course_id: Number(courseId), student_id: Number(studentId), status: 'pending', reason: null, request_date: new Date().toISOString(), decision_date: null };
  db.store.memberships.push(m);
  return m;
}

async function listMembershipsForCourse(courseId, status) {
  if (await db.pgAvailable()) {
    const r = status
      ? await db.query('SELECT * FROM course_memberships WHERE course_id = $1 AND status = $2 ORDER BY request_date', [Number(courseId), status])
      : await db.query('SELECT * FROM course_memberships WHERE course_id = $1 ORDER BY request_date', [Number(courseId)]);
    return r.rows;
  }
  return db.store.memberships.filter((m) => m.course_id === Number(courseId) && (!status || m.status === status));
}

async function listRequestsForOwner(ownerId, status) {
  if (await db.pgAvailable()) {
    const r = status
      ? await db.query(
          `SELECT m.* FROM course_memberships m JOIN courses c ON c.id = m.course_id
           WHERE c.owner_id = $1 AND m.status = $2 ORDER BY m.request_date`,
          [Number(ownerId), status])
      : await db.query(
          `SELECT m.* FROM course_memberships m JOIN courses c ON c.id = m.course_id
           WHERE c.owner_id = $1 ORDER BY m.request_date`,
          [Number(ownerId)]);
    return r.rows;
  }
  const courseIds = db.store.courses.filter((c) => c.owner_id === Number(ownerId)).map((c) => c.id);
  return db.store.memberships.filter((m) => courseIds.includes(m.course_id) && (!status || m.status === status));
}

async function decideMembership(id, status, reason) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      `UPDATE course_memberships SET status = $2, reason = $3, decision_date = now()
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [Number(id), status, reason || null]
    );
    return r.rows[0] || null;
  }
  const m = db.store.memberships.find((x) => x.id === Number(id));
  if (!m || m.status !== 'pending') return null;
  m.status = status;
  m.reason = reason || null;
  m.decision_date = new Date().toISOString();
  return m;
}

async function isApprovedMember(courseId, studentId) {
  const m = await findMembership(courseId, studentId);
  return !!(m && m.status === 'approved');
}

async function countApprovedMembers(courseId) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      "SELECT COUNT(*)::int AS n FROM course_memberships WHERE course_id = $1 AND status = 'approved'",
      [Number(courseId)]
    );
    return r.rows[0].n;
  }
  return db.store.memberships.filter((m) => m.course_id === Number(courseId) && m.status === 'approved').length;
}

async function listMembershipsForStudent(studentId) {
  if (await db.pgAvailable()) {
    const r = await db.query('SELECT * FROM course_memberships WHERE student_id = $1 ORDER BY request_date', [Number(studentId)]);
    return r.rows;
  }
  return db.store.memberships.filter((m) => m.student_id === Number(studentId));
}

/* --------------------------- مطالب آموزشی --------------------------- */

async function listMaterials(courseId, includeDrafts) {
  if (await db.pgAvailable()) {
    const r = includeDrafts
      ? await db.query('SELECT * FROM course_materials WHERE course_id = $1 ORDER BY id', [Number(courseId)])
      : await db.query("SELECT * FROM course_materials WHERE course_id = $1 AND status = 'published' ORDER BY publish_date DESC NULLS LAST, id", [Number(courseId)]);
    return r.rows;
  }
  return db.store.materials
    .filter((m) => m.course_id === Number(courseId) && (includeDrafts || m.status === 'published'))
    .sort((a, b) => (b.publish_date || '').localeCompare(a.publish_date || ''));
}

async function getMaterial(id) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM course_materials WHERE id = $1', [Number(id)]));
  }
  return db.store.materials.find((m) => m.id === Number(id)) || null;
}

async function createMaterial(m) {
  const publishDate = m.status === 'published' ? new Date().toISOString() : null;
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO course_materials (course_id, title, text, status, publish_date) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [Number(m.course_id), m.title, m.text, m.status || 'draft', publishDate]
    );
    return r.rows[0];
  }
  const mat = { id: db.nextId('materials'), course_id: Number(m.course_id), title: m.title, text: m.text, status: m.status || 'draft', publish_date: publishDate, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  db.store.materials.push(mat);
  return mat;
}

async function updateMaterial(id, fields) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      `UPDATE course_materials SET title = COALESCE($2, title), text = COALESCE($3, text),
        status = COALESCE($4, status),
        publish_date = CASE WHEN $4 = 'published' AND publish_date IS NULL THEN now() ELSE publish_date END,
        updated_at = now() WHERE id = $1 RETURNING *`,
      [Number(id), fields.title || null, fields.text || null, fields.status || null]
    );
    return r.rows[0] || null;
  }
  const mat = db.store.materials.find((m) => m.id === Number(id));
  if (!mat) return null;
  if (fields.title) mat.title = fields.title;
  if (fields.text) mat.text = fields.text;
  if (fields.status) {
    if (fields.status === 'published' && !mat.publish_date) mat.publish_date = new Date().toISOString();
    mat.status = fields.status;
  }
  mat.updated_at = new Date().toISOString();
  return mat;
}

async function deleteMaterial(id) {
  if (await db.pgAvailable()) {
    await db.query('DELETE FROM course_materials WHERE id = $1', [Number(id)]);
    return;
  }
  db.store.materials = db.store.materials.filter((m) => m.id !== Number(id));
}

async function addAttachment(materialId, file) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO material_attachments (material_id, file_name, file_path, file_type, size_bytes) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [Number(materialId), file.file_name, file.file_path, file.file_type || null, file.size_bytes || 0]
    );
    return r.rows[0];
  }
  const a = { id: db.nextId('attachments'), material_id: Number(materialId), file_name: file.file_name, file_path: file.file_path, file_type: file.file_type || null, size_bytes: file.size_bytes || 0, created_at: new Date().toISOString() };
  db.store.attachments.push(a);
  return a;
}

async function listAttachments(materialId) {
  if (await db.pgAvailable()) {
    const r = await db.query('SELECT * FROM material_attachments WHERE material_id = $1 ORDER BY id', [Number(materialId)]);
    return r.rows;
  }
  return db.store.attachments.filter((a) => a.material_id === Number(materialId));
}

/* ------------------------- کتابخانه مجازی ------------------------- */

async function createResource(r) {
  if (await db.pgAvailable()) {
    const res = await db.query(
      'INSERT INTO resources (title, description, category, sender_id) VALUES ($1,$2,$3,$4) RETURNING *',
      [r.title, r.description || null, r.category || 'عمومی', r.sender_id]
    );
    return res.rows[0];
  }
  const resource = { id: db.nextId('resources'), title: r.title, description: r.description || null, category: r.category || 'عمومی', sender_id: r.sender_id, status: 'pending', download_count: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  db.store.resources.push(resource);
  return resource;
}

async function listResources(filter) {
  const f = filter || {};
  if (await db.pgAvailable()) {
    const conds = [];
    const params = [];
    if (!f.includeAll) conds.push("status = 'active'");
    if (f.category) { params.push(f.category); conds.push(`category = $${params.length}`); }
    if (f.q) { params.push(`%${f.q}%`); conds.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length})`); }
    if (f.status) { params.push(f.status); conds.push(`status = $${params.length}`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const r = await db.query(`SELECT * FROM resources ${where} ORDER BY created_at DESC`, params);
    return r.rows;
  }
  return db.store.resources.filter((x) =>
    (f.includeAll || x.status === 'active') &&
    (!f.category || x.category === f.category) &&
    (!f.status || x.status === f.status) &&
    (!f.q || x.title.includes(f.q) || (x.description || '').includes(f.q))
  ).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
}

async function getResource(id) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM resources WHERE id = $1', [Number(id)]));
  }
  return db.store.resources.find((x) => x.id === Number(id)) || null;
}

async function setResourceStatus(id, status) {
  if (await db.pgAvailable()) {
    const r = await db.query('UPDATE resources SET status = $2, updated_at = now() WHERE id = $1 RETURNING *', [Number(id), status]);
    return r.rows[0] || null;
  }
  const x = db.store.resources.find((r) => r.id === Number(id));
  if (!x) return null;
  x.status = status;
  x.updated_at = new Date().toISOString();
  return x;
}

async function addResourceFile(resourceId, file) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO resource_files (resource_id, file_name, file_path, file_type, size_bytes) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [Number(resourceId), file.file_name, file.file_path, file.file_type || null, file.size_bytes || 0]
    );
    return r.rows[0];
  }
  const f = { id: db.nextId('resourceFiles'), resource_id: Number(resourceId), file_name: file.file_name, file_path: file.file_path, file_type: file.file_type || null, size_bytes: file.size_bytes || 0, created_at: new Date().toISOString() };
  db.store.resourceFiles.push(f);
  return f;
}

async function listResourceFiles(resourceId) {
  if (await db.pgAvailable()) {
    const r = await db.query('SELECT * FROM resource_files WHERE resource_id = $1 ORDER BY id', [Number(resourceId)]);
    return r.rows;
  }
  return db.store.resourceFiles.filter((f) => f.resource_id === Number(resourceId));
}

async function incrementDownloads(id) {
  if (await db.pgAvailable()) {
    await db.query('UPDATE resources SET download_count = download_count + 1 WHERE id = $1', [Number(id)]);
    return;
  }
  const x = db.store.resources.find((r) => r.id === Number(id));
  if (x) x.download_count += 1;
}

async function addModeration(m) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO moderation_history (resource_id, admin_id, action, reason) VALUES ($1,$2,$3,$4) RETURNING *',
      [Number(m.resource_id), Number(m.admin_id), m.action, m.reason || null]
    );
    return r.rows[0];
  }
  const rowMod = { id: db.nextId('moderation'), resource_id: Number(m.resource_id), admin_id: Number(m.admin_id), action: m.action, reason: m.reason || null, reviewed_at: new Date().toISOString() };
  db.store.moderation.push(rowMod);
  return rowMod;
}

async function listModeration(resourceId) {
  if (await db.pgAvailable()) {
    const r = resourceId
      ? await db.query('SELECT * FROM moderation_history WHERE resource_id = $1 ORDER BY reviewed_at DESC', [Number(resourceId)])
      : await db.query('SELECT * FROM moderation_history ORDER BY reviewed_at DESC LIMIT 100');
    return r.rows;
  }
  return db.store.moderation
    .filter((m) => !resourceId || m.resource_id === Number(resourceId))
    .sort((a, b) => (b.reviewed_at || '').localeCompare(a.reviewed_at || ''));
}

/* ------------------------------ آزمون‌ها ------------------------------ */

async function createExam(e, questions) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO exams (course_id, title, description, start_at, end_at, duration_minutes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [Number(e.course_id), e.title, e.description || null, e.start_at, e.end_at, Number(e.duration_minutes) || 60, e.created_by]
    );
    const exam = r.rows[0];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      await db.query(
        'INSERT INTO exam_questions (exam_id, type, text, options, correct_option, score, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [exam.id, q.type, q.text, q.options ? JSON.stringify(q.options) : null, q.correct_option ?? null, Number(q.score) || 1, i + 1]
      );
    }
    return exam;
  }
  const exam = { id: db.nextId('exams'), course_id: Number(e.course_id), title: e.title, description: e.description || null, start_at: e.start_at, end_at: e.end_at, duration_minutes: Number(e.duration_minutes) || 60, created_by: e.created_by, created_at: new Date().toISOString() };
  db.store.exams.push(exam);
  questions.forEach((q, i) => {
    db.store.questions.push({ id: db.nextId('questions'), exam_id: exam.id, type: q.type, text: q.text, options: q.options || null, correct_option: q.correct_option ?? null, score: Number(q.score) || 1, sort_order: i + 1 });
  });
  return exam;
}

async function listExamsByCourse(courseId) {
  if (await db.pgAvailable()) {
    const r = await db.query('SELECT * FROM exams WHERE course_id = $1 ORDER BY start_at', [Number(courseId)]);
    return r.rows;
  }
  return db.store.exams.filter((e) => e.course_id === Number(courseId));
}

async function getExam(id) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM exams WHERE id = $1', [Number(id)]));
  }
  return db.store.exams.find((e) => e.id === Number(id)) || null;
}

async function getExamQuestions(examId, hideAnswers) {
  let qs;
  if (await db.pgAvailable()) {
    const r = await db.query('SELECT * FROM exam_questions WHERE exam_id = $1 ORDER BY sort_order, id', [Number(examId)]);
    qs = r.rows;
  } else {
    qs = db.store.questions.filter((q) => q.exam_id === Number(examId)).sort((a, b) => a.sort_order - b.sort_order);
  }
  if (!hideAnswers) return qs;
  // برای دانشجو پاسخ درست ارسال نمی‌شود.
  return qs.map((q) => ({ ...q, correct_option: undefined }));
}

async function findAttempt(examId, studentId) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM exam_attempts WHERE exam_id = $1 AND student_id = $2', [Number(examId), Number(studentId)]));
  }
  return db.store.attempts.find((a) => a.exam_id === Number(examId) && a.student_id === Number(studentId)) || null;
}

async function getAttempt(id) {
  if (await db.pgAvailable()) {
    return row(await db.query('SELECT * FROM exam_attempts WHERE id = $1', [Number(id)]));
  }
  return db.store.attempts.find((a) => a.id === Number(id)) || null;
}

async function createAttempt(a) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO exam_attempts (exam_id, student_id, deadline_at) VALUES ($1,$2,$3) RETURNING *',
      [Number(a.exam_id), Number(a.student_id), a.deadline_at]
    );
    return r.rows[0];
  }
  const att = { id: db.nextId('attempts'), exam_id: Number(a.exam_id), student_id: Number(a.student_id), started_at: new Date().toISOString(), deadline_at: a.deadline_at, submitted_at: null, status: 'in_progress', mcq_score: 0, score: null };
  db.store.attempts.push(att);
  return att;
}

async function saveAnswer(attemptId, questionId, data) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      `INSERT INTO exam_answers (attempt_id, question_id, selected_option, answer_text)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (attempt_id, question_id)
       DO UPDATE SET selected_option = EXCLUDED.selected_option, answer_text = EXCLUDED.answer_text, updated_at = now()
       RETURNING *`,
      [Number(attemptId), Number(questionId), data.selected_option ?? null, data.answer_text ?? null]
    );
    return r.rows[0];
  }
  let ans = db.store.answers.find((x) => x.attempt_id === Number(attemptId) && x.question_id === Number(questionId));
  if (!ans) {
    ans = { id: db.nextId('answers'), attempt_id: Number(attemptId), question_id: Number(questionId), selected_option: null, answer_text: null, score: null, updated_at: new Date().toISOString() };
    db.store.answers.push(ans);
  }
  if (data.selected_option !== undefined) ans.selected_option = data.selected_option;
  if (data.answer_text !== undefined) ans.answer_text = data.answer_text;
  ans.updated_at = new Date().toISOString();
  return ans;
}

async function listAttemptAnswers(attemptId) {
  if (await db.pgAvailable()) {
    const r = await db.query('SELECT * FROM exam_answers WHERE attempt_id = $1 ORDER BY id', [Number(attemptId)]);
    return r.rows;
  }
  return db.store.answers.filter((a) => a.attempt_id === Number(attemptId));
}

async function submitAttempt(id, data) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      `UPDATE exam_attempts SET status = $2, mcq_score = $3, score = $4, submitted_at = now()
       WHERE id = $1 RETURNING *`,
      [Number(id), data.status, Number(data.mcq_score) || 0, data.score ?? null]
    );
    return r.rows[0] || null;
  }
  const att = db.store.attempts.find((a) => a.id === Number(id));
  if (!att) return null;
  att.status = data.status;
  att.mcq_score = Number(data.mcq_score) || 0;
  att.score = data.score ?? null;
  att.submitted_at = new Date().toISOString();
  return att;
}

async function listAttemptsForExam(examId) {
  if (await db.pgAvailable()) {
    const r = await db.query('SELECT * FROM exam_attempts WHERE exam_id = $1 ORDER BY started_at', [Number(examId)]);
    return r.rows;
  }
  return db.store.attempts.filter((a) => a.exam_id === Number(examId));
}

async function listAttemptsForStudent(studentId) {
  if (await db.pgAvailable()) {
    const r = await db.query('SELECT * FROM exam_attempts WHERE student_id = $1 ORDER BY started_at DESC', [Number(studentId)]);
    return r.rows;
  }
  return db.store.attempts.filter((a) => a.student_id === Number(studentId));
}

async function gradeAnswer(attemptId, questionId, score) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'UPDATE exam_answers SET score = $3 WHERE attempt_id = $1 AND question_id = $2 RETURNING *',
      [Number(attemptId), Number(questionId), Number(score)]
    );
    return r.rows[0] || null;
  }
  const ans = db.store.answers.find((a) => a.attempt_id === Number(attemptId) && a.question_id === Number(questionId));
  if (!ans) return null;
  ans.score = Number(score);
  return ans;
}

async function setAttemptScore(id, score) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      "UPDATE exam_attempts SET score = $2, status = 'graded' WHERE id = $1 RETURNING *",
      [Number(id), Number(score)]
    );
    return r.rows[0] || null;
  }
  const att = db.store.attempts.find((a) => a.id === Number(id));
  if (!att) return null;
  att.score = Number(score);
  att.status = 'graded';
  return att;
}

/* --------------------------- گزارش فعالیت --------------------------- */

async function addLog(userId, type, details) {
  if (await db.pgAvailable()) {
    const r = await db.query(
      'INSERT INTO activity_logs (user_id, type, details) VALUES ($1,$2,$3) RETURNING *',
      [userId ? Number(userId) : null, type, details || '']
    );
    return r.rows[0];
  }
  const log = { id: db.nextId('logs'), user_id: userId ? Number(userId) : null, type, details: details || '', created_at: new Date().toISOString() };
  db.store.logs.push(log);
  return log;
}

async function listLogs(filter) {
  const f = filter || {};
  if (await db.pgAvailable()) {
    const conds = [];
    const params = [];
    if (f.userId) { params.push(f.userId); conds.push(`user_id = $${params.length}`); }
    if (f.type) { params.push(f.type); conds.push(`type = $${params.length}`); }
    if (f.from) { params.push(f.from); conds.push(`created_at >= $${params.length}`); }
    if (f.to) { params.push(f.to); conds.push(`created_at <= $${params.length}`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const r = await db.query(`SELECT * FROM activity_logs ${where} ORDER BY created_at DESC LIMIT 500`, params);
    return r.rows;
  }
  return db.store.logs.filter((l) =>
    (!f.userId || l.user_id === Number(f.userId)) &&
    (!f.type || l.type === f.type) &&
    (!f.from || new Date(l.created_at) >= new Date(f.from)) &&
    (!f.to || new Date(l.created_at) <= new Date(f.to))
  ).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 500);
}

module.exports = {
  toPublic,
  findUserByUsername, findUserByEmail, findUserById, createUser, updateUser,
  listUsers, setUserStatus,
  createResetCode, findValidResetCode, markResetCodeUsed, setUserPassword,
  listCourses, getCourse, createCourse, updateCourse, setCourseStatus, deleteCourse,
  findMembership, createMembership, listMembershipsForCourse, listRequestsForOwner,
  decideMembership, isApprovedMember, countApprovedMembers, listMembershipsForStudent,
  listMaterials, getMaterial, createMaterial, updateMaterial, deleteMaterial,
  addAttachment, listAttachments,
  createResource, listResources, getResource, setResourceStatus, addResourceFile,
  listResourceFiles, incrementDownloads, addModeration, listModeration,
  createExam, listExamsByCourse, getExam, getExamQuestions,
  findAttempt, getAttempt, createAttempt, saveAnswer, listAttemptAnswers,
  submitAttempt, listAttemptsForExam, listAttemptsForStudent, gradeAnswer, setAttemptScore,
  addLog, listLogs,
};
