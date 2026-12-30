import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { 
  Award, 
  CheckCircle2, 
  Clock, 
  FileText, 
  ArrowRight, 
  AlertCircle,
  HelpCircle,
  RotateCcw
} from 'lucide-react';

export default function ResultsList() {
  const navigate = useNavigate();
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reattemptingId, setReattemptingId] = useState(null);

  useEffect(() => {
    async function loadResults() {
      try {
        const res = await api.getStudentResults();
        setResults(res.results || []);
      } catch (err) {
        setError(err.message || 'Failed to load examination results.');
      } finally {
        setLoading(false);
      }
    }
    loadResults();
  }, []);

  const handleReattempt = async (examId) => {
    if (!window.confirm('Are you sure you want to reattempt this examination? A fresh examination session will be initialized with full time duration.')) {
      return;
    }

    setReattemptingId(examId);
    setError('');
    try {
      await api.reattemptExam(examId);
      navigate(`/exam/${examId}/modules`);
    } catch (err) {
      setError(err.message || 'Failed to initialize reattempt.');
      setReattemptingId(null);
    }
  };

  if (loading) {
    return (
      <div className="main-content" style={{ textAlign: 'center', padding: '4rem 0' }}>
        <div style={{
          width: '40px',
          height: '40px',
          border: '3px solid #e2e8f0',
          borderTopColor: '#2563eb',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
          margin: '0 auto 1rem'
        }} />
        <p>Loading your exam results and scorecards...</p>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div className="main-content">
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '1.875rem', fontWeight: '800', color: '#0f172a' }}>
          Examination Results & Scorecards
        </h1>
        <p style={{ color: '#64748b', fontSize: '0.9375rem', marginTop: '0.2rem' }}>
          Review your scored examinations, marks breakdown, and evaluator remarks.
        </p>
      </div>

      {error && (
        <div className="alert alert-danger">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {results.length === 0 ? (
        <div className="empty-state">
          <Award className="empty-icon" />
          <div className="empty-title">No examination results available yet</div>
          <div className="empty-description">Once you complete and submit an examination, your scores and evaluated answers will be displayed here.</div>
          <Link to="/student/dashboard" className="btn btn-primary btn-sm">
            View Available Exams
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {results.map((res) => {
            const isGraded = res.status === 'graded';
            const isPassed = res.isPassed;
            const isPartial = !res.is_fully_submitted && res.total_modules_count > 0;
            const moduleResults = res.module_results || [];

            return (
              <div
                key={res.submission_id}
                className="card card-hover"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  padding: '1.5rem 1.75rem',
                  borderLeft: isPartial
                    ? '5px solid #3b82f6'
                    : isGraded
                      ? (isPassed ? '5px solid #10b981' : '5px solid #ef4444')
                      : '5px solid #f59e0b'
                }}
              >
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '1.25rem'
                }}>
                  <div style={{ flex: 1, minWidth: '280px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                      <span className={`badge ${
                        isPartial
                          ? 'badge-primary'
                          : isGraded
                            ? (isPassed ? 'badge-success' : 'badge-danger')
                            : 'badge-warning'
                      }`}>
                        {isPartial
                          ? `${res.completed_modules_count}/${res.total_modules_count} Modules Submitted`
                          : isGraded
                            ? (isPassed ? 'Passed' : 'Needs Improvement')
                            : 'Under Theory Review'}
                      </span>

                      <span className="badge badge-purple">
                        Attempt #{res.attempt_number || 1}
                      </span>

                      <span style={{ fontSize: '0.8125rem', color: '#64748b' }}>
                        Updated: {new Date(res.submitted_at).toLocaleDateString()}
                      </span>
                    </div>

                    <h3 style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0f172a', marginBottom: '0.35rem' }}>
                      {res.exam_title}
                    </h3>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', fontSize: '0.8125rem', color: '#475569', flexWrap: 'wrap' }}>
                      <span>
                        Passing Mark: <strong>{res.passing_marks}</strong> / {res.total_marks}
                      </span>
                      <span>
                        Attempted: <strong>{res.answered_questions}</strong> of {res.total_questions} Qs
                      </span>
                    </div>
                  </div>

                  {/* Score Summary Badge & Buttons */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: '800', color: '#0f172a', lineHeight: '1.1' }}>
                        {res.score} <span style={{ fontSize: '1rem', color: '#64748b' }}>/ {res.total_marks}</span>
                      </div>
                      <div style={{
                        fontSize: '0.8125rem',
                        fontWeight: '700',
                        color: isPartial ? '#2563eb' : isGraded ? (isPassed ? '#059669' : '#dc2626') : '#d97706'
                      }}>
                        {res.percentage}% Overall
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      {isPartial ? (
                        <Link to={`/exam/${res.exam_id}/modules`} className="btn btn-outline-primary">
                          Continue Modules
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleReattempt(res.exam_id)}
                          disabled={reattemptingId === res.exam_id}
                          className="btn btn-outline-warning"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontWeight: '700'
                          }}
                        >
                          <RotateCcw size={15} />
                          {reattemptingId === res.exam_id ? 'Retrying...' : 'Reattempt'}
                        </button>
                      )}

                      <Link
                        to={`/student/results/${res.submission_id}`}
                        className="btn btn-primary"
                      >
                        View Result
                        <ArrowRight size={16} />
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Compact Module-Wise Chips */}
                {moduleResults.length > 0 && (
                  <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    borderTop: '1px solid #f1f5f9',
                    paddingTop: '0.75rem'
                  }}>
                    {moduleResults.map((mr) => {
                      const chipBg = mr.status === 'graded' ? '#ecfdf5' : mr.status === 'submitted' ? '#fffbeb' : '#ffffff';
                      const chipBorder = mr.status === 'graded' ? '#a7f3d0' : mr.status === 'submitted' ? '#fde68a' : '#e2e8f0';
                      const chipColor = mr.status === 'graded' ? '#047857' : mr.status === 'submitted' ? '#b45309' : '#64748b';
                      return (
                        <Link
                          key={mr.module_id}
                          to={`/student/results/${res.submission_id}?moduleId=${mr.module_id}`}
                          style={{
                            textDecoration: 'none',
                            fontSize: '0.75rem',
                            fontWeight: '600',
                            padding: '0.3rem 0.65rem',
                            borderRadius: '6px',
                            background: chipBg,
                            border: `1px solid ${chipBorder}`,
                            color: chipColor
                          }}
                        >
                          M{mr.module_number}: {mr.title} — <strong>
                            {mr.is_submitted
                              ? `${mr.score}/${mr.total_marks} (${mr.status === 'graded' ? `${mr.percentage}% ✓` : 'Under Review'})`
                              : 'Pending'}
                          </strong>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

