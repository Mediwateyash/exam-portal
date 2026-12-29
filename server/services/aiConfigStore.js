const crypto = require('crypto');
const AppSetting = require('../models/AppSetting');
const { JWT_SECRET } = require('../middleware/auth');

const SETTING_KEY = 'ai_config';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const DEPRECATED_GEMINI_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro']);

function normalizeGeminiModel(model) {
  const clean = typeof model === 'string' ? model.trim() : '';
  if (!clean || DEPRECATED_GEMINI_MODELS.has(clean)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return clean;
}

function getEncryptionKey() {
  return crypto.createHash('sha256').update(String(JWT_SECRET)).digest();
}

function encryptSecret(plainText) {
  if (!plainText || !plainText.trim()) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText.trim(), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptSecret(payload) {
  if (!payload || typeof payload !== 'string') return '';
  const parts = payload.split(':');
  if (parts.length !== 3) return '';
  try {
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const encrypted = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

function maskKey(key) {
  if (!key || !key.trim()) return '';
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

async function getRawSettingsDoc() {
  try {
    return await AppSetting.findOne({ key: SETTING_KEY }).lean();
  } catch {
    return null;
  }
}

/**
 * Resolves the active AI provider, key, and model (DB Settings take priority over .env).
 */
async function getEffectiveAIConfig() {
  const doc = await getRawSettingsDoc();

  const dbGeminiKey = decryptSecret(doc?.gemini_api_key_encrypted);
  const dbGroqKey = decryptSecret(doc?.groq_api_key_encrypted);
  const dbOpenaiKey = decryptSecret(doc?.openai_api_key_encrypted);

  const envGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const envGroqKey = (process.env.GROQ_API_KEY || '').trim();
  const envOpenaiKey = (process.env.OPENAI_API_KEY || '').trim();

  const geminiKey = dbGeminiKey || envGeminiKey;
  const groqKey = dbGroqKey || envGroqKey;
  const openaiKey = dbOpenaiKey || envOpenaiKey;

  const geminiModel = normalizeGeminiModel(doc?.gemini_model || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);
  const groqModel = (doc?.groq_model || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim();
  const openaiModel = (doc?.openai_model || process.env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL).trim();
  const preferred = doc?.provider || 'gemini';

  const providers = {
    gemini: geminiKey ? { provider: 'gemini', apiKey: geminiKey, model: geminiModel, source: dbGeminiKey ? 'settings' : 'env' } : null,
    groq: groqKey ? { provider: 'groq', apiKey: groqKey, model: groqModel, source: dbGroqKey ? 'settings' : 'env' } : null,
    openai: openaiKey ? { provider: 'openai', apiKey: openaiKey, model: openaiModel, source: dbOpenaiKey ? 'settings' : 'env' } : null
  };

  // Build priority order: preferred first, then any configured backups
  const order = [preferred, 'groq', 'gemini', 'openai'].filter((v, idx, arr) => arr.indexOf(v) === idx);
  const active = order.map(p => providers[p]).find(Boolean);

  if (active) {
    return {
      configured: true,
      ...active,
      backups: order
        .map(p => providers[p])
        .filter(cfg => cfg && cfg.provider !== active.provider)
    };
  }

  return {
    configured: false,
    provider: preferred,
    apiKey: '',
    model: preferred === 'openai' ? openaiModel : (preferred === 'groq' ? groqModel : geminiModel),
    source: null,
    backups: []
  };
}

/**
 * Returns masked settings safe to send to the admin UI (never exposes raw API keys).
 */
async function getPublicAISettings() {
  const doc = await getRawSettingsDoc();
  const dbGeminiKey = decryptSecret(doc?.gemini_api_key_encrypted);
  const dbGroqKey = decryptSecret(doc?.groq_api_key_encrypted);
  const dbOpenaiKey = decryptSecret(doc?.openai_api_key_encrypted);
  const envGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const envGroqKey = (process.env.GROQ_API_KEY || '').trim();
  const envOpenaiKey = (process.env.OPENAI_API_KEY || '').trim();

  const effective = await getEffectiveAIConfig();

  const defaultProvider = envGeminiKey ? 'gemini' : (envGroqKey ? 'groq' : (envOpenaiKey ? 'openai' : 'gemini'));

  return {
    provider: doc?.provider || defaultProvider,
    geminiModel: normalizeGeminiModel(doc?.gemini_model || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL),
    groqModel: doc?.groq_model || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL,
    openaiModel: doc?.openai_model || process.env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL,
    hasGeminiKey: Boolean(dbGeminiKey || envGeminiKey),
    geminiKeySource: dbGeminiKey ? 'settings' : (envGeminiKey ? 'env' : null),
    geminiKeyMasked: maskKey(dbGeminiKey || envGeminiKey),
    hasGroqKey: Boolean(dbGroqKey || envGroqKey),
    groqKeySource: dbGroqKey ? 'settings' : (envGroqKey ? 'env' : null),
    groqKeyMasked: maskKey(dbGroqKey || envGroqKey),
    hasOpenaiKey: Boolean(dbOpenaiKey || envOpenaiKey),
    openaiKeySource: dbOpenaiKey ? 'settings' : (envOpenaiKey ? 'env' : null),
    openaiKeyMasked: maskKey(dbOpenaiKey || envOpenaiKey),
    activeConfigured: effective.configured,
    activeProvider: effective.configured ? effective.provider : null,
    activeModel: effective.configured ? effective.model : null,
    activeSource: effective.source,
    updatedAt: doc?.updated_at || null
  };
}

async function saveAISettings({
  provider,
  geminiApiKey,
  geminiModel,
  groqApiKey,
  groqModel,
  openaiApiKey,
  openaiModel,
  clearGeminiKey = false,
  clearGroqKey = false,
  clearOpenaiKey = false,
  userId = null
}) {
  const existing = await AppSetting.findOne({ key: SETTING_KEY });
  const doc = existing || new AppSetting({ key: SETTING_KEY });

  if (provider === 'gemini' || provider === 'groq' || provider === 'openai') {
    doc.provider = provider;
  }

  if (typeof geminiModel === 'string' && geminiModel.trim()) {
    doc.gemini_model = normalizeGeminiModel(geminiModel);
  }
  if (typeof groqModel === 'string' && groqModel.trim()) {
    doc.groq_model = groqModel.trim();
  }
  if (typeof openaiModel === 'string' && openaiModel.trim()) {
    doc.openai_model = openaiModel.trim();
  }

  if (clearGeminiKey) {
    doc.gemini_api_key_encrypted = '';
  } else if (typeof geminiApiKey === 'string' && geminiApiKey.trim()) {
    doc.gemini_api_key_encrypted = encryptSecret(geminiApiKey.trim());
  }

  if (clearGroqKey) {
    doc.groq_api_key_encrypted = '';
  } else if (typeof groqApiKey === 'string' && groqApiKey.trim()) {
    doc.groq_api_key_encrypted = encryptSecret(groqApiKey.trim());
  }

  if (clearOpenaiKey) {
    doc.openai_api_key_encrypted = '';
  } else if (typeof openaiApiKey === 'string' && openaiApiKey.trim()) {
    doc.openai_api_key_encrypted = encryptSecret(openaiApiKey.trim());
  }

  if (userId) {
    doc.updated_by = userId;
  }

  await doc.save();
  return getPublicAISettings();
}

module.exports = {
  encryptSecret,
  decryptSecret,
  maskKey,
  getEffectiveAIConfig,
  getPublicAISettings,
  saveAISettings
};
