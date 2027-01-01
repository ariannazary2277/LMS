import axios from 'axios';

// baseURL خالی است تا در توسعه از proxy وایت (vite.config.js) استفاده شود؛
// در استقرار می‌توان VITE_API_URL را روی آدرس بک‌اند تنظیم کرد.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  headers: { 'Content-Type': 'application/json' },
});

let isRefreshing = false;
let refreshQueue = [];

function onRefreshed(token) {
  refreshQueue.forEach((cb) => cb(token));
  refreshQueue = [];
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      const refresh = localStorage.getItem('refresh');
      if (!refresh) return Promise.reject(error);
      if (isRefreshing) {
        return new Promise((resolve) => {
          refreshQueue.push((token) => {
            original.headers.Authorization = `Bearer ${token}`;
            resolve(api(original));
          });
        });
      }
      isRefreshing = true;
      try {
        // Use the same instance (not raw axios) so VITE_API_URL is
        // respected in production; _retry stops the interceptor looping.
        const { data } = await api.post(
          '/api/auth/token/refresh/',
          { refresh },
          { _retry: true },
        );
        localStorage.setItem('access', data.access);
        onRefreshed(data.access);
        original.headers.Authorization = `Bearer ${data.access}`;
        return api(original);
      } catch (e) {
        localStorage.removeItem('access');
        localStorage.removeItem('refresh');
        window.location.href = '/login';
        return Promise.reject(e);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  },
);

export function extractError(err) {
  const data = err?.response?.data;
  if (!data) return err?.message || 'خطای شبکه';
  if (typeof data.detail === 'string') return data.detail;
  if (typeof data === 'string') return data;
  const first = Object.values(data)[0];
  if (Array.isArray(first)) return first[0];
  if (typeof first === 'string') return first;
  return 'خطایی رخ داد';
}

function unwrap(res) {
  return res.data;
}

// A failed file download comes back as a Blob, not JSON: read the error
// message out of it so the user sees the real reason (e.g. "file missing").
async function withBlobError(promise) {
  try {
    return await promise;
  } catch (err) {
    const data = err?.response?.data;
    if (data instanceof Blob) {
      let detail = null;
      try {
        detail = JSON.parse(await data.text())?.detail;
      } catch {
        detail = null;
      }
      if (typeof detail === 'string' && detail) {
        const e = new Error(detail);
        e.response = err.response;
        throw e;
      }
    }
    throw err;
  }
}

// ---- Auth ----
export const login = (username, password) =>
  api.post('/api/auth/login/', { username, password }).then(unwrap);
export const register = (payload) =>
  api.post('/api/auth/register/', payload).then(unwrap);
export const me = () => api.get('/api/auth/me/').then(unwrap);
export const updateProfile = (payload) =>
  api.put('/api/auth/profile/', payload).then(unwrap);
export const requestPasswordReset = (username) =>
  api.post('/api/auth/password-reset/request/', { username }).then(unwrap);
export const confirmPasswordReset = (username, code, newPassword) =>
  api
    .post('/api/auth/password-reset/confirm/', {
      username,
      code,
      new_password: newPassword,
    })
    .then(unwrap);
export const logout = (refresh) =>
  api.post('/api/auth/logout/', { refresh }).then(unwrap);

// ---- Courses ----
export const listCourses = (params) =>
  api.get('/api/courses/', { params }).then(unwrap);
export const listDiscoverableCourses = () =>
  api.get('/api/courses/discoverable/').then(unwrap);
export const createCourse = (payload) =>
  api.post('/api/courses/', payload).then(unwrap);
export const getCourse = (id) => api.get(`/api/courses/${id}/`).then(unwrap);
export const updateCourse = (id, payload) =>
  api.patch(`/api/courses/${id}/`, payload).then(unwrap);
export const deleteCourse = (id) =>
  api.delete(`/api/courses/${id}/`).then(unwrap);
export const requestAccess = (id) =>
  api.post(`/api/courses/${id}/request-access/`).then(unwrap);
export const listRequests = (id) =>
  api.get(`/api/courses/${id}/requests/`).then(unwrap);
export const approveRequest = (id, reqId) =>
  api.post(`/api/courses/${id}/requests/${reqId}/approve/`).then(unwrap);
export const rejectRequest = (id, reqId) =>
  api.post(`/api/courses/${id}/requests/${reqId}/reject/`).then(unwrap);
export const grantAccess = (id, userId) =>
  api.post(`/api/courses/${id}/grant/`, { user_id: userId }).then(unwrap);

// ---- Materials ----
export const listMaterials = (courseId) =>
  api.get(`/api/courses/${courseId}/materials/`).then(unwrap);
export const createMaterial = (courseId, formData) =>
  api
    .post(`/api/courses/${courseId}/materials/`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    .then(unwrap);
export const downloadMaterial = (courseId, mid) =>
  withBlobError(
    api.get(`/api/courses/${courseId}/materials/${mid}/download/`, {
      responseType: 'blob',
    }),
  );
export const deleteMaterial = (courseId, mid) =>
  api.delete(`/api/courses/${courseId}/materials/${mid}/`).then(unwrap);

// ---- Library ----
export const listResources = (params) =>
  api.get('/api/library/resources/', { params }).then(unwrap);
export const getResource = (id) =>
  api.get(`/api/library/resources/${id}/`).then(unwrap);
export const downloadResource = (id) =>
  withBlobError(api.get(`/api/library/resources/${id}/download/`, { responseType: 'blob' }));
export const createResource = (formData) =>
  api
    .post('/api/library/resources/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    .then(unwrap);
export const deleteResource = (id) =>
  api.delete(`/api/library/resources/${id}/`).then(unwrap);

// ---- Exams ----
export const listExams = (courseId) =>
  api.get(`/api/courses/${courseId}/exams/`).then(unwrap);
export const createExam = (courseId, payload) =>
  api.post(`/api/courses/${courseId}/exams/`, payload).then(unwrap);
export const updateExam = (id, payload) =>
  api.patch(`/api/exams/${id}/`, payload).then(unwrap);
export const getExam = (id) => api.get(`/api/exams/${id}/`).then(unwrap);
export const startExam = (id) => api.post(`/api/exams/${id}/start/`).then(unwrap);
export const answerQuestion = (id, payload) =>
  api.post(`/api/exams/${id}/answer/`, payload).then(unwrap);
export const submitExam = (id) => api.post(`/api/exams/${id}/submit/`).then(unwrap);
export const examResult = (id) => api.get(`/api/exams/${id}/result/`).then(unwrap);
export const listAttempts = (id) =>
  api.get(`/api/exams/${id}/attempts/`).then(unwrap);
export const gradeAttempt = (attemptId, payload) =>
  api.post(`/api/exams/attempts/${attemptId}/grade/`, payload).then(unwrap);

// ---- Notifications ----
export const listNotifications = () =>
  api.get('/api/notifications/').then(unwrap);
export const markNotificationRead = (id) =>
  api.post(`/api/notifications/${id}/read/`).then(unwrap);

// ---- Web Push (exam events only) ----
export const getVapidPublicKey = () =>
  api.get('/api/push/vapid-key/').then(unwrap);
export const subscribePush = (subscription) =>
  api.post('/api/push/subscribe/', subscription).then(unwrap);
export const unsubscribePush = (endpoint) =>
  api.post('/api/push/unsubscribe/', { endpoint }).then(unwrap);

// ---- System admin panel (UC-24/25/26, UC-06/07, UC-22/23) ----
export const listAdminUsers = (params) =>
  api.get('/api/admin/users/', { params }).then(unwrap);
export const setUserActive = (id, isActive) =>
  api.post(`/api/admin/users/${id}/set-active/`, { is_active: isActive }).then(unwrap);
export const listRegistrations = () =>
  api.get('/api/admin/registrations/').then(unwrap);
export const decideRegistration = (id, decision) =>
  api.post(`/api/admin/registrations/${id}/${decision}/`).then(unwrap);
export const listAdminCourses = (params) =>
  api.get('/api/admin/courses/', { params }).then(unwrap);
export const setCourseActive = (id, isActive) =>
  api.post(`/api/admin/courses/${id}/set-active/`, { is_active: isActive }).then(unwrap);
export const listAdminLogs = (params) =>
  api.get('/api/admin/logs/', { params }).then(unwrap);
export const listModeration = (params) =>
  api.get('/api/library/resources/moderation/', { params }).then(unwrap);
export const moderateResource = (id, decision, reason) =>
  api.post(`/api/library/resources/${id}/${decision}/`, { reason: reason || '' }).then(unwrap);

export default api;
