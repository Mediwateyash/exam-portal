const mongoose = require('mongoose');

const AppSettingSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    default: 'ai_config'
  },
  provider: {
    type: String,
    enum: ['gemini', 'groq', 'openai'],
    default: 'gemini'
  },
  gemini_api_key_encrypted: {
    type: String,
    default: ''
  },
  gemini_model: {
    type: String,
    default: 'gemini-3.5-flash-lite'
  },
  groq_api_key_encrypted: {
    type: String,
    default: ''
  },
  groq_model: {
    type: String,
    default: 'openai/gpt-oss-120b'
  },
  openai_api_key_encrypted: {
    type: String,
    default: ''
  },
  openai_model: {
    type: String,
    default: 'gpt-4o-mini'
  },
  updated_by: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
});

module.exports = mongoose.model('AppSetting', AppSettingSchema);
