import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import {
  Upload,
  Sparkles,
  X,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  Loader2,
  Trash2,
  FileJson,
  RefreshCw,
  Settings
} from 'lucide-react';

const ACCEPTED_FILE_TYPES = '.txt,.md,.pdf,.docx,.csv,.json,.png,.jpg,.jpeg,.webp';
const MAX_FILE_BYTES = 7 * 1024 * 1024; // 7MB raw (~9.3MB base64, safely under 10MB API limit)

export function readFileAsPayload(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file selected.'));
    if (file.size > MAX_FILE_BYTES) {
      return reject(new Error('File is too large. Maximum allowed size is 7 MB.'));
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',').pop() : result;
      resolve({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        contentBase64: base64
      });
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function NotesQuestionGeneratorModal({
  moduleId,
  moduleTitle,
  initialNotesFile = null,
  initialNotesText = '',
  initialConfig = null,
  autoStart = false,
  onClose,
  onImportSuccess,
  onOpenJsonImporter
}) {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const autoStartedRef = useRef(false);

  const [notesMode, setNotesMode] = useState(initialNotesText && !initialNotesFile ? 'paste' : 'upload');
  const [notesFile, setNotesFile] = useState(initialNotesFile);
  const [notesText, setNotesText] = useState(initialNotesText);

  const [mcqCount, setMcqCount] = useState(initialConfig?.counts?.mcq ?? 5);
  const [theoryCount, setTheoryCount] = useState(initialConfig?.counts?.theory ?? 2);
  const [codingCount, setCodingCount] = useState(initialConfig?.counts?.coding ?? 0);

  const [mcqMarks, setMcqMarks] = useState(initialConfig?.marks?.mcq ?? 2);
  const [theoryMarks, setTheoryMarks] = useState(initialConfig?.marks?.theory ?? 10);
  const [codingMarks, setCodingMarks] = useState(initialConfig?.marks?.coding ?? 15);
  const [wordLimit, setWordLimit] = useState(initialConfig?.wordLimit ?? 150);
  const [difficulty, setDifficulty] = useState(initialConfig?.difficulty || 'Mixed');

  const [aiStatus, setAiStatus] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Generation result state
  const [generatedQuestions, setGeneratedQuestions] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [fallbackPrompt, setFallbackPrompt] = useState('');
  const [fallbackMessage, setFallbackMessage] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [step, setStep] = useState('configure'); // 'configure' | 'preview' | 'prompt'

  useEffect(() => {
    api.getAIStatus()
      .then((res) => setAiStatus(res))
      .catch(() => setAiStatus({ configured: false }));
  }, []);

  const hasNotes = Boolean(notesFile || notesText.trim());
  const safeMcqCount = Math.max(0, parseInt(mcqCount, 10) || 0);
  const safeCodingCount = Math.max(0, parseInt(codingCount, 10) || 0);
  const safeTheoryCount = Math.max(0, parseInt(theoryCount, 10) || 0);
  const safeMcqMarks = Math.max(0, parseInt(mcqMarks, 10) || 0);
  const safeCodingMarks = Math.max(0, parseInt(codingMarks, 10) || 0);
  const safeTheoryMarks = Math.max(0, parseInt(theoryMarks, 10) || 0);

  const mcqSubtotal = safeMcqCount * safeMcqMarks;
  const codingSubtotal = safeCodingCount * safeCodingMarks;
  const theorySubtotal = safeTheoryCount * safeTheoryMarks;

  const totalRequested = safeMcqCount + safeTheoryCount + safeCodingCount;
  const totalEstimatedMarks = mcqSubtotal + codingSubtotal + theorySubtotal;

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const payload = await readFileAsPayload(file);
      setNotesFile(payload);
    } catch (err) {
      setError(err.message || 'Could not load file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleGenerate = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError('');

    const counts = {
      mcq: Math.max(0, parseInt(mcqCount, 10) || 0),
      theory: Math.max(0, parseInt(theoryCount, 10) || 0),
      coding: Math.max(0, parseInt(codingCount, 10) || 0)
    };

    if (!notesFile && !notesText.trim()) {
      setError('Please upload a notes file or paste your notes text first.');
      return;
    }

    if (counts.mcq + counts.theory + counts.coding === 0) {
      setError('Enter at least 1 question in MCQ, Theory, or Coding.');
      return;
    }

    setGenerating(true);
    setWarnings([]);

    try {
      const res = await api.generateQuestionsFromNotes({
        moduleId,
        moduleTitle,
        notesText: notesText.trim(),
        file: notesFile ? {
          fileName: notesFile.fileName,
          mimeType: notesFile.mimeType,
          contentBase64: notesFile.contentBase64
        } : null,
        counts,
        marks: {
          mcq: Math.max(1, parseInt(mcqMarks, 10) || 2),
          theory: Math.max(1, parseInt(theoryMarks, 10) || 10),
          coding: Math.max(1, parseInt(codingMarks, 10) || 15)
        },
        wordLimit: Math.max(20, parseInt(wordLimit, 10) || 150),
        difficulty,
        saveToModule: false
      });

      if (!res.aiConfigured) {
        setFallbackPrompt(res.prompt || '');
        setFallbackMessage(res.message || 'Configure GEMINI_API_KEY in .env to enable automatic generation.');
        setStep('prompt');
      } else {
        setGeneratedQuestions(res.questions || []);
        setWarnings(res.warnings || []);
        setStep('preview');
      }
    } catch (err) {
      setError(err.message || 'Failed to generate questions from notes.');
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (autoStart && !autoStartedRef.current && hasNotes && totalRequested > 0) {
      autoStartedRef.current = true;
      handleGenerate();
    }
  }, [autoStart]);

  const handleRemoveQuestion = (idx) => {
    setGeneratedQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveToModule = async () => {
    if (generatedQuestions.length === 0) return;
    setSaving(true);
    setError('');
    try {
      const jsonString = JSON.stringify({
        module: {
          title: moduleTitle,
          questions: generatedQuestions
        }
      });
      const res = await api.importQuestionsJson(moduleId, jsonString, false);
      if (onImportSuccess) onImportSuccess(res);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save generated questions to module.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(fallbackPrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      // Fallback
    }
  };

  const previewSummary = {
    total: generatedQuestions.length,
    mcq: generatedQuestions.filter((q) => q.type === 'mcq').length,
    theory: generatedQuestions.filter((q) => q.type === 'theory').length,
    coding: generatedQuestions.filter((q) => q.type === 'coding').length,
    totalMarks: generatedQuestions.reduce((sum, q) => sum + (parseInt(q.marks, 10) || 0), 0)
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '820px', width: '95%' }}>
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <div style={{
              background: '#f5f3ff',
              color: '#7c3aed',
              padding: '0.45rem',
              borderRadius: '8px'
            }}>
              <Sparkles size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.125rem', fontWeight: '700' }}>Generate Questions from Notes</h3>
              <p style={{ fontSize: '0.8125rem', color: '#64748b' }}>
                Module: <strong>{moduleTitle}</strong>
                {aiStatus && (
                  <span style={{ marginLeft: '0.5rem' }}>
                    • {aiStatus.configured ? `AI Ready (${aiStatus.provider})` : 'No API key — add it in Settings'}
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary btn-sm"
            style={{ padding: '0.35rem', border: 'none' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
          {error && (
            <div className="alert alert-danger" style={{ marginBottom: '1rem', flexWrap: 'wrap' }}>
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: '200px' }}>
                <span>{error}</span>
              </div>
              {/overloaded|high demand|503|unavailable|groq|settings/i.test(error) && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/admin/settings');
                  }}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: '0.75rem', padding: '0.25rem 0.65rem', whiteSpace: 'nowrap' }}
                >
                  <Settings size={13} />
                  Open Settings
                </button>
              )}
            </div>
          )}

          {generating && (
            <div style={{
              textAlign: 'center',
              padding: '3rem 1.5rem',
              background: '#f8fafc',
              borderRadius: '10px',
              border: '1px solid #e2e8f0'
            }}>
              <Loader2
                size={36}
                color="#7c3aed"
                style={{ margin: '0 auto 0.75rem', animation: 'spin 0.8s linear infinite' }}
              />
              <h4 style={{ fontSize: '1rem', fontWeight: '700', color: '#0f172a', marginBottom: '0.25rem' }}>
                Generating {totalRequested} question{totalRequested !== 1 ? 's' : ''} from your notes...
              </h4>
              <p style={{ fontSize: '0.8125rem', color: '#64748b' }}>
                Analyzing notes and validating ExamDesk JSON format.
              </p>
              <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
            </div>
          )}

          {!generating && step === 'configure' && (
            <form id="notes-generator-form" onSubmit={handleGenerate}>
              {/* Upload / Paste Switch */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <label className="form-label" style={{ margin: 0 }}>
                  1. Upload or Paste Notes <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button
                    type="button"
                    onClick={() => setNotesMode('upload')}
                    className={`btn btn-sm ${notesMode === 'upload' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
                  >
                    Upload File
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotesMode('paste')}
                    className={`btn btn-sm ${notesMode === 'paste' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
                  >
                    Paste Text
                  </button>
                </div>
              </div>

              {notesMode === 'upload' ? (
                <div style={{ marginBottom: '1.25rem' }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_FILE_TYPES}
                    onChange={handleFileChange}
                    style={{ display: 'none' }}
                  />

                  {!notesFile ? (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        border: '2px dashed #cbd5e1',
                        borderRadius: '10px',
                        padding: '1.75rem 1rem',
                        textAlign: 'center',
                        cursor: 'pointer',
                        background: '#f8fafc',
                        transition: 'border-color 0.15s ease'
                      }}
                    >
                      <Upload size={28} color="#7c3aed" style={{ margin: '0 auto 0.5rem' }} />
                      <div style={{ fontWeight: '700', color: '#1e293b', fontSize: '0.9rem' }}>
                        Click to upload notes file
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
                        Supports PDF, DOCX, TXT, MD, CSV, JSON, PNG, JPG, WEBP (max 7 MB)
                      </div>
                    </div>
                  ) : (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.75rem 1rem',
                      background: '#f5f3ff',
                      border: '1px solid #ddd6fe',
                      borderRadius: '8px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <FileText size={20} color="#7c3aed" />
                        <div>
                          <div style={{ fontWeight: '700', fontSize: '0.875rem', color: '#1e293b' }}>
                            {notesFile.fileName}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#6d28d9' }}>
                            {formatFileSize(notesFile.size)} • Ready to generate
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="btn btn-secondary btn-sm"
                          style={{ fontSize: '0.75rem' }}
                        >
                          Change
                        </button>
                        <button
                          type="button"
                          onClick={() => setNotesFile(null)}
                          className="btn btn-outline-danger btn-sm"
                          style={{ padding: '0.25rem 0.45rem' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="form-group">
                  <textarea
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                    placeholder="Paste your lecture notes, definitions, bullet points, or syllabus content here..."
                    className="form-textarea"
                    style={{ minHeight: '140px' }}
                  />
                </div>
              )}

              {/* Question Counts Section */}
              <div style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '1rem'
              }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '0.85rem',
                  flexWrap: 'wrap',
                  gap: '0.5rem'
                }}>
                  <label className="form-label" style={{ margin: 0 }}>
                    2. How many questions do you want?
                  </label>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Enter 0 to skip a type • Press <strong>Enter</strong> to generate
                  </span>
                </div>

                {/* MCQ / Theory / Coding side-by-side rows */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {/* MCQ */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '95px 1fr 1fr 82px',
                    gap: '0.65rem',
                    alignItems: 'center',
                    background: '#ffffff',
                    padding: '0.6rem 0.85rem',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0'
                  }}>
                    <span className="badge badge-success" style={{ justifyContent: 'center' }}>MCQ</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'nowrap' }}>Count:</span>
                      <input
                        type="number"
                        min="0"
                        max="50"
                        value={mcqCount}
                        onChange={(e) => setMcqCount(e.target.value)}
                        className="form-input"
                        style={{ padding: '0.35rem 0.6rem' }}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'nowrap' }}>Marks each:</span>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={mcqMarks}
                        onChange={(e) => setMcqMarks(e.target.value)}
                        className="form-input"
                        style={{ padding: '0.35rem 0.6rem' }}
                      />
                    </div>
                    <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '700', color: mcqSubtotal > 0 ? '#047857' : '#94a3b8', whiteSpace: 'nowrap' }}>
                      = {mcqSubtotal} pts
                    </div>
                  </div>

                  {/* Coding */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '95px 1fr 1fr 82px',
                    gap: '0.65rem',
                    alignItems: 'center',
                    background: '#ffffff',
                    padding: '0.6rem 0.85rem',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0'
                  }}>
                    <span className="badge badge-purple" style={{ justifyContent: 'center' }}>CODING</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'nowrap' }}>Count:</span>
                      <input
                        type="number"
                        min="0"
                        max="20"
                        value={codingCount}
                        onChange={(e) => setCodingCount(e.target.value)}
                        className="form-input"
                        style={{ padding: '0.35rem 0.6rem' }}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'nowrap' }}>Marks each:</span>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={codingMarks}
                        onChange={(e) => setCodingMarks(e.target.value)}
                        className="form-input"
                        style={{ padding: '0.35rem 0.6rem' }}
                      />
                    </div>
                    <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '700', color: codingSubtotal > 0 ? '#6d28d9' : '#94a3b8', whiteSpace: 'nowrap' }}>
                      = {codingSubtotal} pts
                    </div>
                  </div>

                  {/* Theory */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '95px 1fr 1fr 1fr 82px',
                    gap: '0.6rem',
                    alignItems: 'center',
                    background: '#ffffff',
                    padding: '0.6rem 0.85rem',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0'
                  }}>
                    <span className="badge badge-primary" style={{ justifyContent: 'center' }}>THEORY</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'nowrap' }}>Count:</span>
                      <input
                        type="number"
                        min="0"
                        max="30"
                        value={theoryCount}
                        onChange={(e) => setTheoryCount(e.target.value)}
                        className="form-input"
                        style={{ padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'nowrap' }}>Marks:</span>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={theoryMarks}
                        onChange={(e) => setTheoryMarks(e.target.value)}
                        className="form-input"
                        style={{ padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: '#475569', whiteSpace: 'nowrap' }}>Words:</span>
                      <input
                        type="number"
                        min="20"
                        max="1000"
                        value={wordLimit}
                        onChange={(e) => setWordLimit(e.target.value)}
                        className="form-input"
                        style={{ padding: '0.35rem 0.5rem' }}
                      />
                    </div>
                    <div style={{ textAlign: 'right', fontSize: '0.78rem', fontWeight: '700', color: theorySubtotal > 0 ? '#1d4ed8' : '#94a3b8', whiteSpace: 'nowrap' }}>
                      = {theorySubtotal} pts
                    </div>
                  </div>
                </div>

                {/* Difficulty & Total */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: '0.85rem',
                  flexWrap: 'wrap',
                  gap: '0.5rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: '#475569' }}>Difficulty:</span>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value)}
                      className="form-select"
                      style={{ width: 'auto', padding: '0.3rem 0.75rem', fontSize: '0.8125rem' }}
                    >
                      <option value="Easy">Easy</option>
                      <option value="Medium">Medium</option>
                      <option value="Hard">Hard</option>
                      <option value="Mixed">Mixed</option>
                    </select>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.8125rem', fontWeight: '700', color: '#0f172a' }}>
                    <span>Total Questions: <span style={{ color: '#2563eb' }}>{totalRequested}</span></span>
                    <span className="badge badge-primary" style={{ fontSize: '0.78rem', padding: '0.25rem 0.65rem' }}>
                      Total Marks: {totalEstimatedMarks}
                    </span>
                  </div>
                </div>
              </div>
              {/* Hidden submit so Enter inside any input reliably triggers handleGenerate */}
              <button type="submit" style={{ display: 'none' }} aria-hidden="true" />
            </form>
          )}

          {!generating && step === 'preview' && (
            <div>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1rem',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                borderRadius: '8px',
                marginBottom: '1rem',
                flexWrap: 'wrap',
                gap: '0.5rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#047857', fontWeight: '700', fontSize: '0.875rem' }}>
                  <CheckCircle2 size={18} />
                  <span>Generated {previewSummary.total} Question{previewSummary.total !== 1 ? 's' : ''}</span>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="badge badge-success">MCQ: {previewSummary.mcq}</span>
                  <span className="badge badge-primary">Theory: {previewSummary.theory}</span>
                  <span className="badge badge-purple">Coding: {previewSummary.coding}</span>
                  <span className="badge badge-secondary">Total Marks: {previewSummary.totalMarks}</span>
                </div>
              </div>

              {warnings.length > 0 && (
                <div className="alert alert-warning" style={{ marginBottom: '1rem', fontSize: '0.8125rem' }}>
                  <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>{warnings.length} question(s) skipped due to validation issues.</strong>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {generatedQuestions.map((q, idx) => (
                  <div key={idx} className="card" style={{ padding: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.4rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontWeight: '700', color: '#0f172a' }}>#{idx + 1}</span>
                        <span className={`badge ${
                          q.type === 'theory' ? 'badge-primary' :
                          q.type === 'mcq' ? 'badge-success' : 'badge-purple'
                        }`}>
                          {q.type.toUpperCase()}
                        </span>
                        <span style={{ fontSize: '0.8125rem', fontWeight: '700', color: '#2563eb' }}>
                          {q.marks} Marks
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(idx)}
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '0.25rem 0.45rem', color: '#ef4444' }}
                        title="Remove question"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <p style={{ fontWeight: '600', color: '#1e293b', marginBottom: '0.4rem' }}>
                      {q.question}
                    </p>

                    {q.type === 'theory' && (
                      <div style={{ fontSize: '0.8125rem', color: '#64748b' }}>
                        Word Limit: <strong>{q.wordLimit} words</strong>
                      </div>
                    )}

                    {q.type === 'mcq' && Array.isArray(q.options) && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', marginTop: '0.4rem' }}>
                        {q.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            style={{
                              padding: '0.35rem 0.6rem',
                              borderRadius: '4px',
                              fontSize: '0.8125rem',
                              background: opt === q.correctAnswer ? '#ecfdf5' : '#f8fafc',
                              border: opt === q.correctAnswer ? '1px solid #10b981' : '1px solid #e2e8f0',
                              color: opt === q.correctAnswer ? '#047857' : '#334155',
                              fontWeight: opt === q.correctAnswer ? '700' : '500'
                            }}
                          >
                            {String.fromCharCode(65 + oIdx)}. {opt} {opt === q.correctAnswer && '✓'}
                          </div>
                        ))}
                      </div>
                    )}

                    {q.type === 'coding' && (
                      <div style={{ background: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: '6px', marginTop: '0.4rem', fontSize: '0.75rem' }}>
                        {q.inputDescription && <div><strong>Input:</strong> {q.inputDescription}</div>}
                        {q.outputDescription && <div><strong>Output:</strong> {q.outputDescription}</div>}
                        {q.constraints && <div><strong>Constraints:</strong> {q.constraints}</div>}
                        {q.sampleInput && (
                          <div><strong>Sample:</strong> <code>{q.sampleInput}</code> → <code>{q.sampleOutput}</code></div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!generating && step === 'prompt' && (
            <div>
              <div className="alert alert-warning" style={{ marginBottom: '1rem', fontSize: '0.875rem' }}>
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>1-Click AI Key Not Configured Yet</strong>
                  <div style={{ fontSize: '0.8125rem', marginTop: '0.25rem' }}>
                    {fallbackMessage}
                  </div>
                  <div style={{ fontSize: '0.75rem', marginTop: '0.4rem' }}>
                    Go to <strong>Settings</strong> in the top bar and paste your Gemini API key (saved securely in MongoDB — no Render restart needed).
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Ready-to-Use Prompt (pre-filled with your notes & counts)
                </label>
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="btn btn-outline-primary btn-sm"
                  style={{ fontSize: '0.75rem' }}
                >
                  {copiedPrompt ? <Check size={14} /> : <Copy size={14} />}
                  {copiedPrompt ? 'Copied!' : 'Copy Prompt'}
                </button>
              </div>

              <textarea
                readOnly
                value={fallbackPrompt}
                className="form-textarea"
                style={{
                  fontFamily: 'JetBrains Mono, monospace',
                  fontSize: '0.78rem',
                  minHeight: '240px',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc'
                }}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
            disabled={generating || saving}
          >
            Cancel
          </button>

          {!generating && step === 'configure' && (
            <button
              type="button"
              onClick={handleGenerate}
              className="btn btn-primary"
              disabled={!hasNotes || totalRequested === 0}
            >
              <Sparkles size={16} />
              Generate {totalRequested > 0 ? `${totalRequested} Qs (${totalEstimatedMarks} Marks)` : 'Questions'}
            </button>
          )}

          {!generating && step === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => setStep('configure')}
                className="btn btn-secondary"
                disabled={saving}
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                className="btn btn-outline-primary"
                disabled={saving}
              >
                <RefreshCw size={15} />
                Regenerate
              </button>
              <button
                type="button"
                onClick={handleSaveToModule}
                className="btn btn-success"
                disabled={saving || generatedQuestions.length === 0}
              >
                <CheckCircle2 size={16} />
                {saving ? 'Saving...' : `Save ${generatedQuestions.length} to Module`}
              </button>
            </>
          )}

          {!generating && step === 'prompt' && (
            <>
              <button
                type="button"
                onClick={() => setStep('configure')}
                className="btn btn-secondary"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/admin/settings');
                }}
                className="btn btn-outline-primary"
              >
                <Settings size={15} />
                Open Settings
              </button>
              {onOpenJsonImporter && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenJsonImporter();
                  }}
                  className="btn btn-primary"
                >
                  <FileJson size={16} />
                  Open JSON Importer
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
