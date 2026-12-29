'use strict';
/* فرانت‌اند سامانه — SPA ساده با JavaScript خالص (بدون فریم‌ورک).
 * توکن JWT در localStorage نگه داشته می‌شود و با هر درخواست API
 * در هدر Authorization ارسال می‌شود.
 * اگر API در دسترس نباشد، بنر حالت نمایشی نمایش داده می‌شود و از
 * کاربر خواسته می‌شود بک‌اند را اجرا کند (DEMO_MODE).
 */
const App = (() => {
  const API = '/api';
  let user = null;
  let token = localStorage.getItem('lms_token') || null;
  let examTimer = null;
  let examState = null; // { attempt, questions, deadline }

  const view = document.getElementById('view');
  const toastEl = document.getElementById('toast');

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg, isError) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('error', !!isError);
    toastEl.hidden = false;
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => { toastEl.hidden = true; }, 3500);
  }

  async function api(path, opts) {
    const options = opts || {};
    options.headers = options.headers || {};
    if (token) options.headers.Authorization = 'Bearer ' + token;
    let res;
    try {
      res = await fetch(API + path, options);
    } catch (e) {
      throw new Error('ارتباط با سرور برقرار نشد. مطمئن شوید بک‌اند اجرا شده است (npm start یا docker compose up).');
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* پاسخ بدون JSON */ }
    if (res.status === 401) { logout(true); throw new Error(data.error || 'نشست شما منقضی شده است.'); }
    if (!res.ok) throw new Error(data.error || 'خطایی رخ داد.');
    return data;
  }

  function setUser(u, t) {
    user = u;
    if (t) { token = t; localStorage.setItem('lms_token', t); }
    renderUserbox();
  }

  function logout(silent) {
    user = null; token = null;
    localStorage.removeItem('lms_token');
    stopExamTimer();
    renderUserbox();
    if (!silent) toast('با موفقیت خارج شدید.');
    location.hash = '#/login';
    render();
  }

  function renderUserbox() {
    const box = document.getElementById('userbox');
    const navAdmin = document.getElementById('nav-admin');
    if (user) {
      box.innerHTML = '<span>' + esc(user.full_name) + ' (' + roleFa(user.role) + ')</span>' +
        '<button onclick="App.logout()">خروج</button>';
      navAdmin.hidden = user.role !== 'admin';
    } else {
      box.innerHTML = '<a href="#/login" style="color:#fff">ورود</a>';
      navAdmin.hidden = true;
    }
    document.querySelectorAll('#nav a[data-route]').forEach((a) => {
      a.classList.toggle('active', ('#/' + a.dataset.route) === location.hash.split('/')[0] + '/' + (location.hash.split('/')[1] || ''));
    });
  }

  function roleFa(role) {
    return role === 'admin' ? 'مدیر سامانه' : role === 'professor' ? 'استاد' : 'دانشجو';
  }

  function statusBadge(status) {
    const map = {
      active: ['green', 'فعال'], pending: ['gold', 'در انتظار بررسی'],
      approved: ['green', 'تأییدشده'], rejected: ['red', 'ردشده'],
      inactive: ['red', 'غیرفعال'], draft: ['gold', 'پیش‌نویس'],
      published: ['green', 'منتشرشده'], in_progress: ['gold', 'در حال برگزاری'],
      submitted: ['green', 'تحویل داده شد'], waiting_grading: ['gold', 'در انتظار تصحیح'],
      graded: ['green', 'تصحیح‌شده'],
    };
    const m = map[status] || ['', status];
    return '<span class="badge ' + m[0] + '">' + esc(m[1]) + '</span>';
  }

  function fmtDate(d) {
    if (!d) return '—';
    return new Date(d).toLocaleString('fa-IR');
  }

  function demoBox() {
    return '<div class="demo-box"><strong>حساب‌های نمایشی</strong> (رمز همه: <code>123456</code>)' +
      '<br>مدیر سامانه: <code>admin</code> &nbsp;|&nbsp; استاد: <code>ostad1</code>' +
      '<br>دانشجو: <code>daneshjoo1</code> &nbsp;|&nbsp; دانشجو: <code>daneshjoo2</code></div>';
  }

  function requireAuth() {
    if (!user) { location.hash = '#/login'; return false; }
    return true;
  }

  /* ------------------------------ مسیریابی ------------------------------ */

  function render() {
    stopExamTimer();
    const hash = location.hash || '#/dashboard';
    const parts = hash.replace(/^#\//, '').split('/');
    const page = parts[0] || 'dashboard';
    if (page === 'login') return renderLogin();
    if (!user) { location.hash = '#/login'; return renderLogin(); }
    if (page === 'dashboard') return renderDashboard();
    if (page === 'courses') return renderCourses();
    if (page === 'course') return renderCourseDetail(Number(parts[1]));
    if (page === 'library') return renderLibrary();
    if (page === 'exams') return renderExams();
    if (page === 'exam') return renderExamTake(Number(parts[1]));
    if (page === 'result') return renderResult(Number(parts[1]));
    if (page === 'grade') return renderGrade(Number(parts[1]));
    if (page === 'admin') return renderAdmin();
    if (page === 'profile') return renderProfile();
    return renderDashboard();
  }

  /* --------------------------- ورود / ثبت‌نام --------------------------- */

  function renderLogin() {
    view.innerHTML =
      '<div class="grid-2">' +
      '<div class="card"><h2>ورود به سامانه</h2>' +
      '<form onsubmit="return App.login(event)">' +
      '<label>نام کاربری</label><input name="username" required>' +
      '<label>رمز عبور</label><input name="password" type="password" required>' +
      '<button class="btn" type="submit">ورود</button></form>' +
      '<p class="muted"><a href="#" onclick="App.showForgot(event)">رمز عبور را فراموش کرده‌ام</a></p>' +
      '<div id="forgot-box"></div>' + demoBox() + '</div>' +
      '<div class="card"><h2>ثبت‌نام</h2>' +
      '<form onsubmit="return App.register(event)">' +
      '<label>نام کامل</label><input name="full_name" required>' +
      '<label>نام کاربری</label><input name="username" required>' +
      '<label>ایمیل</label><input name="email" type="email" required dir="ltr">' +
      '<label>رمز عبور (حداقل ۶ کاراکتر)</label><input name="password" type="password" required minlength="6">' +
      '<label>نقش</label><select name="role"><option value="student">دانشجو</option><option value="professor">استاد</option></select>' +
      '<label>شماره دانشجویی (دانشجو)</label><input name="student_number">' +
      '<label>کد استادی (استاد)</label><input name="teacher_code">' +
      '<button class="btn" type="submit">ثبت‌نام</button></form>' +
      '<p class="muted">ثبت‌نام آزاد است و نیاز به تأیید مدیر ندارد (UC-01).</p></div></div>';
    renderUserbox();
  }

  async function login(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const data = await api('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: f.get('username'), password: f.get('password') }),
      });
      setUser(data.user, data.token);
      toast('خوش آمدید، ' + data.user.full_name);
      location.hash = '#/dashboard';
      render();
    } catch (err) { toast(err.message, true); }
    return false;
  }

  async function register(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const data = await api('/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: f.get('username'), password: f.get('password'),
          full_name: f.get('full_name'), email: f.get('email'), role: f.get('role'),
          student_number: f.get('student_number') || undefined,
          teacher_code: f.get('teacher_code') || undefined,
        }),
      });
      toast(data.message || 'ثبت‌نام انجام شد.');
      if (data.token) { setUser(data.user, data.token); location.hash = '#/dashboard'; render(); }
    } catch (err) { toast(err.message, true); }
    return false;
  }

  function showForgot(e) {
    e.preventDefault();
    document.getElementById('forgot-box').innerHTML =
      '<hr><h3>بازیابی رمز عبور</h3>' +
      '<form onsubmit="return App.forgot(event)">' +
      '<label>نام کاربری</label><input name="username" required>' +
      '<button class="btn secondary" type="submit">دریافت کد بازیابی</button></form>' +
      '<div id="reset-box"></div>';
  }

  async function forgot(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const data = await api('/auth/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: f.get('username') }),
      });
      document.getElementById('reset-box').innerHTML =
        '<p>' + esc(data.message) + (data.reset_code ? ' <code>' + esc(data.reset_code) + '</code>' : '') + '</p>' +
        '<form onsubmit="return App.resetPassword(event)">' +
        '<input type="hidden" name="username" value="' + esc(f.get('username')) + '">' +
        '<label>کد بازیابی</label><input name="code" required dir="ltr">' +
        '<label>رمز عبور جدید</label><input name="new_password" type="password" required minlength="6">' +
        '<button class="btn" type="submit">تغییر رمز عبور</button></form>';
    } catch (err) { toast(err.message, true); }
    return false;
  }

  async function resetPassword(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const data = await api('/auth/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: f.get('username'), code: f.get('code'), new_password: f.get('new_password') }),
      });
      toast(data.message);
    } catch (err) { toast(err.message, true); }
    return false;
  }

  /* ------------------------------ داشبورد ------------------------------ */

  async function renderDashboard() {
    if (!requireAuth()) return;
    view.innerHTML = '<div class="card"><h2>داشبورد ' + esc(user.full_name) + '</h2>' +
      '<p class="muted">نقش: ' + roleFa(user.role) + ' — نام کاربری: ' + esc(user.username) + '</p><div id="dash-body">در حال بارگذاری…</div></div>';
    try {
      const { courses } = await api('/courses');
      let html = '<div class="grid">';
      html += '<div class="card"><h3>دوره‌ها</h3><p>' + courses.length + ' دوره فعال در سامانه</p>' +
        '<a class="btn" href="#/courses">مشاهده دوره‌ها</a></div>';
      if (user.role === 'professor') {
        const mine = courses.filter((c) => c.owner_id === user.id);
        let pending = 0;
        for (const c of mine) {
          const r = await api('/courses/' + c.id + '/requests?status=pending');
          pending += r.requests.length;
        }
        html += '<div class="card"><h3>دوره‌های من</h3><p>' + mine.length + ' دوره — ' + pending + ' درخواست عضویت در انتظار بررسی</p></div>';
      }
      if (user.role === 'student') {
        const mine = courses.filter((c) => c.my_membership === 'approved');
        const pending = courses.filter((c) => c.my_membership === 'pending');
        html += '<div class="card"><h3>دوره‌های من</h3><p>' + mine.length + ' دوره عضو شده — ' + pending.length + ' درخواست در انتظار</p></div>';
      }
      if (user.role === 'admin') {
        const mod = await api('/library/moderation?status=pending');
        const users = await api('/admin/users');
        html += '<div class="card"><h3>مدیریت سامانه</h3><p>' + users.users.length + ' کاربر — ' + mod.resources.length + ' منبع در انتظار بررسی</p>' +
          '<a class="btn" href="#/admin">پنل مدیریت</a></div>';
      }
      html += '<div class="card"><h3>کتابخانه مجازی</h3><p>منابع آموزشی و علمی</p><a class="btn" href="#/library">ورود به کتابخانه</a></div>';
      html += '</div>';
      document.getElementById('dash-body').innerHTML = html;
    } catch (err) {
      document.getElementById('dash-body').innerHTML = '<p class="muted">' + esc(err.message) + '</p>';
    }
    renderUserbox();
  }

  /* ------------------------------ دوره‌ها ------------------------------ */

  async function renderCourses() {
    if (!requireAuth()) return;
    view.innerHTML = '<div class="card"><h2>دوره‌ها</h2><div id="course-list">در حال بارگذاری…</div></div>' +
      (user.role === 'professor'
        ? '<div class="card"><h3>ایجاد دوره جدید</h3><form onsubmit="return App.createCourse(event)">' +
          '<label>عنوان</label><input name="title" required>' +
          '<label>توضیحات</label><textarea name="description"></textarea>' +
          '<label>زمان‌بندی</label><input name="schedule" placeholder="مثلاً شنبه و دوشنبه ۱۰ تا ۱۲">' +
          '<button class="btn" type="submit">ایجاد دوره</button></form></div>'
        : '');
    try {
      const { courses } = await api('/courses');
      if (!courses.length) {
        document.getElementById('course-list').innerHTML = '<p class="empty">هنوز دوره‌ای ثبت نشده است.</p>';
      } else {
        document.getElementById('course-list').innerHTML = '<div class="grid">' + courses.map((c) =>
          '<div class="card"><h3>' + esc(c.title) + '</h3>' +
          '<p class="muted">' + esc(c.description || '') + '</p>' +
          '<p class="muted">زمان‌بندی: ' + esc(c.schedule || '—') + '</p>' +
          '<p>' + statusBadge(c.status) + ' ' +
          (c.my_membership ? statusBadge(c.my_membership) : '') + '</p>' +
          '<a class="btn small" href="#/course/' + c.id + '">مشاهده دوره</a></div>'
        ).join('') + '</div>';
      }
    } catch (err) { toast(err.message, true); }
    renderUserbox();
  }

  async function createCourse(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('/courses', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: f.get('title'), description: f.get('description'), schedule: f.get('schedule') }),
      });
      toast('دوره ایجاد شد.');
      renderCourses();
    } catch (err) { toast(err.message, true); }
    return false;
  }

  async function renderCourseDetail(id) {
    if (!requireAuth()) return;
    view.innerHTML = '<div id="course-detail">در حال بارگذاری…</div>';
    try {
      const { course, my_membership, member_count } = await api('/courses/' + id);
      const isOwner = user.role === 'professor' && course.owner_id === user.id;
      let html = '<div class="card"><h2>' + esc(course.title) + '</h2>' +
        '<p>' + esc(course.description || '') + '</p>' +
        '<p class="muted">زمان‌بندی: ' + esc(course.schedule || '—') + ' — اعضا: ' + member_count + ' نفر</p>' +
        '<p>' + statusBadge(course.status) + ' ' + (my_membership ? statusBadge(my_membership) : '') + '</p>';
      if (user.role === 'student' && !my_membership) {
        html += '<button class="btn" onclick="App.joinCourse(' + course.id + ')">درخواست عضویت در دوره</button>';
      }
      if (user.role === 'student' && my_membership === 'pending') {
        html += '<p class="muted">درخواست عضویت شما در انتظار بررسی استاد است.</p>';
      }
      if (isOwner) {
        html += '<div class="row mt"><button class="btn secondary small" onclick="App.deleteCourse(' + course.id + ')">حذف / غیرفعال‌سازی دوره</button></div>';
      }
      html += '</div>';

      // مطالب دوره
      html += '<div class="card"><h3>مطالب دوره</h3><div id="materials">در حال بارگذاری…</div></div>';
      // آزمون‌ها
      html += '<div class="card"><h3>آزمون‌ها</h3><div id="exams">در حال بارگذاری…</div></div>';
      // درخواست‌های عضویت (استاد مالک)
      if (isOwner) html += '<div class="card"><h3>درخواست‌های عضویت</h3><div id="requests">در حال بارگذاری…</div></div>';
      // فرم انتشار مطلب (استاد مالک)
      if (isOwner) {
        html += '<div class="card"><h3>انتشار مطلب آموزشی</h3><form onsubmit="return App.addMaterial(event,' + course.id + ')">' +
          '<label>عنوان</label><input name="title" required>' +
          '<label>متن</label><textarea name="text" required></textarea>' +
          '<label>وضعیت</label><select name="status"><option value="draft">پیش‌نویس</option><option value="published">منتشرشده</option></select>' +
          '<label>فایل پیوست (اختیاری)</label><input type="file" name="file">' +
          '<button class="btn" type="submit">ثبت مطلب</button></form></div>';
        html += '<div class="card"><h3>تعریف آزمون</h3><form onsubmit="return App.createExam(event,' + course.id + ')">' +
          '<label>عنوان آزمون</label><input name="title" required>' +
          '<label>توضیحات</label><input name="description">' +
          '<label>زمان شروع</label><input name="start_at" type="datetime-local" required>' +
          '<label>زمان پایان</label><input name="end_at" type="datetime-local" required>' +
          '<label>مدت آزمون (دقیقه)</label><input name="duration_minutes" type="number" value="45" min="1" required>' +
          '<div id="question-rows"></div>' +
          '<button class="btn secondary" type="button" onclick="App.addQuestionRow()">+ افزودن سؤال</button>' +
          '<br><button class="btn" type="submit">ایجاد آزمون</button></form></div>';
      }
      view.innerHTML = html;
      loadMaterials(course.id, isOwner);
      loadCourseExams(course.id);
      if (isOwner) loadRequests(course.id);
    } catch (err) { toast(err.message, true); }
    renderUserbox();
  }

  async function loadMaterials(courseId, isOwner) {
    try {
      const { materials } = await api('/courses/' + courseId + '/materials');
      const el = document.getElementById('materials');
      if (!el) return;
      if (!materials.length) { el.innerHTML = '<p class="empty">هنوز مطلبی در این دوره منتشر نشده است.</p>'; return; }
      el.innerHTML = materials.map((m) =>
        '<div class="question"><p>' + esc(m.title) + ' ' + statusBadge(m.status) + '</p>' +
        '<p>' + esc(m.text) + '</p>' +
        '<p class="muted">تاریخ انتشار: ' + fmtDate(m.publish_date) + '</p>' +
        (m.attachments || []).map((a) => '<span class="muted">پیوست: ' + esc(a.file_name) + '</span>').join('<br>') +
        (isOwner ? '<div class="row"><button class="btn small secondary" onclick="App.toggleMaterial(' + courseId + ',' + m.id + ',\'' + (m.status === 'published' ? 'draft' : 'published') + '\')">' + (m.status === 'published' ? 'بازگرداندن به پیش‌نویس' : 'انتشار') + '</button>' +
          '<button class="btn small danger" onclick="App.deleteMaterial(' + courseId + ',' + m.id + ')">حذف</button></div>' : '') +
        '</div>'
      ).join('');
    } catch (err) {
      const el = document.getElementById('materials');
      if (el) el.innerHTML = '<p class="muted">' + esc(err.message) + '</p>';
    }
  }

  async function loadCourseExams(courseId) {
    try {
      const { exams } = await api('/exams/course/' + courseId);
      const el = document.getElementById('exams');
      if (!el) return;
      if (!exams.length) { el.innerHTML = '<p class="empty">آزمونی برای این دوره تعریف نشده است.</p>'; return; }
      el.innerHTML = exams.map((e) =>
        '<div class="question"><p>' + esc(e.title) + '</p>' +
        '<p class="muted">از ' + fmtDate(e.start_at) + ' تا ' + fmtDate(e.end_at) + ' — مدت: ' + e.duration_minutes + ' دقیقه</p>' +
        (user.role === 'student'
          ? (e.my_attempt
            ? '<p>' + statusBadge(e.my_attempt.status) + (e.my_attempt.score !== null && e.my_attempt.score !== undefined ? ' — نمره: ' + e.my_attempt.score : '') + '</p><a class="btn small" href="#/result/' + e.id + '">مشاهده نتیجه</a>'
            : '<a class="btn small" href="#/exam/' + e.id + '">شرکت در آزمون</a>')
          : '<a class="btn small" href="#/grade/' + e.id + '">مشاهده تلاش‌ها و تصحیح</a>') +
        '</div>'
      ).join('');
    } catch (err) {
      const el = document.getElementById('exams');
      if (el) el.innerHTML = '<p class="muted">' + esc(err.message) + '</p>';
    }
  }

  async function loadRequests(courseId) {
    try {
      const { requests } = await api('/courses/' + courseId + '/requests');
      const el = document.getElementById('requests');
      if (!el) return;
      if (!requests.length) { el.innerHTML = '<p class="empty">درخواستی وجود ندارد.</p>'; return; }
      el.innerHTML = '<table><tr><th>دانشجو</th><th>تاریخ درخواست</th><th>وضعیت</th><th>عملیات</th></tr>' +
        requests.map((r) =>
          '<tr><td>' + esc(r.student ? r.student.full_name : '') + ' (' + esc(r.student ? r.student.username : '') + ')</td>' +
          '<td>' + fmtDate(r.request_date) + '</td><td>' + statusBadge(r.status) + '</td><td>' +
          (r.status === 'pending'
            ? '<button class="btn small" onclick="App.decideRequest(' + courseId + ',' + r.id + ',\'approve\')">تأیید</button> ' +
              '<button class="btn small danger" onclick="App.decideRequest(' + courseId + ',' + r.id + ',\'reject\')">رد</button>'
            : '—') + '</td></tr>'
        ).join('') + '</table>';
    } catch (err) { toast(err.message, true); }
  }

  async function joinCourse(id) {
    try {
      const data = await api('/courses/' + id + '/join', { method: 'POST' });
      toast(data.message || 'درخواست ثبت شد.');
      renderCourseDetail(id);
    } catch (err) { toast(err.message, true); }
  }

  async function decideRequest(courseId, reqId, action) {
    try {
      const reason = action === 'reject' ? prompt('دلیل رد درخواست (اختیاری):') : undefined;
      await api('/courses/' + courseId + '/requests/' + reqId + '/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason || undefined }),
      });
      toast(action === 'approve' ? 'درخواست تأیید شد.' : 'درخواست رد شد.');
      loadRequests(courseId);
    } catch (err) { toast(err.message, true); }
  }

  async function deleteCourse(id) {
    if (!confirm('دوره حذف / غیرفعال شود؟ اگر دوره عضو داشته باشد، به‌جای حذف غیرفعال می‌شود.')) return;
    try {
      const data = await api('/courses/' + id, { method: 'DELETE' });
      toast(data.message || 'دوره حذف شد.');
      location.hash = '#/courses';
      render();
    } catch (err) { toast(err.message, true); }
  }

  async function addMaterial(e, courseId) {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/courses/' + courseId + '/materials', { method: 'POST', body: fd });
      toast('مطلب ثبت شد.');
      renderCourseDetail(courseId);
    } catch (err) { toast(err.message, true); }
    return false;
  }

  async function toggleMaterial(courseId, materialId, status) {
    try {
      await api('/courses/' + courseId + '/materials/' + materialId, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      toast('وضعیت مطلب تغییر کرد.');
      renderCourseDetail(courseId);
    } catch (err) { toast(err.message, true); }
  }

  async function deleteMaterial(courseId, materialId) {
    if (!confirm('مطلب حذف شود؟')) return;
    try {
      await api('/courses/' + courseId + '/materials/' + materialId, { method: 'DELETE' });
      toast('مطلب حذف شد.');
      renderCourseDetail(courseId);
    } catch (err) { toast(err.message, true); }
  }

  /* --------------------------- کتابخانه مجازی --------------------------- */

  async function renderLibrary() {
    if (!requireAuth()) return;
    view.innerHTML =
      '<div class="card"><h2>کتابخانه مجازی</h2>' +
      '<div class="row"><input id="lib-q" placeholder="جست‌وجوی عنوان یا توضیحات…" style="flex:1">' +
      '<input id="lib-cat" placeholder="دسته‌بندی" style="width:180px">' +
      '<button class="btn" onclick="App.searchLibrary()">جست‌وجو</button></div>' +
      '<div id="lib-list" class="mt">در حال بارگذاری…</div></div>' +
      '<div class="card"><h3>ارسال منبع جدید</h3>' +
      '<form onsubmit="return App.submitResource(event)">' +
      '<label>عنوان</label><input name="title" required>' +
      '<label>توضیحات</label><textarea name="description"></textarea>' +
      '<label>دسته‌بندی</label><input name="category" placeholder="مثلاً شبکه" value="عمومی">' +
      '<label>فایل منبع</label><input type="file" name="file">' +
      '<button class="btn" type="submit">ارسال منبع</button></form>' +
      '<p class="muted">منبع پس از ارسال در انتظار بررسی مدیر قرار می‌گیرد.</p></div>' +
      (user.role === 'admin' ? '<div class="card"><h3>نظارت بر منابع</h3><div id="moderation">در حال بارگذاری…</div></div>' : '');
    loadLibrary();
    if (user.role === 'admin') loadModeration();
    renderUserbox();
  }

  async function loadLibrary() {
    try {
      const q = (document.getElementById('lib-q') || {}).value || '';
      const category = (document.getElementById('lib-cat') || {}).value || '';
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category) params.set('category', category);
      const { resources } = await api('/library/resources?' + params.toString());
      const el = document.getElementById('lib-list');
      if (!el) return;
      if (!resources.length) { el.innerHTML = '<p class="empty">موردی یافت نشد.</p>'; return; }
      el.innerHTML = '<div class="grid">' + resources.map((r) =>
        '<div class="card"><h3>' + esc(r.title) + '</h3>' +
        '<p class="muted">' + esc(r.description || '') + '</p>' +
        '<p class="muted">دسته: ' + esc(r.category) + ' — ارسال‌کننده: ' + esc(r.sender_name || '') + ' — دانلودها: ' + r.download_count + '</p>' +
        '<p>' + statusBadge(r.status) + '</p>' +
        (r.files && r.files.length
          ? '<button class="btn small" onclick="App.downloadResource(' + r.id + ',\'' + esc(r.files[0].file_name).replace(/'/g, '') + '\')">دانلود فایل</button>'
          : '<span class="muted">بدون فایل</span>') +
        '</div>'
      ).join('') + '</div>';
    } catch (err) { toast(err.message, true); }
  }

  function searchLibrary() { loadLibrary(); }

  async function submitResource(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const data = await api('/library/resources', { method: 'POST', body: fd });
      toast(data.message || 'منبع ارسال شد.');
      renderLibrary();
    } catch (err) { toast(err.message, true); }
    return false;
  }

  async function downloadResource(id) {
    try {
      const res = await fetch(API + '/library/resources/' + id + '/download', {
        headers: { Authorization: 'Bearer ' + token },
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'دانلود انجام نشد.');
      }
      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const m = /filename[^;=\n]*=(?:UTF-8'')?["']?([^"';\n]+)/i.exec(cd);
      const name = m ? decodeURIComponent(m[1]) : 'resource-file';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      URL.revokeObjectURL(url);
      toast('دانلود آغاز شد.');
    } catch (err) { toast(err.message, true); }
  }

  async function loadModeration() {
    try {
      const { resources } = await api('/library/moderation');
      const el = document.getElementById('moderation');
      if (!el) return;
      if (!resources.length) { el.innerHTML = '<p class="empty">منبعی برای بررسی وجود ندارد.</p>'; return; }
      el.innerHTML = '<table><tr><th>عنوان</th><th>ارسال‌کننده</th><th>وضعیت</th><th>عملیات</th></tr>' +
        resources.map((r) =>
          '<tr><td>' + esc(r.title) + '</td><td>' + esc(r.sender_name || '') + '</td><td>' + statusBadge(r.status) + '</td><td>' +
          (r.status !== 'active' ? '<button class="btn small" onclick="App.moderate(' + r.id + ',\'approve\')">تأیید</button> ' : '') +
          (r.status !== 'inactive' ? '<button class="btn small danger" onclick="App.moderate(' + r.id + ',\'reject\')">رد</button> ' : '') +
          (r.status === 'active' ? '<button class="btn small secondary" onclick="App.moderate(' + r.id + ',\'deactivate\')">غیرفعال</button>' : '') +
          (r.status === 'inactive' ? '<button class="btn small" onclick="App.moderate(' + r.id + ',\'reactivate\')">فعال‌سازی مجدد</button>' : '') +
          '</td></tr>'
        ).join('') + '</table>';
    } catch (err) { toast(err.message, true); }
  }

  async function moderate(id, action) {
    try {
      const reason = (action === 'reject' || action === 'deactivate') ? prompt('دلیل (اختیاری):') : undefined;
      await api('/library/resources/' + id + '/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason || undefined }),
      });
      toast('تصمیم ثبت شد.');
      loadModeration();
      loadLibrary();
    } catch (err) { toast(err.message, true); }
  }

  /* ------------------------------ آزمون‌ها ------------------------------ */

  async function renderExams() {
    if (!requireAuth()) return;
    view.innerHTML = '<div class="card"><h2>آزمون‌ها</h2><div id="exams-all">در حال بارگذاری…</div></div>';
    try {
      const { courses } = await api('/courses');
      let html = '';
      for (const c of courses) {
        const { exams } = await api('/exams/course/' + c.id);
        if (!exams.length) continue;
        html += '<h3>' + esc(c.title) + '</h3>' + exams.map((e) =>
          '<div class="question"><p>' + esc(e.title) + '</p>' +
          '<p class="muted">از ' + fmtDate(e.start_at) + ' تا ' + fmtDate(e.end_at) + ' — مدت: ' + e.duration_minutes + ' دقیقه</p>' +
          (user.role === 'student'
            ? (e.my_attempt
              ? '<p>' + statusBadge(e.my_attempt.status) + '</p><a class="btn small" href="#/result/' + e.id + '">مشاهده نتیجه</a>'
              : '<a class="btn small" href="#/exam/' + e.id + '">شرکت در آزمون</a>')
            : '<a class="btn small" href="#/grade/' + e.id + '">مشاهده تلاش‌ها و تصحیح</a>') +
          '</div>'
        ).join('');
      }
      document.getElementById('exams-all').innerHTML = html || '<p class="empty">آزمونی تعریف نشده است.</p>';
    } catch (err) { toast(err.message, true); }
    renderUserbox();
  }

  function addQuestionRow() {
    const wrap = document.getElementById('question-rows');
    const n = wrap.children.length + 1;
    const div = document.createElement('div');
    div.className = 'question';
    div.innerHTML =
      '<p>سؤال ' + n + '</p>' +
      '<label>نوع سؤال</label><select name="q_type"><option value="mcq">چندگزینه‌ای</option><option value="descriptive">تشریحی</option></select>' +
      '<label>متن سؤال</label><textarea name="q_text" required></textarea>' +
      '<label>گزینه‌ها (هر گزینه در یک خط — فقط چندگزینه‌ای)</label><textarea name="q_options" placeholder="گزینه اول&#10;گزینه دوم&#10;گزینه سوم"></textarea>' +
      '<label>شماره گزینه درست (از ۱ شروع می‌شود)</label><input name="q_correct" type="number" min="1" value="1">' +
      '<label>نمره سؤال</label><input name="q_score" type="number" min="0.5" step="0.5" value="5">';
    wrap.appendChild(div);
  }

  async function createExam(e, courseId) {
    e.preventDefault();
    const form = e.target;
    const questions = [];
    form.querySelectorAll('#question-rows .question').forEach((row) => {
      const type = row.querySelector('[name=q_text]') && row.querySelector('select[name=q_type]').value;
      const text = row.querySelector('[name=q_text]').value;
      const optionsRaw = row.querySelector('[name=q_options]').value;
      const options = optionsRaw.split('\n').map((s) => s.trim()).filter(Boolean);
      const correct = Number(row.querySelector('[name=q_correct]').value) - 1;
      const score = Number(row.querySelector('[name=q_score]').value) || 1;
      questions.push({ type, text, options: type === 'mcq' ? options : undefined, correct_option: type === 'mcq' ? correct : undefined, score });
    });
    const f = new FormData(form);
    try {
      await api('/exams', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_id: courseId, title: f.get('title'), description: f.get('description'),
          start_at: new Date(f.get('start_at')).toISOString(),
          end_at: new Date(f.get('end_at')).toISOString(),
          duration_minutes: Number(f.get('duration_minutes')), questions,
        }),
      });
      toast('آزمون ایجاد شد.');
      renderCourseDetail(courseId);
    } catch (err) { toast(err.message, true); }
    return false;
  }

  function stopExamTimer() {
    if (examTimer) { clearInterval(examTimer); examTimer = null; }
    examState = null;
  }

  async function renderExamTake(examId) {
    if (!requireAuth()) return;
    if (user.role !== 'student') {
      view.innerHTML = '<div class="card"><p>شرکت در آزمون فقط برای دانشجو ممکن است.</p><a class="btn" href="#/grade/' + examId + '">مشاهده تلاش‌ها و تصحیح</a></div>';
      return;
    }
    view.innerHTML = '<div class="card"><h2>شرکت در آزمون</h2><div id="exam-box">در حال بررسی شرایط شرکت…</div></div>';
    try {
      const data = await api('/exams/' + examId + '/start', { method: 'POST' });
      examState = { examId, attempt: data.attempt, questions: data.questions, deadline: new Date(data.attempt.deadline_at) };
      let html = '<div class="timer" id="exam-timer"></div>';
      html += '<form id="exam-form" onsubmit="return App.submitExam(event,' + examId + ')">';
      data.questions.forEach((q, i) => {
        html += '<div class="question"><p>' + (i + 1) + '. ' + esc(q.text) + ' <span class="muted">(' + q.score + ' نمره)</span></p>';
        if (q.type === 'mcq') {
          (q.options || []).forEach((opt, oi) => {
            html += '<label class="option"><input type="radio" name="q_' + q.id + '" value="' + oi + '" onchange="App.saveAnswer(' + examId + ',' + q.id + ',{selected_option:' + oi + '})"> ' + esc(opt) + '</label>';
          });
        } else {
          html += '<textarea name="q_' + q.id + '" onchange="App.saveAnswer(' + examId + ',' + q.id + ',{answer_text:this.value})" placeholder="پاسخ تشریحی خود را بنویسید…"></textarea>';
        }
        html += '</div>';
      });
      html += '<button class="btn" type="submit">تحویل آزمون</button></form>';
      document.getElementById('exam-box').innerHTML = html;
      tickTimer();
      examTimer = setInterval(tickTimer, 1000);
    } catch (err) {
      document.getElementById('exam-box').innerHTML = '<p class="muted">' + esc(err.message) + '</p>' +
        '<a class="btn" href="#/result/' + examId + '">مشاهده نتیجه / تلاش قبلی</a>';
      toast(err.message, true);
    }
    renderUserbox();
  }

  function tickTimer() {
    if (!examState) return;
    const el = document.getElementById('exam-timer');
    if (!el) { stopExamTimer(); return; }
    const left = Math.max(0, Math.floor((examState.deadline - new Date()) / 1000));
    const mm = String(Math.floor(left / 60)).padStart(2, '0');
    const ss = String(left % 60).padStart(2, '0');
    el.textContent = 'زمان باقی‌مانده: ' + mm + ':' + ss;
    if (left <= 0) {
      stopExamTimer();
      toast('وقت آزمون تمام شد؛ آزمون به‌صورت خودکار تحویل داده می‌شود.', true);
      submitExam(null, examState ? examState.examId : null);
    }
  }

  async function saveAnswer(examId, questionId, data) {
    try {
      await api('/exams/' + examId + '/answer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: questionId, ...data }),
      });
    } catch (err) { toast(err.message, true); }
  }

  async function submitExam(e, examId) {
    if (e) e.preventDefault();
    if (!examId) return false;
    try {
      const data = await api('/exams/' + examId + '/submit', { method: 'POST' });
      stopExamTimer();
      toast(data.message || 'آزمون تحویل داده شد.');
      location.hash = '#/result/' + examId;
      render();
    } catch (err) { toast(err.message, true); }
    return false;
  }

  async function renderResult(examId) {
    if (!requireAuth()) return;
    view.innerHTML = '<div class="card"><h2>نتیجه آزمون</h2><div id="result-box">در حال بارگذاری…</div></div>';
    try {
      const { attempt, total_score, answers } = await api('/exams/' + examId + '/result');
      let html = '<p>وضعیت: ' + statusBadge(attempt.status) + '</p>';
      if (attempt.status === 'graded') {
        html += '<p><strong>نمره نهایی: ' + attempt.score + ' از ' + total_score + '</strong></p>';
      } else if (attempt.status === 'waiting_grading') {
        html += '<p class="muted">سؤال‌های تشریحی شما در انتظار تصحیح استاد هستند. نمره چندگزینه‌ای تاکنون: ' + attempt.mcq_score + ' از ' + total_score + '</p>';
      } else {
        html += '<p class="muted">آزمون تحویل داده شده است.</p>';
      }
      html += answers.map((a) =>
        '<div class="question"><p>' + esc(a.question_text || '') + ' <span class="muted">(' + a.question_score + ' نمره)</span></p>' +
        '<p>پاسخ شما: ' + esc(a.answer_text || (a.selected_option !== null && a.selected_option !== undefined ? 'گزینه ' + (a.selected_option + 1) : '—')) + '</p>' +
        (a.score !== null && a.score !== undefined ? '<p>نمره این سؤال: ' + a.score + '</p>' : '') + '</div>'
      ).join('');
      document.getElementById('result-box').innerHTML = html;
    } catch (err) {
      document.getElementById('result-box').innerHTML = '<p class="muted">' + esc(err.message) + '</p>';
    }
    renderUserbox();
  }

  async function renderGrade(examId) {
    if (!requireAuth()) return;
    view.innerHTML = '<div class="card"><h2>تصحیح آزمون</h2><div id="grade-box">در حال بارگذاری…</div></div>';
    try {
      const { attempts } = await api('/exams/' + examId + '/attempts');
      if (!attempts.length) {
        document.getElementById('grade-box').innerHTML = '<p class="empty">هنوز دانشجویی در این آزمون شرکت نکرده است.</p>';
        return;
      }
      document.getElementById('grade-box').innerHTML = attempts.map((a) => {
        const desc = a.answers.filter((ans) => ans.answer_text !== null && ans.answer_text !== undefined);
        return '<div class="question"><p>' + esc(a.student ? a.student.full_name : '') + ' (' + esc(a.student ? a.student.username : '') + ') — ' + statusBadge(a.status) +
          ' — نمره چندگزینه‌ای: ' + a.mcq_score +
          (a.score !== null && a.score !== undefined ? ' — نمره نهایی: ' + a.score : '') + '</p>' +
          (desc.length && a.status === 'waiting_grading'
            ? '<form onsubmit="return App.gradeAttempt(event,' + a.id + ',' + examId + ')">' +
              desc.map((ans) => '<label>پاسخ تشریحی: ' + esc(ans.answer_text) + '</label><input name="score_' + ans.question_id + '" type="number" min="0" step="0.5" placeholder="نمره">').join('') +
              '<button class="btn small" type="submit">ثبت نمره نهایی</button></form>'
            : '<p class="muted">پاسخ تشریحی ثبت نشده یا این تلاش قبلاً تصحیح شده است.</p>') +
          '</div>';
      }).join('');
    } catch (err) {
      document.getElementById('grade-box').innerHTML = '<p class="muted">' + esc(err.message) + '</p>';
    }
    renderUserbox();
  }

  async function gradeAttempt(e, attemptId, examId) {
    e.preventDefault();
    const f = new FormData(e.target);
    const scores = {};
    for (const [k, v] of f.entries()) {
      if (k.startsWith('score_')) scores[k.slice(6)] = Number(v);
    }
    try {
      const data = await api('/exams/attempts/' + attemptId + '/grade', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scores }),
      });
      toast(data.message || 'نمره ثبت شد.');
      renderGrade(examId);
    } catch (err) { toast(err.message, true); }
    return false;
  }

  /* --------------------------- مدیریت سامانه --------------------------- */

  async function renderAdmin() {
    if (!requireAuth()) return;
    if (user.role !== 'admin') {
      view.innerHTML = '<div class="card"><p>این بخش فقط برای مدیر سامانه است.</p></div>';
      return;
    }
    view.innerHTML =
      '<div class="card"><h2>مدیریت سامانه</h2>' +
      '<div class="tabs"><button onclick="App.adminTab(\'users\')" id="tab-users" class="active">کاربران</button>' +
      '<button onclick="App.adminTab(\'courses\')" id="tab-courses">دوره‌ها</button>' +
      '<button onclick="App.adminTab(\'logs\')" id="tab-logs">گزارش فعالیت‌ها</button></div>' +
      '<div id="admin-body">در حال بارگذاری…</div></div>';
    adminTab('users');
    renderUserbox();
  }

  async function adminTab(tab) {
    document.querySelectorAll('#view .tabs button').forEach((b) => b.classList.remove('active'));
    const btn = document.getElementById('tab-' + tab);
    if (btn) btn.classList.add('active');
    const body = document.getElementById('admin-body');
    if (!body) return;
    try {
      if (tab === 'users') {
        const { users } = await api('/admin/users');
        body.innerHTML = '<table><tr><th>نام کاربری</th><th>نام کامل</th><th>نقش</th><th>وضعیت</th><th>عملیات</th></tr>' +
          users.map((u) =>
            '<tr><td>' + esc(u.username) + '</td><td>' + esc(u.full_name) + '</td><td>' + roleFa(u.role) + '</td><td>' + statusBadge(u.status) + '</td><td>' +
            (u.id !== user.id
              ? '<button class="btn small ' + (u.status === 'active' ? 'danger' : '') + '" onclick="App.setUserStatus(' + u.id + ',\'' + (u.status === 'active' ? 'inactive' : 'active') + '\')">' + (u.status === 'active' ? 'غیرفعال کردن' : 'فعال کردن') + '</button>'
              : '—') + '</td></tr>'
          ).join('') + '</table>' +
          '<p class="muted">فعال کردن حساب = تأیید ثبت‌نام، غیرفعال کردن = رد آن (UC-06/UC-07، وقتی سیاست تأیید مدیر فعال باشد).</p>';
      } else if (tab === 'courses') {
        const { courses } = await api('/admin/courses');
        body.innerHTML = '<table><tr><th>عنوان</th><th>استاد</th><th>اعضا</th><th>وضعیت</th><th>عملیات</th></tr>' +
          courses.map((c) =>
            '<tr><td>' + esc(c.title) + '</td><td>' + esc(c.owner_name || '') + '</td><td>' + c.member_count + '</td><td>' + statusBadge(c.status) + '</td><td>' +
            '<button class="btn small ' + (c.status === 'active' ? 'danger' : '') + '" onclick="App.setCourseStatus(' + c.id + ',\'' + (c.status === 'active' ? 'inactive' : 'active') + '\')">' + (c.status === 'active' ? 'غیرفعال' : 'فعال') + '</button></td></tr>'
          ).join('') + '</table>';
      } else {
        body.innerHTML =
          '<form onsubmit="return App.loadLogs(event)" class="row"><input name="type" placeholder="نوع فعالیت (مثلاً login)">' +
          '<input name="from" type="date"><input name="to" type="date">' +
          '<button class="btn small" type="submit">فیلتر</button></form><div id="logs-list" class="mt"></div>';
        loadLogs();
      }
    } catch (err) { toast(err.message, true); }
  }

  async function setUserStatus(id, status) {
    try {
      await api('/admin/users/' + id + '/status', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      toast('وضعیت کاربر تغییر کرد.');
      adminTab('users');
    } catch (err) { toast(err.message, true); }
  }

  async function setCourseStatus(id, status) {
    try {
      await api('/admin/courses/' + id + '/status', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      toast('وضعیت دوره تغییر کرد.');
      adminTab('courses');
    } catch (err) { toast(err.message, true); }
  }

  async function loadLogs(e) {
    if (e) e.preventDefault();
    const form = e ? e.target : null;
    const params = new URLSearchParams();
    if (form) {
      const f = new FormData(form);
      if (f.get('type')) params.set('type', f.get('type'));
      if (f.get('from')) params.set('from', f.get('from'));
      if (f.get('to')) params.set('to', f.get('to') + 'T23:59:59');
    }
    try {
      const { logs } = await api('/admin/logs?' + params.toString());
      const el = document.getElementById('logs-list');
      if (!el) return;
      if (!logs.length) { el.innerHTML = '<p class="empty">گزارشی در این بازه یافت نشد.</p>'; return; }
      el.innerHTML = '<table><tr><th>زمان</th><th>کاربر</th><th>نوع</th><th>توضیحات</th></tr>' +
        logs.map((l) =>
          '<tr><td>' + fmtDate(l.created_at) + '</td><td>' + esc(l.username || '—') + '</td><td>' + esc(l.type) + '</td><td>' + esc(l.details || '') + '</td></tr>'
        ).join('') + '</table>';
    } catch (err) { toast(err.message, true); }
    return false;
  }

  /* ------------------------------ پروفایل ------------------------------ */

  function renderProfile() {
    if (!requireAuth()) return;
    view.innerHTML = '<div class="card"><h2>مدیریت پروفایل</h2>' +
      '<form onsubmit="return App.saveProfile(event)">' +
      '<label>نام کامل</label><input name="full_name" value="' + esc(user.full_name) + '" required>' +
      '<label>ایمیل</label><input name="email" type="email" value="' + esc(user.email) + '" required dir="ltr">' +
      (user.role === 'student' ? '<label>شماره دانشجویی</label><input name="student_number" value="' + esc(user.student_number || '') + '">' : '') +
      (user.role === 'professor' ? '<label>کد استادی</label><input name="teacher_code" value="' + esc(user.teacher_code || '') + '">' : '') +
      '<p class="muted">نام کاربری و نقش قابل تغییر نیستند.</p>' +
      '<button class="btn" type="submit">ذخیره تغییرات</button></form></div>';
    renderUserbox();
  }

  async function saveProfile(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const data = await api('/auth/profile', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: f.get('full_name'), email: f.get('email'),
          student_number: f.get('student_number') || undefined,
          teacher_code: f.get('teacher_code') || undefined,
        }),
      });
      setUser(data.user);
      toast('پروفایل به‌روز شد.');
    } catch (err) { toast(err.message, true); }
    return false;
  }

  /* ------------------------------- شروع ------------------------------- */

  async function init() {
    try {
      const health = await fetch(API + '/health').then((r) => r.json());
      if (health.mode === 'demo') {
        document.getElementById('demo-banner').hidden = false;
      }
    } catch (e) {
      document.getElementById('demo-banner').hidden = false;
    }
    if (token) {
      try {
        const data = await api('/auth/me');
        setUser(data.user);
      } catch (e) {
        token = null;
        localStorage.removeItem('lms_token');
      }
    }
    window.addEventListener('hashchange', render);
    render();
  }

  window.App = {
    login, register, logout, showForgot, forgot, resetPassword,
    createCourse, joinCourse, decideRequest, deleteCourse,
    addMaterial, toggleMaterial, deleteMaterial,
    searchLibrary, submitResource, downloadResource, moderate,
    addQuestionRow, createExam, saveAnswer, submitExam, gradeAttempt,
    adminTab, setUserStatus, setCourseStatus, loadLogs, saveProfile,
  };

  init();
  return window.App;
})();
