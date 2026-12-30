import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { 
  Radio, 
  Clock, 
  Send, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  User, 
  FileText, 
  Layers, 
  HelpCircle,
  ShieldAlert,
  Bot,
  MessageSquare,
  Calendar,
  BookOpen,
  History,
  X,
  ChevronRight
} from 'lucide-react';

function getEventBadgeClass(eventType) {
  if (eventType === 'tab_switch' || eventType === 'fullscreen_exit') return 'badge-danger';
  if (eventType === 'exam_submit') return 'badge-success';
  if (eventType === 'login') return 'badge-purple';
  if (eventType === 'theory_input' || eventType === 'code_edit') return 'badge-warning';
  return 'badge-primary';
}

export default function LiveTelemetry() {
  const [logs, setLogs] = useState([]);
  const [recentStudents, setRecentStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [testingBot, setTestingBot] = useState(false);
  const [botTestResult, setBotTestResult] = useState(null);

  // Selected student history modal state
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [studentHistory, setStudentHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const fetchLogs = async () => {
    try {
      const [logsRes, recentRes] = await Promise.all([
        api.getTelemetryLogs({ limit: 40 }),
        api.getRecentTelemetryStudents(3)
      ]);
      setLogs(logsRes.logs || []);
      setRecentStudents(recentRes.students || []);
    } catch (err) {
      setError(err.message || 'Failed to fetch telemetry logs.');
    } finally {
      setLoading(false);
    }
  };

  const openStudentHistory = async (student) => {
    setSelectedStudent(student);
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const res = await api.getTelemetryLogs({ studentId: student.student_id, limit: 100 });
      setStudentHistory(res.logs || []);
    } catch (err) {
      setHistoryError(err.message || 'Failed to load student history.');
      setStudentHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeStudentHistory = () => {
    setSelectedStudent(null);
    setStudentHistory([]);
    setHistoryError('');
  };

  useEffect(() => {
    fetchLogs();
    const interval = setInterval(fetchLogs, 5000); // Auto-refresh every 5s
    return () => clearInterval(interval);
  }, []);

  const handleTestTelegram = async () => {
    setTestingBot(true);
    setBotTestResult(null);
    try {
      const res = await api.testTelegramBot();
      setBotTestResult({ success: true, message: res.message || 'Telegram test alert sent successfully!' });
    } catch (err) {
      setBotTestResult({ success: false, message: err.message || 'Telegram test failed. Please verify TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env' });
    } finally {
      setTestingBot(false);
    }
  };

  return (
    <div className="main-content">
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        marginBottom: '1.5rem'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <span className="badge badge-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: '#eff6ff', color: '#1d4ed8' }}>
              <Radio size={14} className="animate-pulse" /> Live Telemetry Feed
            </span>
            <span className="badge badge-success">Auto-Refresh (5s)</span>
          </div>
          <h1 style={{ fontSize: '1.875rem', fontWeight: '800', color: '#0f172a' }}>
            Live Student Clicks &amp; Proctoring Telemetry
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.9375rem' }}>
            Real-time audit log tracking who logged in, question clicks, option selections, and time spent.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={fetchLogs}
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={16} /> Refresh Feed
          </button>

          <button
            type="button"
            onClick={handleTestTelegram}
            disabled={testingBot}
            className="btn btn-primary"
            style={{
              background: 'linear-gradient(135deg, #0284c7, #0369a1)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem'
            }}
          >
            <Bot size={18} />
            {testingBot ? 'Pinging Telegram...' : 'Test Telegram Alert'}
          </button>
        </div>
      </div>

      {/* Bot Test Alert Banner */}
      {botTestResult && (
        <div className={`alert ${botTestResult.success ? 'alert-success' : 'alert-danger'}`} style={{ marginBottom: '1.5rem' }}>
          {botTestResult.success ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{botTestResult.message}</span>
        </div>
      )}

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: '1.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Telegram Instructions Card */}
      <div className="card" style={{
        background: '#f8fafc',
        border: '1.5px solid #e2e8f0',
        padding: '1.5rem',
        borderRadius: '12px',
        marginBottom: '2rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: '#0284c7',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <MessageSquare size={22} />
          </div>

          <div style={{ flex: 1, minWidth: '280px' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: '800', color: '#0f172a', marginBottom: '0.35rem' }}>
              Telegram Bot Real-Time Alerts Configuration
            </h3>
            <p style={{ fontSize: '0.875rem', color: '#475569', lineHeight: '1.5', margin: 0 }}>
              To receive instant phone alerts whenever a student logs in, clicks an answer, or switches tabs, set up your bot:
            </p>
            <ol style={{ fontSize: '0.8125rem', color: '#334155', margin: '0.6rem 0 0 1.25rem', padding: 0, lineHeight: '1.6' }}>
              <li>Create a bot on Telegram with <strong>@BotFather</strong> and copy the <strong>HTTP API Token</strong>.</li>
              <li>Message your bot or add it to your Telegram channel, then type <code>/id</code> to get your Chat ID.</li>
              <li>Add to your project root <code>.env</code> file:
                <br />
                <code style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>
                  TELEGRAM_BOT_TOKEN=123456789:ABCdefGHI...
                </code>
                <br />
                <code style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>
                  TELEGRAM_CHAT_ID=987654321
                </code>
              </li>
              <li>Click <strong>"Test Telegram Alert"</strong> above to verify live connection!</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Recent 3 Students Section */}
      <div className="card" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          marginBottom: '1rem'
        }}>
          <div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <User size={20} color="#2563eb" />
              Recent Students (Last 3 Active)
            </h2>
            <p style={{ fontSize: '0.8125rem', color: '#64748b', marginTop: '0.15rem' }}>
              Click any student card to inspect their full activity history.
            </p>
          </div>
          <span className="badge badge-secondary">{recentStudents.length} of 3</span>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '1.5rem 0', color: '#64748b' }}>
            Loading recent students...
          </div>
        ) : recentStudents.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '1.75rem 1rem',
            background: '#f8fafc',
            borderRadius: '10px',
            border: '1px dashed #cbd5e1',
            color: '#64748b',
            fontSize: '0.875rem'
          }}>
            No recent student activity recorded yet.
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '1rem'
          }}>
            {recentStudents.map((st) => {
              const lastDate = st.last_activity_at ? new Date(st.last_activity_at) : null;
              const dateLabel = lastDate
                ? lastDate.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' })
                : '—';
              const timeLabel = lastDate
                ? lastDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '';

              return (
                <button
                  key={st.student_id}
                  type="button"
                  onClick={() => openStudentHistory(st)}
                  className="card card-hover"
                  style={{
                    textAlign: 'left',
                    padding: '1.25rem',
                    cursor: 'pointer',
                    border: '1.5px solid #e2e8f0',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem',
                    width: '100%'
                  }}
                >
                  {/* Name & Alerts Row */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                      <div style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '50%',
                        background: '#eff6ff',
                        color: '#2563eb',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: '800',
                        fontSize: '0.95rem',
                        flexShrink: 0
                      }}>
                        {(st.student_name || 'S').charAt(0).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{
                          fontWeight: '800',
                          fontSize: '1rem',
                          color: '#0f172a',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}>
                          {st.student_name}
                        </div>
                        {st.student_email && (
                          <div style={{
                            fontSize: '0.75rem',
                            color: '#64748b',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}>
                            {st.student_email}
                          </div>
                        )}
                      </div>
                    </div>

                    {st.tab_switches > 0 && (
                      <span className="badge badge-danger" style={{ fontSize: '0.68rem', flexShrink: 0 }}>
                        <ShieldAlert size={11} /> {st.tab_switches}
                      </span>
                    )}
                  </div>

                  {/* Date & Subject */}
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                    background: '#f8fafc',
                    borderRadius: '8px',
                    padding: '0.65rem 0.75rem',
                    border: '1px solid #f1f5f9',
                    fontSize: '0.8125rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#334155' }}>
                      <Calendar size={14} color="#2563eb" style={{ flexShrink: 0 }} />
                      <span><strong>{dateLabel}</strong>{timeLabel ? ` • ${timeLabel}` : ''}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#334155', minWidth: 0 }}>
                      <BookOpen size={14} color="#7c3aed" style={{ flexShrink: 0 }} />
                      <span style={{
                        fontWeight: '600',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}>
                        {st.exam_title}
                        {st.module_title ? ` — ${st.module_title}` : ''}
                      </span>
                    </div>
                  </div>

                  {/* Footer CTA */}
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '0.75rem',
                    marginTop: 'auto'
                  }}>
                    <span className={`badge ${getEventBadgeClass(st.last_event_type)}`} style={{ textTransform: 'uppercase', fontSize: '0.68rem' }}>
                      {st.total_events} event{st.total_events !== 1 ? 's' : ''}
                    </span>
                    <span style={{ color: '#2563eb', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '0.15rem' }}>
                      View History <ChevronRight size={14} />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Logs Table */}
      <div className="card" style={{ padding: '1.5rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: '800', color: '#0f172a', marginBottom: '1rem' }}>
          Recent Telemetry Events ({logs.length})
        </h2>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem 0' }}>
            <p>Loading real-time telemetry stream...</p>
          </div>
        ) : logs.length === 0 ? (
          <div className="empty-state">
            <Radio className="empty-icon" />
            <div className="empty-title">No student telemetry logged yet</div>
            <div className="empty-description">Student clicks, answer selections, and time spent will stream live here as exams are taken.</div>
          </div>
        ) : (
          <div className="table-container">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Student</th>
                  <th>Exam &amp; Module</th>
                  <th>Event Type</th>
                  <th>Action / Answer Recorded</th>
                  <th>Time Spent</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const studentName = log.student_id?.name || 'Student';
                  const studentEmail = log.student_id?.email || '';
                  const examTitle = log.exam_id?.title || 'Exam';
                  const moduleTitle = log.module_id?.title || '';
                  const timeSpent = log.time_spent_seconds ? `${log.time_spent_seconds}s` : '—';
                  const dateStr = new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                  const badgeClass = getEventBadgeClass(log.event_type);

                  return (
                    <tr key={log.id || log._id}>
                      <td style={{ fontSize: '0.8125rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                        {dateStr}
                      </td>
                      <td>
                        <div style={{ fontWeight: '700', color: '#0f172a' }}>{studentName}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{studentEmail}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: '600', color: '#334155' }}>{examTitle}</div>
                        {moduleTitle && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{moduleTitle}</div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${badgeClass}`} style={{ textTransform: 'uppercase', fontSize: '0.75rem' }}>
                          {log.event_type.replace('_', ' ')}
                        </span>
                      </td>
                      <td style={{ maxWidth: '300px' }}>
                        {log.details?.selectedAnswer ? (
                          <div style={{
                            fontSize: '0.8125rem',
                            color: '#0f172a',
                            fontFamily: log.event_type === 'code_edit' ? 'monospace' : 'inherit',
                            background: '#f8fafc',
                            padding: '4px 8px',
                            borderRadius: '4px',
                            border: '1px solid #e2e8f0',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}>
                            {String(log.details.selectedAnswer)}
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>—</span>
                        )}
                      </td>
                      <td style={{ fontWeight: '700', color: '#2563eb' }}>
                        {timeSpent}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Student Full Activity History Modal */}
      {selectedStudent && (
        <div className="modal-overlay" onClick={closeStudentHistory}>
          <div
            className="modal-content"
            style={{ maxWidth: '920px', width: '95%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div style={{
                  background: '#eff6ff',
                  color: '#2563eb',
                  padding: '0.45rem',
                  borderRadius: '8px'
                }}>
                  <History size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.125rem', fontWeight: '800', color: '#0f172a' }}>
                    {selectedStudent.student_name} — Activity History
                  </h3>
                  <p style={{ fontSize: '0.8125rem', color: '#64748b' }}>
                    {selectedStudent.student_email} • Subject: <strong>{selectedStudent.exam_title}</strong>
                    {selectedStudent.module_title ? ` (${selectedStudent.module_title})` : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeStudentHistory}
                className="btn btn-secondary btn-sm"
                style={{ padding: '0.35rem', border: 'none' }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
              {/* Quick Summary Strip */}
              <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.6rem',
                marginBottom: '1rem'
              }}>
                <span className="badge badge-primary">Total Events: {selectedStudent.total_events}</span>
                <span className="badge badge-secondary">
                  Last Seen: {selectedStudent.last_activity_at ? new Date(selectedStudent.last_activity_at).toLocaleString() : '—'}
                </span>
                {selectedStudent.tab_switches > 0 && (
                  <span className="badge badge-danger">
                    <ShieldAlert size={12} /> Tab / Fullscreen Alerts: {selectedStudent.tab_switches}
                  </span>
                )}
              </div>

              {historyError && (
                <div className="alert alert-danger" style={{ marginBottom: '1rem' }}>
                  <AlertCircle size={18} />
                  <span>{historyError}</span>
                </div>
              )}

              {historyLoading ? (
                <div style={{ textAlign: 'center', padding: '2.5rem 0', color: '#64748b' }}>
                  Loading {selectedStudent.student_name}&apos;s full history...
                </div>
              ) : studentHistory.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem 1rem' }}>
                  <History className="empty-icon" />
                  <div className="empty-title">No history logs found</div>
                </div>
              ) : (
                <div className="table-container">
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Date &amp; Time</th>
                        <th>Subject / Module</th>
                        <th>Event</th>
                        <th>Action / Answer Recorded</th>
                        <th>Time Spent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {studentHistory.map((item) => {
                        const dt = new Date(item.created_at);
                        const dtLabel = dt.toLocaleString([], {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit'
                        });
                        const badgeClass = getEventBadgeClass(item.event_type);

                        return (
                          <tr key={item.id || item._id}>
                            <td style={{ fontSize: '0.8rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                              {dtLabel}
                            </td>
                            <td>
                              <div style={{ fontWeight: '600', color: '#334155', fontSize: '0.85rem' }}>
                                {item.exam_id?.title || 'General'}
                              </div>
                              {item.module_id?.title && (
                                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                  {item.module_id.title}
                                </div>
                              )}
                            </td>
                            <td>
                              <span className={`badge ${badgeClass}`} style={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                                {String(item.event_type || '').replace('_', ' ')}
                              </span>
                            </td>
                            <td style={{ maxWidth: '280px' }}>
                              {item.details?.selectedAnswer ? (
                                <div style={{
                                  fontSize: '0.78rem',
                                  color: '#0f172a',
                                  fontFamily: item.event_type === 'code_edit' ? 'monospace' : 'inherit',
                                  background: '#f8fafc',
                                  padding: '4px 8px',
                                  borderRadius: '4px',
                                  border: '1px solid #e2e8f0',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}>
                                  {String(item.details.selectedAnswer)}
                                </div>
                              ) : (
                                <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>—</span>
                              )}
                            </td>
                            <td style={{ fontWeight: '700', color: '#2563eb', fontSize: '0.85rem' }}>
                              {item.time_spent_seconds ? `${item.time_spent_seconds}s` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                onClick={() => openStudentHistory(selectedStudent)}
                className="btn btn-outline-primary btn-sm"
                disabled={historyLoading}
              >
                <RefreshCw size={14} /> Refresh History
              </button>
              <button
                type="button"
                onClick={closeStudentHistory}
                className="btn btn-secondary btn-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
