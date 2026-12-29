import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { listAttempts, gradeAttempt, extractError } from '../api.js';

export default function GradeExam() {
  const { id } = useParams();
  const [attempts, setAttempts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [scores, setScores] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    listAttempts(id)
      .then((data) => setAttempts(data.results || data || []))
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
  }

  useEffect(load, [id]);

  function openAttempt(a) {
    setSelected(a);
    const initial = {};
    (a.answers || []).forEach((ans) => {
      initial[ans.id ?? ans.question] = ans.score ?? '';
    });
    setScores(initial);
  }

  async function onGrade() {
    if (!selected) return;
    setError('');
    setMessage('');
    try {
      const answers = Object.entries(scores).map(([answer_id, score]) => ({
        answer_id: Number(answer_id),
        score: Number(score),
      }));
      await gradeAttempt(selected.id, { answers });
      setMessage('نمره‌دهی ثبت شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <div>
      <h2>تصحیح آزمون</h2>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      {attempts.length === 0 ? (
        <p className="muted">هنوز تلاشی برای این آزمون ثبت نشده است.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>دانشجو</th>
              <th>وضعیت</th>
              <th>نمره</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {attempts.map((a) => (
              <tr key={a.id}>
                <td>{a.user?.full_name || a.user?.username || a.user || '—'}</td>
                <td>{a.status || '—'}</td>
                <td>{a.score ?? '—'}</td>
                <td>
                  <button className="btn small" onClick={() => openAttempt(a)}>
                    مشاهده پاسخ‌ها
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {selected && (
        <section className="card">
          <h3>پاسخ‌های {selected.user?.full_name || selected.user?.username || ''}</h3>
          {(selected.answers || []).length === 0 ? (
            <p className="muted">پاسخی ثبت نشده است.</p>
          ) : (
            selected.answers.map((ans, i) => (
              <div key={ans.id ?? i} className="answer-row">
                <p>
                  <strong>پرسش:</strong> {ans.question_text || ans.question}
                </p>
                <p>
                  <strong>پاسخ دانشجو:</strong> {ans.answer_text || ans.answer || '—'}
                </p>
                <label>
                  نمره (پاسخ تشریحی)
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    value={scores[ans.id ?? ans.question] ?? ''}
                    onChange={(e) =>
                      setScores((s) => ({ ...s, [ans.id ?? ans.question]: e.target.value }))
                    }
                  />
                </label>
              </div>
            ))
          )}
          <button className="btn primary" onClick={onGrade}>ثبت نمره‌دهی</button>
          <button className="btn" onClick={() => setSelected(null)}>بستن</button>
        </section>
      )}
    </div>
  );
}
