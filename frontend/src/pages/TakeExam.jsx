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

// وضعیت تلاش به فارسی (همان wording مدل).
const RESULT_STATUS_LABEL = {
  graded: 'تصحیح‌شده',
  waiting_grading: 'در انتظار تصحیح استاد',
};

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
  const [currentIdx, setCurrentIdx] = useState(0);
  const submittedRef = useRef(false);

  // اگر دانشجو پیش‌تر آزمون را ثبت کرده باشد، نتیجه را همان اول
  // می‌گیریم تا به‌جای دکمه «شروع آزمون» نتیجه نمایش داده شود.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getExam(id),
      examResult(id).catch(() => null),
    ])
      .then(([data, priorResult]) => {
        if (cancelled) return;
        setExam(data);
        if (priorResult && (priorResult.status === 'graded' || priorResult.status === 'waiting_grading')) {
          setResult(priorResult);
          setSubmitted(true);
          submittedRef.current = true;
        }
      })
      .catch((err) => {
        if (!cancelled) setError(extractError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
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

  // جابه‌جایی بین پرسش‌ها: اول پاسخ پرسش فعلی ذخیره می‌شود (اگر پاسخی
  // داده شده باشد)، بعد به پرسش دیگر می‌رویم.
  async function goToQuestion(idx) {
    const questions = exam?.questions || [];
    if (idx < 0 || idx >= questions.length) return;
    const q = questions[currentIdx];
    const qid = q?.id ?? currentIdx;
    const value = answers[qid];
    if (value !== undefined && value !== '' && value !== null) {
      await onSaveAnswer(qid);
    }
    setCurrentIdx(idx);
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;
  if (!exam) return <div className="alert error">{error || 'آزمون یافت نشد.'}</div>;

  const questions = exam.questions || [];

  if (submitted) {
    const maxScore = questions.reduce((s, q) => s + (Number(q.points) || 0), 0);
    const isWaiting = result?.status === 'waiting_grading';
    return (
      <div>
        <div className="page-head"><h1 className="page-title">{exam.title}</h1></div>
        {message && <div className="alert success">{message}</div>}
        {result ? (
          <section className="card">
            <h3>نتیجه آزمون</h3>
            <p>
              نمره کل: {result.total_score ?? '—'} از {maxScore.toLocaleString('fa-IR')}
            </p>
            <p>وضعیت: {RESULT_STATUS_LABEL[result.status] || result.status}</p>
            {isWaiting && (
              <p className="muted">نتیجه نهایی پس از تصحیح استاد اعلام می‌شود.</p>
            )}
            <h4>پاسخ‌های شما</h4>
            <ul className="list">
              {questions.map((q, idx) => {
                const ans = (result.answers || []).find(
                  (a) => a.question?.id === q.id,
                );
                const qWithAnswer = ans?.question || q;
                const isMcq = q.qtype === 'mcq' || (q.options && q.options.length > 0);
                const options = qWithAnswer.options || q.options || [];
                const studentAnswer = !ans
                  ? '—'
                  : isMcq
                    ? (options[ans.selected_option] ?? '—')
                    : (ans.text || '—');
                const correctAnswer = isMcq
                  ? (options[qWithAnswer.correct_option] ?? '—')
                  : null;
                return (
                  <li key={q.id ?? idx}>
                    <strong>
                      پرسش {idx + 1}: {q.text}
                    </strong>
                    <p className="muted">پاسخ شما: {studentAnswer}</p>
                    {isMcq && <p className="muted">گزینه صحیح: {correctAnswer}</p>}
                    <p className="muted">
                      نمره این پرسش: {ans?.score ?? '—'} از {(Number(q.points) || 0).toLocaleString('fa-IR')}
                    </p>
                  </li>
                );
              })}
            </ul>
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

  const q = questions[currentIdx];
  const qid = q?.id ?? currentIdx;
  const isLast = currentIdx === questions.length - 1;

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
      <p className="muted">
        پرسش {currentIdx + 1} از {questions.length}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          doSubmit();
        }}
      >
        {q && (
          <section className="card" key={q.id ?? currentIdx}>
            <h3>
              پرسش {currentIdx + 1}: {q.text}
            </h3>
            {q.qtype === 'mcq' || q.options ? (
              <div className="options">
                {(q.options || []).map((opt, i) => (
                  <label key={i} className={`option-card ${answers[qid] === i ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name={`q-${qid}`}
                      checked={answers[qid] === i}
                      onChange={() => setAnswer(qid, i)}
                    />
                    {opt}
                  </label>
                ))}
              </div>
            ) : (
              <textarea
                rows={5}
                value={answers[qid] || ''}
                onChange={(e) => setAnswer(qid, e.target.value)}
                placeholder="پاسخ تشریحی خود را بنویسید…"
              />
            )}
            <button
              type="button"
              className="btn small"
              onClick={() => onSaveAnswer(qid)}
            >
              ذخیره پاسخ این پرسش
            </button>
          </section>
        )}
        <div className="card-actions">
          <button
            type="button"
            className="btn"
            onClick={() => goToQuestion(currentIdx - 1)}
            disabled={currentIdx === 0}
          >
            پرسش قبلی
          </button>
          {!isLast && (
            <button
              type="button"
              className="btn primary"
              onClick={() => goToQuestion(currentIdx + 1)}
            >
              پرسش بعدی
            </button>
          )}
          {isLast && (
            <button className="btn primary block" type="submit">ثبت نهایی پاسخ‌ها</button>
          )}
        </div>
      </form>
    </div>
  );
}
