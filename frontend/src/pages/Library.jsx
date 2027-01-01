import { useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import {
  listResources, getResource, downloadResource, createResource, deleteResource, extractError,
} from '../api.js';

const CATEGORY_LABEL = {
  book: 'کتاب',
  article: 'مقاله',
  notes: 'جزوه',
  video: 'ویدیو',
  other: 'سایر',
};

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
    </svg>
  );
}

const ROLE_LABEL = {
  professor: 'استاد',
  student: 'دانشجو',
  guest: 'دانشجوی مهمان',
  admin: 'مدیر سامانه',
};

// Resource status codes come back from the API in English ('pending' /
// 'approved' / 'rejected'); show the Persian label instead.
const STATUS_LABEL = {
  pending: 'در انتظار بررسی',
  approved: 'تأییدشده',
  rejected: 'ردشده',
};

export default function Library() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canUpload = !isAdmin;
  const canDelete = (r) => isAdmin || r.uploaded_by?.id === user.id;
  const uploaderName = (r) => r.uploaded_by?.full_name || r.uploaded_by?.username || '—';
  const uploaderRoleLabel = (r) => ROLE_LABEL[r.uploaded_by?.role] || r.uploaded_by?.role || '';
  const [resources, setResources] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [author, setAuthor] = useState('');
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [resAuthor, setResAuthor] = useState('');
  const [resCategory, setResCategory] = useState('other');
  const [resDesc, setResDesc] = useState('');
  const [resFile, setResFile] = useState(null);

  function load(params) {
    setLoading(true);
    listResources(params)
      .then((data) => setResources(data.results || []))
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
  }

  useEffect(() => load(), []);

  function onSearch(e) {
    e.preventDefault();
    const params = {};
    if (search.trim()) params.search = search.trim();
    if (category.trim()) params.category = category.trim();
    if (author.trim()) params.author = author.trim();
    load(params);
  }

  async function onSelect(id) {
    try {
      const data = await getResource(id);
      setSelected(data);
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onDownload(id, filename) {
    try {
      const res = await downloadResource(id);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'resource';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onDelete(r) {
    setError('');
    setMessage('');
    if (!window.confirm(`منبع «${r.title}» برای همیشه حذف شود؟`)) return;
    try {
      await deleteResource(r.id);
      setSelected(null);
      setMessage('منبع حذف شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onUpload(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!title.trim()) {
      setError('عنوان منبع الزامی است.');
      return;
    }
    const fd = new FormData();
    fd.append('title', title.trim());
    if (resAuthor) fd.append('author', resAuthor);
    if (resCategory) fd.append('category', resCategory);
    if (resDesc) fd.append('description', resDesc);
    if (resFile) fd.append('file', resFile);
    try {
      const created = await createResource(fd);
      setTitle('');
      setResAuthor('');
      setResCategory('other');
      setResDesc('');
      setResFile(null);
      setMessage(created?.status === 'pending'
        ? 'منبع ثبت شد و در انتظار تایید مدیر است.'
        : 'منبع در کتابخانه منتشر شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  return (
    <div>
      <div className="page-head"><h1 className="page-title">کتابخانه مجازی</h1></div>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      <form className="form-card search-form" onSubmit={onSearch}>
        <div className="search-wrap">
          <span className="search-icon"><SearchIcon /></span>
          <input
            className="search-input"
            placeholder="جست‌وجو در عنوان یا نویسنده…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ maxWidth: '11rem' }}>
          <option value="">همه دسته‌ها</option>
          {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          placeholder="نویسنده"
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          style={{ maxWidth: '11rem' }}
        />
        <button className="btn primary" type="submit">جست‌وجو</button>
      </form>

      {canUpload && (
        <section className="form-card">
          <h3>افزودن منبع به کتابخانه</h3>
          <p className="muted">منبع استاد بلافاصله در کتابخانه منتشر می‌شود؛ منبع دانشجو و دانشجوی مهمان پس از تایید مدیر منتشر می‌شود.</p>
          <form onSubmit={onUpload}>
            <div className="form-grid">
              <label>
                <span>عنوان</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label>
                <span>نویسنده</span>
                <input value={resAuthor} onChange={(e) => setResAuthor(e.target.value)} />
              </label>
              <label>
                <span>دسته‌بندی</span>
                <select value={resCategory} onChange={(e) => setResCategory(e.target.value)}>
                  {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>فایل</span>
                <input type="file" onChange={(e) => setResFile(e.target.files?.[0] || null)} />
              </label>
            </div>
            <label>
              <span>توضیحات</span>
              <textarea value={resDesc} onChange={(e) => setResDesc(e.target.value)} rows={2} />
            </label>
            <button className="btn primary" type="submit">ثبت منبع</button>
          </form>
        </section>
      )}

      {loading ? (
        <div className="loading">در حال بارگذاری…</div>
      ) : resources.length === 0 ? (
        <div className="empty-state">منبعی یافت نشد.</div>
      ) : (
        <div className="grid">
          {resources.map((r) => (
            <article className="card" key={r.id}>
              <h3>
                {r.title}{' '}
                {r.category && <span className="badge">{CATEGORY_LABEL[r.category] || r.category}</span>}
                {uploaderRoleLabel(r) && <span className="badge">{uploaderRoleLabel(r)}</span>}
                {r.status && <span className={`badge ${r.status === 'approved' ? 'ok' : r.status === 'pending' ? 'warn' : 'danger'}`}>{STATUS_LABEL[r.status] || r.status}</span>}
              </h3>
              <p className="muted clamp-2">{r.description || 'بدون توضیح'}</p>
              <p className="meta-line">{r.author || 'نویسنده نامشخص'}</p>
              <p className="meta-line">ثبت‌کننده: {uploaderName(r)}</p>
              <div className="card-actions">
                <button className="btn small" onClick={() => onSelect(r.id)}>مشاهده جزئیات</button>
                {r.files && r.files.length > 0 && (
                  <button className="btn primary small" onClick={() => onDownload(r.id, r.title)}>دانلود</button>
                )}
                {canDelete(r) && (
                  <button className="btn small danger" onClick={() => onDelete(r)}>حذف</button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && (
        <section className="card">
          <h3>
            {selected.title}{' '}
            {uploaderRoleLabel(selected) && <span className="badge">{uploaderRoleLabel(selected)}</span>}
          </h3>
          <p>نویسنده: {selected.author || '—'}</p>
          <p>ثبت‌کننده: {uploaderName(selected)}</p>
          <p>دسته‌بندی: {CATEGORY_LABEL[selected.category] || selected.category || '—'}</p>
          <p className="muted">{selected.description || ''}</p>
          <div className="card-actions">
            {selected.files && selected.files.length > 0 && (
              <button className="btn primary" onClick={() => onDownload(selected.id, selected.title)}>
                دانلود منبع
              </button>
            )}
            {canDelete(selected) && (
              <button className="btn danger" onClick={() => onDelete(selected)}>حذف</button>
            )}
            <button className="btn" onClick={() => setSelected(null)}>بستن</button>
          </div>
        </section>
      )}
    </div>
  );
}
