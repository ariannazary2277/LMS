import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { listExams, extractError } from '../api.js';

// صفحه اختیاری فهرست آزمون‌های یک کورس؛ مسیر مستقیم ندارد و از CourseDetail استفاده می‌شود.
export default function Exams() {
  const { courseId } = useParams();
  const [exams, setExams] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!courseId) return;
    listExams(courseId)
      .then((data) => setExams(data.results || data || []))
      .catch((err) => setError(extractError(err)));
  }, [courseId]);

  return (
    <div>
      <h2>آزمون‌ها</h2>
      {error && <div className="alert error">{error}</div>}
      {exams.length === 0 ? (
        <p className="muted">آزمونی برای این کورس منتشر نشده است.</p>
      ) : (
        <ul className="list">
          {exams.map((ex) => (
            <li key={ex.id}>
              <strong>{ex.title}</strong>{' '}
              <Link className="btn small" to={`/exams/${ex.id}/take`}>شرکت در آزمون</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
