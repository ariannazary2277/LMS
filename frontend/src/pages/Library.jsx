import { useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import {
  listResources, getResource, downloadResource, createResource, extractError,
} from '../api.js';

const CATEGORY_LABEL = {
  book: 'کتاب',
  article: 'مقاله',
  notes: 'جزوه',
  video: 'ویدیو',
  other: 'سایر',
};

export default function Library() {
  const { user } = useAuth();
  const isProfessor = user?.role === 'professor';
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
      await createResource(fd);
      setTitle('');
      setResAuthor('');
      setResCategory('other');
      setResDesc('');
      setResFile(null);
      setMessage('منبع در کتابخانه ثبت شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  return (
    <div>
      <h2>کتابخانه مجازی</h2>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      <form className="card search-form" onSubmit={onSearch}>
        <input
          placeholder="جست‌وجو در عنوان یا نویسنده…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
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
        />
        <button className="btn primary" type="submit">جست‌وجو</button>
      </form>

      {isProfessor && (
        <section className="card">
          <h3>افزودن منبع به کتابخانه</h3>
          <p className="muted">منابع کتابخانه فقط توسط استاد ثبت می‌شوند؛ دانشجو امکان بارگذاری در کتابخانه ندارد.</p>
          <form onSubmit={onUpload}>
            <label>
              عنوان
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
              نویسنده
              <input value={resAuthor} onChange={(e) => setResAuthor(e.target.value)} />
            </label>
            <label>
              دسته‌بندی
              <select value={resCategory} onChange={(e) => setResCategory(e.target.value)}>
                {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              توضیحات
              <textarea value={resDesc} onChange={(e) => setResDesc(e.target.value)} rows={2} />
            </label>
            <label>
              فایل
              <input type="file" onChange={(e) => setResFile(e.target.files?.[0] || null)} />
            </label>
            <button className="btn primary" type="submit">ثبت منبع</button>
          </form>
        </section>
      )}

      {loading ? (
        <div className="loading">در حال بارگذاری…</div>
      ) : resources.length === 0 ? (
        <p className="muted">منبعی یافت نشد.</p>
      ) : (
        <div className="grid">
          {resources.map((r) => (
            <article className="card" key={r.id}>
              <h3>{r.title}</h3>
              <p className="muted">
                {r.author || 'نویسنده نامشخص'}
                {r.category ? ` — ${CATEGORY_LABEL[r.category] || r.category}` : ''}
              </p>
              <button className="btn small" onClick={() => onSelect(r.id)}>مشاهده جزئیات</button>
              {r.files && r.files.length > 0 && (
                <button className="btn small" onClick={() => onDownload(r.id, r.title)}>دانلود</button>
              )}
            </article>
          ))}
        </div>
      )}

      {selected && (
        <section className="card">
          <h3>{selected.title}</h3>
          <p>نویسنده: {selected.author || '—'}</p>
          <p>دسته‌بندی: {CATEGORY_LABEL[selected.category] || selected.category || '—'}</p>
          <p className="muted">{selected.description || ''}</p>
          {selected.files && selected.files.length > 0 && (
            <button className="btn primary" onClick={() => onDownload(selected.id, selected.title)}>
              دانلود منبع
            </button>
          )}
          <button className="btn" onClick={() => setSelected(null)}>بستن</button>
        </section>
      )}
    </div>
  );
}
