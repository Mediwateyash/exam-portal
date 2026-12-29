import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import {
  Settings as SettingsIcon,
  Sparkles,
  Key,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  ExternalLink,
  ShieldCheck,
  Zap
} from 'lucide-react';

export default function AdminSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [settings, setSettings] = useState(null);
  const [provider, setProvider] = useState('gemini');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-3.5-flash-lite');
  const [groqApiKey, setGroqApiKey] = useState('');
  const [groqModel, setGroqModel] = useState('openai/gpt-oss-120b');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [openaiModel, setOpenaiModel] = useState('gpt-4o-mini');

  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showGroqKey, setShowGroqKey] = useState(false);
  const [showOpenaiKey, setShowOpenaiKey] = useState(false);

  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [testResult, setTestResult] = useState(null); // { ok: boolean, message: string }

  const loadSettings = async () => {
    try {
      const data = await api.getAISettings();
      setSettings(data);
      setProvider(data.provider || 'gemini');
      setGeminiModel(data.geminiModel || 'gemini-3.5-flash-lite');
      setGroqModel(data.groqModel || 'openai/gpt-oss-120b');
      setOpenaiModel(data.openaiModel || 'gpt-4o-mini');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load AI settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setSaving(true);
    setStatusMessage('');
    setErrorMessage('');
    setTestResult(null);

    try {
      const payload = {
        provider,
        geminiModel,
        groqModel,
        openaiModel
      };
      if (geminiApiKey.trim()) payload.geminiApiKey = geminiApiKey.trim();
      if (groqApiKey.trim()) payload.groqApiKey = groqApiKey.trim();
      if (openaiApiKey.trim()) payload.openaiApiKey = openaiApiKey.trim();

      const res = await api.saveAISettings(payload);
      setSettings(res.settings);
      setGeminiApiKey('');
      setGroqApiKey('');
      setOpenaiApiKey('');
      setStatusMessage('AI settings saved securely in MongoDB! Works immediately without restarting Render.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (targetProvider) => {
    const label = targetProvider === 'gemini' ? 'Gemini' : (targetProvider === 'groq' ? 'Groq' : 'OpenAI');
    if (!window.confirm(`Remove the saved ${label} API key from Settings?`)) return;

    setSaving(true);
    setStatusMessage('');
    setErrorMessage('');
    setTestResult(null);

    try {
      const payload = targetProvider === 'gemini'
        ? { clearGeminiKey: true }
        : (targetProvider === 'groq' ? { clearGroqKey: true } : { clearOpenaiKey: true });
      const res = await api.saveAISettings(payload);
      setSettings(res.settings);
      setStatusMessage(`Saved ${label} API key removed.`);
    } catch (err) {
      setErrorMessage(err.message || `Failed to remove ${label} key.`);
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    setErrorMessage('');

    try {
      const keyInput = provider === 'gemini'
        ? geminiApiKey.trim()
        : (provider === 'groq' ? groqApiKey.trim() : openaiApiKey.trim());
      const modelInput = provider === 'gemini'
        ? geminiModel
        : (provider === 'groq' ? groqModel : openaiModel);
      const res = await api.testAIConnection({
        provider,
        ...(keyInput ? { apiKey: keyInput } : {}),
        model: modelInput
      });
      setTestResult({ ok: true, message: res.message || 'Connection successful!' });
    } catch (err) {
      setTestResult({ ok: false, message: err.message || 'Connection test failed.' });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="main-content" style={{ textAlign: 'center', padding: '4rem 0' }}>
        <Loader2 size={32} color="#2563eb" style={{ margin: '0 auto 0.75rem', animation: 'spin 0.8s linear infinite' }} />
        <p>Loading settings...</p>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div className="main-content" style={{ maxWidth: '820px' }}>
      <div style={{ marginBottom: '1.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem' }}>
          <div style={{
            background: '#eff6ff',
            color: '#2563eb',
            padding: '0.55rem',
            borderRadius: '10px'
          }}>
            <SettingsIcon size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: '800', color: '#0f172a' }}>
              Settings
            </h1>
            <p style={{ fontSize: '0.9rem', color: '#64748b' }}>
              Configure your AI API key here — saved securely in MongoDB so you don&apos;t have to edit Render environment variables.
            </p>
          </div>
        </div>
      </div>

      {/* Live Status Banner */}
      <div className="card" style={{
        marginBottom: '1.5rem',
        padding: '1rem 1.25rem',
        background: settings?.activeConfigured ? '#ecfdf5' : '#fffbeb',
        borderColor: settings?.activeConfigured ? '#a7f3d0' : '#fde68a',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          {settings?.activeConfigured ? (
            <CheckCircle2 size={22} color="#059669" />
          ) : (
            <AlertCircle size={22} color="#d97706" />
          )}
          <div>
            <div style={{
              fontWeight: '700',
              fontSize: '0.9375rem',
              color: settings?.activeConfigured ? '#065f46' : '#92400e'
            }}>
              {settings?.activeConfigured
                ? `AI Active: ${settings.activeProvider === 'gemini' ? 'Google Gemini' : (settings.activeProvider === 'groq' ? 'Groq' : 'OpenAI')} (${settings.activeModel})`
                : 'AI Question Generation Not Configured Yet'}
            </div>
            <div style={{
              fontSize: '0.8125rem',
              color: settings?.activeConfigured ? '#047857' : '#b45309'
            }}>
              {settings?.activeConfigured
                ? `Key loaded from ${settings.activeSource === 'settings' ? 'Admin Settings (MongoDB)' : 'server .env file'}.`
                : 'Paste a Gemini (recommended) or OpenAI API key below to enable 1-click generation from uploaded notes.'}
            </div>
          </div>
        </div>
        <span className={`badge ${settings?.activeConfigured ? 'badge-success' : 'badge-warning'}`}>
          {settings?.activeConfigured ? 'CONNECTED' : 'KEY NEEDED'}
        </span>
      </div>

      {statusMessage && (
        <div className="alert alert-success" style={{ marginBottom: '1.25rem' }}>
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="alert alert-danger" style={{ marginBottom: '1.25rem' }}>
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{errorMessage}</span>
        </div>
      )}

      {testResult && (
        <div className={`alert ${testResult.ok ? 'alert-success' : 'alert-danger'}`} style={{ marginBottom: '1.25rem' }}>
          {testResult.ok ? <Zap size={18} style={{ flexShrink: 0 }} /> : <AlertCircle size={18} style={{ flexShrink: 0 }} />}
          <span>{testResult.message}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="card" style={{ padding: '1.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
          <Sparkles size={20} color="#7c3aed" />
          <h2 style={{ fontSize: '1.125rem', fontWeight: '700' }}>AI Provider &amp; API Key</h2>
        </div>

        {/* Provider Selector */}
        <div className="form-group">
          <label className="form-label">Active AI Provider (saved keys act as automatic backups!)</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={() => setProvider('groq')}
              style={{
                textAlign: 'left',
                padding: '0.85rem 1rem',
                borderRadius: '10px',
                border: provider === 'groq' ? '2px solid #ea580c' : '1px solid #e2e8f0',
                background: provider === 'groq' ? '#fff7ed' : '#ffffff',
                cursor: 'pointer'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                <strong style={{ color: '#0f172a', fontSize: '0.9375rem' }}>Groq</strong>
                <span className="badge badge-success" style={{ fontSize: '0.62rem' }}>Free &amp; Fast</span>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                No 503 spikes • Supports PDF, DOCX, TXT, MD &amp; pasted notes.
              </div>
            </button>

            <button
              type="button"
              onClick={() => setProvider('gemini')}
              style={{
                textAlign: 'left',
                padding: '0.85rem 1rem',
                borderRadius: '10px',
                border: provider === 'gemini' ? '2px solid #7c3aed' : '1px solid #e2e8f0',
                background: provider === 'gemini' ? '#f5f3ff' : '#ffffff',
                cursor: 'pointer'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                <strong style={{ color: '#0f172a', fontSize: '0.9375rem' }}>Google Gemini</strong>
                <span className="badge badge-purple" style={{ fontSize: '0.62rem' }}>Vision/PDF</span>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Supports scanned PDFs &amp; images natively. (Free tier can spike.)
              </div>
            </button>

            <button
              type="button"
              onClick={() => setProvider('openai')}
              style={{
                textAlign: 'left',
                padding: '0.85rem 1rem',
                borderRadius: '10px',
                border: provider === 'openai' ? '2px solid #2563eb' : '1px solid #e2e8f0',
                background: provider === 'openai' ? '#eff6ff' : '#ffffff',
                cursor: 'pointer'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                <strong style={{ color: '#0f172a', fontSize: '0.9375rem' }}>OpenAI</strong>
                <span className="badge badge-secondary" style={{ fontSize: '0.62rem' }}>Paid</span>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Supports PDF, DOCX, TXT, MD &amp; pasted text notes.
              </div>
            </button>
          </div>
        </div>

        {/* Groq Config */}
        {provider === 'groq' && (
          <div style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '1.1rem',
            marginBottom: '1.25rem'
          }}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label className="form-label" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Key size={15} color="#ea580c" /> Groq API Key
                </label>
                <a
                  href="https://console.groq.com/keys"
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: '0.75rem', color: '#ea580c', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', textDecoration: 'none' }}
                >
                  Get free key at Groq Console <ExternalLink size={12} />
                </a>
              </div>

              {settings?.hasGroqKey && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.45rem 0.75rem',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  marginBottom: '0.5rem'
                }}>
                  <span style={{ color: '#047857', fontWeight: '600', fontFamily: 'JetBrains Mono, monospace' }}>
                    Saved: {settings.groqKeyMasked} ({settings.groqKeySource === 'settings' ? 'Settings' : '.env'})
                  </span>
                  {settings.groqKeySource === 'settings' && (
                    <button
                      type="button"
                      onClick={() => handleClearKey('groq')}
                      className="btn btn-outline-danger btn-sm"
                      style={{ padding: '0.15rem 0.45rem', fontSize: '0.7rem' }}
                      disabled={saving}
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
              )}

              <div style={{ position: 'relative' }}>
                <input
                  type={showGroqKey ? 'text' : 'password'}
                  value={groqApiKey}
                  onChange={(e) => setGroqApiKey(e.target.value)}
                  placeholder={settings?.hasGroqKey ? 'Paste new key to replace saved key...' : 'Paste your Groq API key (gsk_...)'}
                  className="form-input"
                  style={{ paddingRight: '2.5rem', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.875rem' }}
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowGroqKey(!showGroqKey)}
                  style={{
                    position: 'absolute',
                    right: '0.65rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer'
                  }}
                  title={showGroqKey ? 'Hide key' : 'Show key'}
                >
                  {showGroqKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Groq Model</label>
              <select
                value={groqModel}
                onChange={(e) => setGroqModel(e.target.value)}
                className="form-select"
              >
                <option value="openai/gpt-oss-120b">openai/gpt-oss-120b (Recommended — Best Quality)</option>
                <option value="openai/gpt-oss-20b">openai/gpt-oss-20b (Ultra Fast)</option>
                <option value="qwen/qwen3.8-27b">qwen/qwen3.8-27b (Strong Coding &amp; Reasoning)</option>
              </select>
            </div>
          </div>
        )}

        {/* Gemini Config */}
        {provider === 'gemini' && (
          <div style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '1.1rem',
            marginBottom: '1.25rem'
          }}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label className="form-label" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Key size={15} color="#7c3aed" /> Gemini API Key
                </label>
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: '0.75rem', color: '#7c3aed', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', textDecoration: 'none' }}
                >
                  Get free key at Google AI Studio <ExternalLink size={12} />
                </a>
              </div>

              {settings?.hasGeminiKey && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.45rem 0.75rem',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  marginBottom: '0.5rem'
                }}>
                  <span style={{ color: '#047857', fontWeight: '600', fontFamily: 'JetBrains Mono, monospace' }}>
                    Saved: {settings.geminiKeyMasked} ({settings.geminiKeySource === 'settings' ? 'Settings' : '.env'})
                  </span>
                  {settings.geminiKeySource === 'settings' && (
                    <button
                      type="button"
                      onClick={() => handleClearKey('gemini')}
                      className="btn btn-outline-danger btn-sm"
                      style={{ padding: '0.15rem 0.45rem', fontSize: '0.7rem' }}
                      disabled={saving}
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
              )}

              <div style={{ position: 'relative' }}>
                <input
                  type={showGeminiKey ? 'text' : 'password'}
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder={settings?.hasGeminiKey ? 'Paste new key to replace saved key...' : 'Paste your Gemini API key (AIza...)'}
                  className="form-input"
                  style={{ paddingRight: '2.5rem', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.875rem' }}
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey(!showGeminiKey)}
                  style={{
                    position: 'absolute',
                    right: '0.65rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer'
                  }}
                  title={showGeminiKey ? 'Hide key' : 'Show key'}
                >
                  {showGeminiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Gemini Model</label>
              <select
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                className="form-select"
              >
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Recommended — Fast &amp; Active)</option>
                <option value="gemini-3.6-flash">gemini-3.6-flash (Higher Reasoning)</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash (Latest Flash)</option>
              </select>
            </div>
          </div>
        )}

        {/* OpenAI Config */}
        {provider === 'openai' && (
          <div style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '1.1rem',
            marginBottom: '1.25rem'
          }}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label className="form-label" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Key size={15} color="#2563eb" /> OpenAI API Key
                </label>
                <a
                  href="https://platform.openai.com/api-keys"
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: '0.75rem', color: '#2563eb', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', textDecoration: 'none' }}
                >
                  OpenAI API Keys <ExternalLink size={12} />
                </a>
              </div>

              {settings?.hasOpenaiKey && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.45rem 0.75rem',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  marginBottom: '0.5rem'
                }}>
                  <span style={{ color: '#047857', fontWeight: '600', fontFamily: 'JetBrains Mono, monospace' }}>
                    Saved: {settings.openaiKeyMasked} ({settings.openaiKeySource === 'settings' ? 'Settings' : '.env'})
                  </span>
                  {settings.openaiKeySource === 'settings' && (
                    <button
                      type="button"
                      onClick={() => handleClearKey('openai')}
                      className="btn btn-outline-danger btn-sm"
                      style={{ padding: '0.15rem 0.45rem', fontSize: '0.7rem' }}
                      disabled={saving}
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
              )}

              <div style={{ position: 'relative' }}>
                <input
                  type={showOpenaiKey ? 'text' : 'password'}
                  value={openaiApiKey}
                  onChange={(e) => setOpenaiApiKey(e.target.value)}
                  placeholder={settings?.hasOpenaiKey ? 'Paste new key to replace saved key...' : 'Paste your OpenAI API key (sk-...)'}
                  className="form-input"
                  style={{ paddingRight: '2.5rem', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.875rem' }}
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowOpenaiKey(!showOpenaiKey)}
                  style={{
                    position: 'absolute',
                    right: '0.65rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer'
                  }}
                  title={showOpenaiKey ? 'Hide key' : 'Show key'}
                >
                  {showOpenaiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">OpenAI Model</label>
              <select
                value={openaiModel}
                onChange={(e) => setOpenaiModel(e.target.value)}
                className="form-select"
              >
                <option value="gpt-4o-mini">gpt-4o-mini (Recommended — Fast &amp; Low Cost)</option>
                <option value="gpt-4o">gpt-4o (Higher Quality)</option>
              </select>
            </div>
          </div>
        )}

        {/* Security Note */}
        <div style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.5rem',
          fontSize: '0.75rem',
          color: '#64748b',
          marginBottom: '1.25rem'
        }}>
          <ShieldCheck size={16} color="#059669" style={{ flexShrink: 0, marginTop: '1px' }} />
          <span>
            Keys are encrypted with AES-256-GCM before being stored in MongoDB and are never sent back to the browser. Only logged-in Administrators can view status or update settings.
          </span>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleTestConnection}
            className="btn btn-outline-primary"
            disabled={testing || saving}
          >
            {testing ? <Loader2 size={16} style={{ animation: 'spin 0.8s linear infinite' }} /> : <Zap size={16} />}
            {testing ? 'Testing...' : 'Test Connection'}
          </button>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || testing}
          >
            {saving ? <Loader2 size={16} style={{ animation: 'spin 0.8s linear infinite' }} /> : <CheckCircle2 size={16} />}
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
      <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
