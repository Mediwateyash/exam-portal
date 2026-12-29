const crypto = require('crypto');
const AppSetting = require('../models/AppSetting');
const { JWT_SECRET } = require('../middleware/auth');

const SETTING_KEY = 'ai_config';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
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
  const dbOpenaiKey = decryptSecret(doc?.openai_api_key_encrypted);

  const envGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const envOpenaiKey = (process.env.OPENAI_API_KEY || '').trim();

  const geminiKey = dbGeminiKey || envGeminiKey;
  const openaiKey = dbOpenaiKey || envOpenaiKey;

  const geminiModel = normalizeGeminiModel(doc?.gemini_model || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);
  const openaiModel = (doc?.openai_model || process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
  const preferred = doc?.provider || 'gemini';

  if (preferred === 'openai' && openaiKey) {
    return {
      configured: true,
      provider: 'openai',
      apiKey: openaiKey,
      model: openaiModel,
      source: dbOpenaiKey ? 'settings' : 'env'
    };
  }

  if (geminiKey) {
    return {
      configured: true,
      provider: 'gemini',
      apiKey: geminiKey,
      model: geminiModel,
      source: dbGeminiKey ? 'settings' : 'env'
    };
  }

  if (openaiKey) {
    return {
      configured: true,
      provider: 'openai',
      apiKey: openaiKey,
      model: openaiModel,
      source: dbOpenaiKey ? 'settings' : 'env'
    };
  }

  return {
    configured: false,
    provider: preferred,
    apiKey: '',
    model: preferred === 'openai' ? openaiModel : geminiModel,
    source: null
  };
}

/**
 * Returns masked settings safe to send to the admin UI (never exposes raw API keys).
 */
async function getPublicAISettings() {
  const doc = await getRawSettingsDoc();
  const dbGeminiKey = decryptSecret(doc?.gemini_api_key_encrypted);
  const dbOpenaiKey = decryptSecret(doc?.openai_api_key_encrypted);
  const envGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const envOpenaiKey = (process.env.OPENAI_API_KEY || '').trim();

  const effective = await getEffectiveAIConfig();

  return {
    provider: doc?.provider || (envOpenaiKey && !envGeminiKey ? 'openai' : 'gemini'),
    geminiModel: normalizeGeminiModel(doc?.gemini_model || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL),
    openaiModel: doc?.openai_model || process.env.OPENAI_MODEL || 'gpt-4o-mini',
    hasGeminiKey: Boolean(dbGeminiKey || envGeminiKey),
    geminiKeySource: dbGeminiKey ? 'settings' : (envGeminiKey ? 'env' : null),
    geminiKeyMasked: maskKey(dbGeminiKey || envGeminiKey),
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
  openaiApiKey,
  openaiModel,
  clearGeminiKey = false,
  clearOpenaiKey = false,
  userId = null
}) {
  const existing = await AppSetting.findOne({ key: SETTING_KEY });
  const doc = existing || new AppSetting({ key: SETTING_KEY });

  if (provider === 'gemini' || provider === 'openai') {
    doc.provider = provider;
  }

  if (typeof geminiModel === 'string' && geminiModel.trim()) {
    doc.gemini_model = normalizeGeminiModel(geminiModel);
  }
  if (typeof openaiModel === 'string' && openaiModel.trim()) {
    doc.openai_model = openaiModel.trim();
  }

  if (clearGeminiKey) {
    doc.gemini_api_key_encrypted = '';
  } else if (typeof geminiApiKey === 'string' && geminiApiKey.trim()) {
    doc.gemini_api_key_encrypted = encryptSecret(geminiApiKey.trim());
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
