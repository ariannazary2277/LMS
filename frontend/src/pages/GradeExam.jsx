import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { listAttempts, gradeAttempt, extractError } from '../api.js';

// Attempt status codes come back from the API in English; the table must
// show the Persian label (same wording as the model's choices).
const ATTEMPT_STATUS_LABEL = {
  in_progress: 'در حال برگزاری',
  submitted: 'ارسال‌شده',
  waiting_grading: 'در انتظار تصحیح',
  graded: 'تصحیح‌شده',
};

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
      initial[ans.id ?? ans.question?.id] = ans.score ?? '';
    });
    setScores(initial);
  }

  async function onGrade() {
    if (!selected) return;
    setError('');
    setMessage('');
    // Only send answers the professor actually scored; leaving a score
    // blank must not zero an auto-graded MCQ answer.
    const answers = Object.entries(scores)
      .filter(
        ([, score]) =>
          score !== '' && score !== null && score !== undefined && !Number.isNaN(Number(score)),
      )
      .map(([answer_id, score]) => ({
        answer_id: Number(answer_id),
        score: Number(score),
      }));
    if (answers.length === 0) {
      setError('نمره‌ای وارد نشده است.');
      return;
    }
    try {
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
      <div className="page-head"><h1 className="page-title">تصحیح آزمون</h1></div>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      {attempts.length === 0 ? (
        <div className="empty-state">هنوز تلاشی برای این آزمون ثبت نشده است.</div>
      ) : (
        <div className="table-wrap"><table className="table">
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
                <td>{a.student?.full_name || a.student?.username || '—'}</td>
                <td>{ATTEMPT_STATUS_LABEL[a.status] || a.status || '—'}</td>
                <td>{a.total_score ?? '—'}</td>
                <td>
                  <button className="btn small" onClick={() => openAttempt(a)}>
                    مشاهده پاسخ‌ها
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}

      {selected && (
        <section className="card">
          <h3>پاسخ‌های {selected.student?.full_name || selected.student?.username || ''}</h3>
          {(selected.answers || []).length === 0 ? (
            <p className="muted">پاسخی ثبت نشده است.</p>
          ) : (
            selected.answers.map((ans, i) => (
              <div key={ans.id ?? i} className="answer-row">
                <p>
                  <strong>پرسش:</strong> {ans.question?.text || '—'}
                </p>
                <p>
                  <strong>پاسخ دانشجو:</strong>{' '}
                  {ans.question?.qtype === 'mcq'
                    ? ans.question?.options?.[ans.selected_option] ?? '—'
                    : ans.text || '—'}
                </p>
                <p className="muted">
                  نمره فعلی: {ans.score ?? '—'} از {ans.question?.points ?? '—'}
                </p>
                <label>
                  نمره (پاسخ تشریحی)
                  <input
                    type="number"
                    min="0"
                    dir="ltr"
                    value={scores[ans.id ?? ans.question?.id] ?? ''}
                    onChange={(e) =>
                      setScores((s) => ({ ...s, [ans.id ?? ans.question?.id]: e.target.value }))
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
