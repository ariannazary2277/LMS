import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  getExam, startExam, answerQuestion, submitExam, examResult, extractError,
} from '../api.js';

function formatRemaining(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function TakeExam() {
  const { id } = useParams();
  const [exam, setExam] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [started, setStarted] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [remaining, setRemaining] = useState(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    getExam(id)
      .then((data) => setExam(data))
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
  }, [id]);

  const doSubmit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    try {
      await submitExam(id);
      setSubmitted(true);
      setMessage('پاسخ‌ها با موفقیت ثبت شد.');
      try {
        const res = await examResult(id);
        setResult(res);
      } catch {
        // نمایش نتیجه ممکن است برای دانشجو فعال نباشد؛ خطا را نادیده می‌گیریم
      }
    } catch (err) {
      submittedRef.current = false;
      setError(extractError(err));
    }
  }, [id]);

  // تایمر شمارش معکوس؛ قابلیت تکمیلی (محدودیت زمانی آزمون)
  useEffect(() => {
    if (!started || remaining === null || submitted) return;
    if (remaining <= 0) {
      setMessage('زمان آزمون به پایان رسید؛ پاسخ‌ها به‌صورت خودکار ثبت شدند.');
      doSubmit();
      return;
    }
    const t = setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => clearTimeout(t);
  }, [started, remaining, submitted, doSubmit]);

  async function onStart() {
    setError('');
    try {
      const data = await startExam(id);
      setAttempt(data);
      setStarted(true);
      // The countdown runs from the server-side deadline, not from the
      // full time limit, so it stays correct even if the response was slow.
      if (data.deadline) {
        const ms = new Date(data.deadline).getTime() - Date.now();
        setRemaining(Math.max(0, Math.ceil(ms / 1000)));
      } else {
        const limit = data.time_limit_minutes ?? exam?.time_limit_minutes;
        if (limit) setRemaining(Number(limit) * 60);
      }
    } catch (err) {
      setError(extractError(err));
    }
  }

  function setAnswer(qid, value) {
    setAnswers((a) => ({ ...a, [qid]: value }));
  }

  async function onSaveAnswer(qid) {
    setError('');
    try {
      const q = (exam?.questions || []).find((x) => x.id === qid);
      const isMcq = q?.qtype === 'mcq' || (q?.options && q.options.length > 0);
      const payload = isMcq
        ? { question_id: qid, selected_option: Number(answers[qid]) }
        : { question_id: qid, text: answers[qid] ?? '' };
      await answerQuestion(id, payload);
      setMessage('پاسخ ذخیره شد.');
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;
  if (!exam) return <div className="alert error">{error || 'آزمون یافت نشد.'}</div>;

  const questions = exam.questions || [];

  if (submitted) {
    return (
      <div>
        <div className="page-head"><h1 className="page-title">{exam.title}</h1></div>
        {message && <div className="alert success">{message}</div>}
        {result ? (
          <section className="card">
            <h3>نتیجه آزمون</h3>
            <p>نمره: {result.score ?? result.total_score ?? '—'}</p>
            {result.details && <pre>{JSON.stringify(result.details, null, 2)}</pre>}
          </section>
        ) : (
          <p className="muted">نتیجه آزمون پس از تصحیح استاد اعلام می‌شود.</p>
        )}
      </div>
    );
  }

  if (!started) {
    const now = Date.now();
    const notStarted =
      exam.available_from && now < new Date(exam.available_from).getTime();
    const expired =
      exam.available_to && now > new Date(exam.available_to).getTime();
    return (
      <div>
        <div className="page-head"><h1 className="page-title">{exam.title}</h1></div>
        <p className="muted">{exam.description || ''}</p>
        {exam.time_limit_minutes && (
          <p>محدودیت زمانی: {exam.time_limit_minutes} دقیقه (قابلیت تکمیلی)</p>
        )}
        {(exam.available_from || exam.available_to) && (
          <p>
            بازه شرکت در آزمون:{' '}
            {exam.available_from
              ? `از ${new Date(exam.available_from).toLocaleString('fa-IR')}`
              : ''}
            {exam.available_to
              ? ` تا ${new Date(exam.available_to).toLocaleString('fa-IR')}`
              : ''}
          </p>
        )}
        <p>تعداد پرسش‌ها: {questions.length}</p>
        {error && <div className="alert error">{error}</div>}
        {notStarted && (
          <div className="alert">آزمون هنوز شروع نشده است.</div>
        )}
        {expired && (
          <div className="alert">مهلت شرکت در این آزمون به پایان رسیده است.</div>
        )}
        <button className="btn primary" onClick={onStart} disabled={notStarted || expired}>
          شروع آزمون
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="page-head"><h1 className="page-title">{exam.title}</h1></div>
      {remaining !== null && (
        <div className="timer-bar">
          <span>زمان باقی‌مانده</span>
          <span className={`timer-pill ${remaining < 120 ? 'danger' : ''}`}>{formatRemaining(remaining)}</span>
        </div>
      )}
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          doSubmit();
        }}
      >
        {questions.map((q, idx) => (
          <section className="card" key={q.id ?? idx}>
            <h3>
              پرسش {idx + 1}: {q.text}
            </h3>
            {q.qtype === 'mcq' || q.options ? (
              <div className="options">
                {(q.options || []).map((opt, i) => (
                  <label key={i} className={`option-card ${answers[q.id ?? idx] === i ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name={`q-${q.id ?? idx}`}
                      checked={answers[q.id ?? idx] === i}
                      onChange={() => setAnswer(q.id ?? idx, i)}
                    />
                    {opt}
                  </label>
                ))}
              </div>
            ) : (
              <textarea
                rows={5}
                value={answers[q.id ?? idx] || ''}
                onChange={(e) => setAnswer(q.id ?? idx, e.target.value)}
                placeholder="پاسخ تشریحی خود را بنویسید…"
              />
            )}
            <button
              type="button"
              className="btn small"
              onClick={() => onSaveAnswer(q.id ?? idx)}
            >
              ذخیره پاسخ این پرسش
            </button>
          </section>
        ))}
        <button className="btn primary block" type="submit">ثبت نهایی پاسخ‌ها</button>
      </form>
    </div>
  );
}
