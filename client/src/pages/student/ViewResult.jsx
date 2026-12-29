import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import CodeEditor from '../../components/CodeEditor';
import { 
  ArrowLeft, 
  Award, 
  CheckCircle2, 
  Clock, 
  HelpCircle, 
  FileText, 
  AlertCircle,
  MessageSquare,
  XCircle,
  RotateCcw,
  Layers
} from 'lucide-react';

export default function ViewResult() {
  const { submissionId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialModuleFilter = searchParams.get('moduleId') || 'all';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isReattempting, setIsReattempting] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState(initialModuleFilter);

  useEffect(() => {
    setSelectedModuleId(searchParams.get('moduleId') || 'all');
  }, [searchParams]);

  useEffect(() => {
    async function loadResult() {
      try {
        const res = await api.getStudentResultDetail(submissionId);
        setData(res);
      } catch (err) {
        setError(err.message || 'Failed to load detailed scorecard.');
      } finally {
        setLoading(false);
      }
    }
    loadResult();
  }, [submissionId]);

  const handleReattempt = async () => {
    const examId = data?.submission?.exam_id;
    if (!examId) return;

    if (!window.confirm('Are you sure you want to reattempt this examination? A fresh examination session will be started with full time duration.')) {
      return;
    }

    setIsReattempting(true);
    setError('');
    try {
      await api.reattemptExam(examId);
      navigate(`/exam/${examId}/modules`);
    } catch (err) {
      setError(err.message || 'Failed to initialize reattempt.');
      setIsReattempting(false);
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
        <p>Loading detailed score breakdown...</p>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  const sub = data?.submission || {};
  const answers = data?.answers || [];
  const otherAttempts = data?.other_attempts || [];
  const moduleResults = data?.module_results || [];

  const isGraded = sub.status === 'graded';
  const isPassed = sub.isPassed;
  const isPartial = sub.is_fully_submitted === false;

  const filteredAnswers = selectedModuleId === 'all'
    ? answers
    : answers.filter((a) => a.moduleId === selectedModuleId);

  const activeModuleResult = selectedModuleId === 'all'
    ? null
    : moduleResults.find((mr) => mr.module_id === selectedModuleId) || null;

  const handleSelectModule = (modId) => {
    setSelectedModuleId(modId);
    if (modId === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ moduleId: modId });
    }
  };

  return (
    <div className="main-content" style={{ maxWidth: '960px' }}>
      {/* Top Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <Link
            to="/student/results"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              color: '#64748b',
              fontSize: '0.875rem',
              fontWeight: '600',
              textDecoration: 'none'
            }}
          >
            <ArrowLeft size={16} /> Back to Results History
          </Link>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {sub.exam_id && (
              <Link
                to={`/exam/${sub.exam_id}/modules`}
                className="btn btn-outline-primary btn-sm"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: '700' }}
              >
                <Layers size={15} />
                Module Desk
              </Link>
            )}
            <button
              type="button"
              onClick={handleReattempt}
              disabled={isReattempting}
              className="btn btn-warning btn-sm"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontWeight: '700'
              }}
            >
              <RotateCcw size={15} />
              {isReattempting ? 'Preparing Reattempt...' : 'Reattempt Exam'}
            </button>
          </div>
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <span className={`badge ${
                isPartial ? 'badge-primary' : isGraded ? (isPassed ? 'badge-success' : 'badge-danger') : 'badge-warning'
              }`}>
                {isPartial
                  ? `${sub.completed_modules_count || 0}/${sub.total_modules_count || moduleResults.length} Modules Submitted`
                  : isGraded ? (isPassed ? 'Passed' : 'Below Passing Marks') : 'Pending Theory Review'}
              </span>
              <span className="badge badge-purple">
                Attempt #{sub.attempt_number || 1}
              </span>
            </div>
            <h1 style={{ fontSize: '1.875rem', fontWeight: '800', color: '#0f172a' }}>
              {sub.exam_title}
            </h1>
            <p style={{ color: '#64748b', fontSize: '0.9375rem', marginTop: '0.2rem' }}>
              {sub.submitted_at
                ? `Submitted on ${new Date(sub.submitted_at).toLocaleString()}`
                : 'In Progress — Complete remaining modules from the Module Desk'}
            </p>
          </div>
        </div>
      </div>

      {/* Multi-Attempt Switcher Tabs if multiple attempts exist */}
      {otherAttempts.length > 1 && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.75rem 1rem',
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '10px',
          marginBottom: '1.5rem',
          overflowX: 'auto'
        }}>
          <span style={{ fontSize: '0.8125rem', fontWeight: '700', color: '#64748b', whiteSpace: 'nowrap' }}>
            All Attempts ({otherAttempts.length}):
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {otherAttempts.map((att) => {
              const isActive = att.id === sub.id;
              return (
                <Link
                  key={att.id}
                  to={`/student/results/${att.id}`}
                  style={{
                    padding: '0.35rem 0.75rem',
                    borderRadius: '6px',
                    fontSize: '0.8125rem',
                    fontWeight: '700',
                    textDecoration: 'none',
                    background: isActive ? '#2563eb' : '#ffffff',
                    color: isActive ? '#ffffff' : '#334155',
                    border: `1px solid ${isActive ? '#2563eb' : '#cbd5e1'}`,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    boxShadow: isActive ? '0 2px 6px rgba(37, 99, 235, 0.25)' : 'none'
                  }}
                >
                  <span>Attempt #{att.attempt_number || 1}</span>
                  <span style={{ opacity: 0.85, fontSize: '0.75rem' }}>({att.percentage}%)</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-danger">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Scorecard Hero Banner (Full Overall Result) */}
      <div className="card" style={{
        padding: '2rem',
        marginBottom: '1.75rem',
        background: '#ffffff',
        border: '1.5px solid #e2e8f0',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ fontSize: '0.75rem', fontWeight: '800', color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.75rem' }}>
          Full Exam Result (All Modules Combined)
        </div>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '1.5rem',
          alignItems: 'center'
        }}>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>Overall Score</div>
            <div style={{ fontSize: '2rem', fontWeight: '800', color: '#0f172a', lineHeight: '1.1' }}>
              {sub.score} <span style={{ fontSize: '1.125rem', color: '#64748b' }}>/ {sub.total_marks}</span>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>Overall Percentage</div>
            <div style={{
              fontSize: '2rem',
              fontWeight: '800',
              color: isPartial ? '#2563eb' : isGraded ? (isPassed ? '#059669' : '#dc2626') : '#d97706',
              lineHeight: '1.1'
            }}>
              {sub.percentage}%
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>Modules Submitted</div>
            <div style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0f172a' }}>
              {sub.completed_modules_count || 0} / {sub.total_modules_count || moduleResults.length}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>Passing Requirement</div>
            <div style={{ fontSize: '1.05rem', fontWeight: '700', color: '#334155' }}>
              {sub.passing_marks} Marks ({sub.total_marks > 0 ? ((sub.passing_marks / sub.total_marks) * 100).toFixed(0) : 0}%)
            </div>
          </div>
        </div>
      </div>

      {/* Module-Wise Result Breakdown */}
      {moduleResults.length > 0 && (
        <div style={{ marginBottom: '2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Layers size={20} color="#2563eb" />
              Module-Wise Result Breakdown
            </h2>
            {selectedModuleId !== 'all' && (
              <button
                type="button"
                onClick={() => handleSelectModule('all')}
                className="btn btn-outline-primary btn-sm"
              >
                Show All Modules
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            {moduleResults.map((mr) => {
              const isSelected = selectedModuleId === mr.module_id;
              return (
                <div
                  key={mr.module_id}
                  onClick={() => handleSelectModule(isSelected ? 'all' : mr.module_id)}
                  className="card card-hover"
                  style={{
                    padding: '1.25rem',
                    cursor: 'pointer',
                    border: isSelected ? '2px solid #2563eb' : '1.5px solid #e2e8f0',
                    background: isSelected ? '#eff6ff' : '#ffffff'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', gap: '0.5rem' }}>
                    <span className="badge badge-primary" style={{ fontSize: '0.7rem' }}>
                      MODULE {mr.module_number}
                    </span>
                    <span className={`badge ${
                      mr.status === 'graded'
                        ? 'badge-success'
                        : mr.status === 'submitted'
                          ? 'badge-warning'
                          : 'badge-secondary'
                    }`} style={{ fontSize: '0.68rem' }}>
                      {mr.status === 'graded' ? 'Graded' : mr.status === 'submitted' ? 'Under Review' : 'Not Submitted'}
                    </span>
                  </div>

                  <h3 style={{ fontSize: '1rem', fontWeight: '800', color: '#0f172a', marginBottom: '0.6rem', lineHeight: '1.3' }}>
                    {mr.title}
                  </h3>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.4rem' }}>
                    <div style={{ fontSize: '1.35rem', fontWeight: '800', color: '#0f172a' }}>
                      {mr.score} <span style={{ fontSize: '0.9rem', color: '#64748b' }}>/ {mr.total_marks}</span>
                    </div>
                    <div style={{ fontSize: '0.9rem', fontWeight: '800', color: mr.is_submitted ? '#2563eb' : '#94a3b8' }}>
                      {mr.is_submitted ? `${mr.percentage}%` : '—'}
                    </div>
                  </div>

                  <div style={{ width: '100%', height: '6px', background: '#e2e8f0', borderRadius: '3px', overflow: 'hidden', marginBottom: '0.6rem' }}>
                    <div style={{
                      width: `${mr.is_submitted ? Math.min(100, mr.percentage) : 0}%`,
                      height: '100%',
                      background: mr.status === 'graded' ? '#10b981' : '#3b82f6',
                      transition: 'width 0.3s ease'
                    }} />
                  </div>

                  <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <span>{mr.answered_count}/{mr.total_questions} Answered</span>
                    <span>{mr.mcq_count} MCQ • {mr.theory_count} Th • {mr.coding_count} Code</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Answer Sheet Review List */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0f172a' }}>
          {activeModuleResult
            ? `Module ${activeModuleResult.module_number}: ${activeModuleResult.title} — Answers`
            : 'Submitted Question Breakdown & Feedback'}
        </h2>
        <span style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: '600' }}>
          Showing {filteredAnswers.length} question{filteredAnswers.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {filteredAnswers.map((item, idx) => (
          <div
            key={item.questionId}
            className="card"
            style={{
              padding: '1.5rem',
              border: '1.5px solid #e2e8f0',
              borderLeft: item.type === 'theory' ? '5px solid #2563eb' : item.type === 'coding' ? '5px solid #8b5cf6' : '5px solid #10b981'
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '0.75rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <span style={{ fontWeight: '800', fontSize: '1rem', color: '#0f172a' }}>Question {idx + 1}</span>
                  <span className={`badge ${
                    item.type === 'theory' ? 'badge-primary' :
                    item.type === 'mcq' ? 'badge-success' : 'badge-purple'
                  }`}>
                    {item.type.toUpperCase()}
                  </span>
                  <span style={{ fontSize: '0.8125rem', color: '#64748b' }}>• Module: {item.moduleTitle}</span>
                </div>
                <div style={{
                  fontFamily: 'Merriweather, Georgia, serif',
                  fontSize: '1.05rem',
                  color: '#0f172a',
                  lineHeight: '1.5'
                }}>
                  {item.question}
                </div>
              </div>

              <div style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                padding: '0.35rem 0.75rem',
                fontSize: '0.875rem',
                fontWeight: '800',
                color: item.marksObtained > 0 ? '#059669' : '#334155',
                whiteSpace: 'nowrap'
              }}>
                Score: {item.marksObtained} / {item.maxMarks}
              </div>
            </div>

            {/* Answer Display */}
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '1rem 1.25rem',
              margin: '1rem 0'
            }}>
              <div style={{ fontSize: '0.75rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                Your Answer:
              </div>

              {/* Theory Answer */}
              {item.type === 'theory' && (
                <div>
                  <div style={{
                    whiteSpace: 'pre-wrap',
                    fontSize: '0.9375rem',
                    lineHeight: '1.6',
                    color: item.answer ? '#0f172a' : '#94a3b8',
                    fontStyle: item.answer ? 'normal' : 'italic'
                  }}>
                    {item.answer || '(No answer provided)'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.5rem' }}>
                    Word Count: {item.wordCount || (item.answer ? item.answer.trim().split(/\s+/).filter(Boolean).length : 0)} / {item.wordLimit} words
                  </div>
                </div>
              )}

              {/* MCQ Answer */}
              {item.type === 'mcq' && (
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.5rem' }}>
                    {item.options.map((opt, oIdx) => {
                      const isStudentChoice = String(item.answer).trim().toLowerCase() === String(opt).trim().toLowerCase();
                      const isCorrectOption = item.correctAnswer && String(item.correctAnswer).trim().toLowerCase() === String(opt).trim().toLowerCase();

                      let optBg = '#ffffff';
                      let optBorder = '#e2e8f0';
                      let optColor = '#334155';

                      if (isCorrectOption) {
                        optBg = '#ecfdf5';
                        optBorder = '#10b981';
                        optColor = '#047857';
                      } else if (isStudentChoice && !isCorrectOption) {
                        optBg = '#fef2f2';
                        optBorder = '#ef4444';
                        optColor = '#b91c1c';
                      }

                      return (
                        <div
                          key={oIdx}
                          style={{
                            padding: '0.5rem 0.75rem',
                            borderRadius: '6px',
                            background: optBg,
                            border: `1.5px solid ${optBorder}`,
                            color: optColor,
                            fontSize: '0.875rem',
                            fontWeight: isStudentChoice || isCorrectOption ? '700' : '500',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                          }}
                        >
                          <span>{String.fromCharCode(65 + oIdx)}. {opt}</span>
                          {isStudentChoice && <span className="badge badge-secondary" style={{ fontSize: '0.65rem' }}>Your Pick</span>}
                          {isCorrectOption && <span className="badge badge-success" style={{ fontSize: '0.65rem' }}>Correct Answer</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Coding Answer */}
              {item.type === 'coding' && (
                <div>
                  {item.answer ? (
                    <CodeEditor
                      value={item.answer}
                      language={item.language || 'javascript'}
                      readOnly={true}
                      minHeight="200px"
                    />
                  ) : (
                    <div style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.875rem' }}>
                      (No code submitted)
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Teacher Remarks Feedback Box */}
            {item.teacherRemarks && (
              <div style={{
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem'
              }}>
                <MessageSquare size={16} color="#2563eb" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: '700', color: '#1e40af', textTransform: 'uppercase' }}>
                    Evaluator Feedback & Remarks:
                  </div>
                  <div style={{ fontSize: '0.875rem', color: '#1e3a8a', marginTop: '0.15rem' }}>
                    {item.teacherRemarks}
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
