const express = require('express');
const router = express.Router();
const Module = require('../models/Module');
const Question = require('../models/Question');
const { requireAdmin } = require('../middleware/auth');
const {
  getAIStatus,
  generateModuleDescription,
  generateQuestionsFromNotes,
  testAIConnection
} = require('../services/aiGenerator');
const { getPublicAISettings, saveAISettings } = require('../services/aiConfigStore');

// Check whether an AI provider key is configured
router.get('/status', requireAdmin, async (req, res) => {
  try {
    return res.json(await getAIStatus());
  } catch (err) {
    return res.status(500).json({ error: 'Failed to check AI status.' });
  }
});

// Get masked AI settings (never exposes raw API keys)
router.get('/settings', requireAdmin, async (req, res) => {
  try {
    const settings = await getPublicAISettings();
    return res.json(settings);
  } catch (err) {
    console.error('Get AI settings error:', err);
    return res.status(500).json({ error: 'Failed to load AI settings.' });
  }
});

// Save or update AI settings (persisted encrypted in MongoDB)
router.put('/settings', requireAdmin, async (req, res) => {
  try {
    const {
      provider,
      geminiApiKey,
      geminiModel,
      groqApiKey,
      groqModel,
      openaiApiKey,
      openaiModel,
      clearGeminiKey,
      clearGroqKey,
      clearOpenaiKey
    } = req.body;

    const settings = await saveAISettings({
      provider,
      geminiApiKey,
      geminiModel,
      groqApiKey,
      groqModel,
      openaiApiKey,
      openaiModel,
      clearGeminiKey: Boolean(clearGeminiKey),
      clearGroqKey: Boolean(clearGroqKey),
      clearOpenaiKey: Boolean(clearOpenaiKey),
      userId: req.user?.id || null
    });

    return res.json({
      message: 'AI settings saved successfully!',
      settings
    });
  } catch (err) {
    console.error('Save AI settings error:', err);
    return res.status(500).json({ error: err.message || 'Failed to save AI settings.' });
  }
});

// Test AI connection using supplied key or currently saved key
router.post('/test', requireAdmin, async (req, res) => {
  try {
    const { provider, apiKey, model } = req.body || {};
    const result = await testAIConnection({ provider, apiKey, model });
    const providerLabel = result.provider === 'gemini'
      ? 'Gemini'
      : (result.provider === 'groq' ? 'Groq' : 'OpenAI');
    return res.json({
      ...result,
      message: `Connected to ${providerLabel} (${result.model}) successfully!`
    });
  } catch (err) {
    console.error('Test AI connection error:', err);
    return res.status(400).json({ error: err.message || 'Connection test failed.' });
  }
});

// Generate a concise module description from title (and optional exam title / notes)
router.post('/generate-description', requireAdmin, async (req, res) => {
  try {
    const { moduleTitle, examTitle, notesText, file } = req.body;
    const result = await generateModuleDescription({ moduleTitle, examTitle, notesText, file });
    return res.json(result);
  } catch (err) {
    console.error('Generate description error:', err);
    return res.status(400).json({ error: err.message || 'Failed to generate description.' });
  }
});

// Generate questions from uploaded/pasted notes using requested counts per type
router.post('/generate-questions', requireAdmin, async (req, res) => {
  try {
    const {
      moduleId,
      moduleTitle,
      notesText,
      file,
      counts,
      marks,
      wordLimit,
      difficulty,
      saveToModule = false
    } = req.body;

    let resolvedTitle = moduleTitle;
    let targetModule = null;

    if (moduleId) {
      targetModule = await Module.findById(moduleId);
      if (!targetModule) {
        return res.status(404).json({ error: 'Target module not found.' });
      }
      if (!resolvedTitle) resolvedTitle = targetModule.title;
    }

    const result = await generateQuestionsFromNotes({
      moduleTitle: resolvedTitle || 'Untitled Module',
      notesText,
      file,
      counts,
      marks,
      wordLimit,
      difficulty
    });

    if (!result.aiConfigured) {
      return res.json(result);
    }

    if (saveToModule && targetModule && result.questions?.length > 0) {
      const docs = result.questions.map(q => ({
        module_id: targetModule._id,
        type: q.type,
        question: q.question,
        marks: q.marks,
        word_limit: q.type === 'theory' ? q.wordLimit : null,
        options: q.type === 'mcq' ? q.options : [],
        correct_answer: q.type === 'mcq' ? q.correctAnswer : null,
        coding_details: q.type === 'coding' ? {
          inputDescription: q.inputDescription || '',
          outputDescription: q.outputDescription || '',
          constraints: q.constraints || '',
          sampleInput: q.sampleInput || '',
          sampleOutput: q.sampleOutput || ''
        } : { inputDescription: '', outputDescription: '', constraints: '', sampleInput: '', sampleOutput: '' }
      }));

      const inserted = await Question.insertMany(docs);
      return res.status(201).json({
        ...result,
        saved: true,
        savedCount: inserted.length,
        message: `Generated and saved ${inserted.length} questions to "${targetModule.title}".`
      });
    }

    return res.json({
      ...result,
      saved: false,
      message: `Generated ${result.questions.length} questions ready for review.`
    });
  } catch (err) {
    console.error('Generate questions error:', err);
    return res.status(400).json({ error: err.message || 'Failed to generate questions.' });
  }
});

module.exports = router;
