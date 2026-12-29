const zlib = require('zlib');
const { validateQuestion } = require('../utils/questionValidator');
const { getEffectiveAIConfig } = require('./aiConfigStore');

const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.csv', '.json', '.js', '.py', '.java', '.cpp', '.c', '.sql', '.html', '.css']);
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

async function getAIStatus() {
  const cfg = await getEffectiveAIConfig();
  return {
    configured: cfg.configured,
    provider: cfg.configured ? cfg.provider : null,
    model: cfg.configured ? cfg.model : null,
    source: cfg.source
  };
}

function getExtension(fileName = '') {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Extract plain text from a .docx buffer using built-in zlib (no external packages).
 */
function extractTextFromDocx(buffer) {
  // Locate End of Central Directory record (signature 0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid DOCX archive (missing central directory).');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      break;
    }
    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    const entryName = buffer.toString('utf8', cursor + 46, cursor + 46 + fileNameLen);

    if (entryName === 'word/document.xml') {
      const localFileNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localFileNameLen + localExtraLen;
      const compressed = buffer.subarray(dataStart, dataStart + compressedSize);

      let xmlBuffer;
      if (compressionMethod === 0) {
        xmlBuffer = compressed;
      } else if (compressionMethod === 8) {
        xmlBuffer = zlib.inflateRawSync(compressed);
      } else {
        throw new Error(`Unsupported DOCX compression method: ${compressionMethod}`);
      }

      const xml = xmlBuffer.toString('utf8');
      const withBreaks = xml
        .replace(/<\/w:p>/g, '\n')
        .replace(/<w:br[^>]*\/>/g, '\n')
        .replace(/<w:tab[^>]*\/>/g, '\t')
        .replace(/<[^>]+>/g, '');

      return decodeXmlEntities(withBreaks).replace(/\n{3,}/g, '\n\n').trim();
    }

    cursor += 46 + fileNameLen + extraLen + commentLen;
  }

  throw new Error('Could not find document text inside the DOCX file.');
}

function unescapePdfString(str) {
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\b/g, '\b')
    .replace(/\\f/g, '\f')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function extractTextFromPdfStreamText(content) {
  const chunks = [];
  const btBlocks = content.match(/BT[\s\S]*?ET/g) || [];
  for (const block of btBlocks) {
    // Match (text) Tj or [(t1) -20 (t2)] TJ
    const tjMatches = block.matchAll(/\((?:\\.|[^\\)])*\)\s*Tj/g);
    for (const m of tjMatches) {
      const inner = m[0].slice(1, m[0].lastIndexOf(')'));
      chunks.push(unescapePdfString(inner));
    }
    const tjArrays = block.matchAll(/\[([\s\S]*?)\]\s*TJ/g);
    for (const arr of tjArrays) {
      const parts = arr[1].matchAll(/\((?:\\.|[^\\)])*\)|(-?\d+(?:\.\d+)?)/g);
      let line = '';
      for (const p of parts) {
        if (p[0].startsWith('(')) {
          line += unescapePdfString(p[0].slice(1, -1));
        } else {
          const kern = parseFloat(p[1]);
          if (kern < -180) line += ' ';
        }
      }
      if (line.trim()) chunks.push(line);
    }
    chunks.push('\n');
  }
  return chunks.join(' ');
}

/**
 * Lightweight built-in PDF text extractor for text-based PDFs (zero npm dependencies).
 * For scanned/image-only PDFs, returns empty string so caller can fall back to Gemini vision.
 */
function extractTextFromPdf(buffer) {
  const raw = buffer.toString('latin1');
  const texts = [];
  let cursor = 0;

  while (cursor < raw.length) {
    const streamIdx = raw.indexOf('stream', cursor);
    if (streamIdx === -1) break;

    const headerStart = Math.max(0, streamIdx - 300);
    const dictSlice = raw.slice(headerStart, streamIdx);
    let dataStart = streamIdx + 6;
    if (raw[dataStart] === '\r' && raw[dataStart + 1] === '\n') dataStart += 2;
    else if (raw[dataStart] === '\n' || raw[dataStart] === '\r') dataStart += 1;

    const endIdx = raw.indexOf('endstream', dataStart);
    if (endIdx === -1) break;

    cursor = endIdx + 9;
    let streamBytes = buffer.subarray(dataStart, endIdx);
    // Trim trailing CRLF/LF before endstream
    while (streamBytes.length > 0 && (streamBytes[streamBytes.length - 1] === 0x0a || streamBytes[streamBytes.length - 1] === 0x0d)) {
      streamBytes = streamBytes.subarray(0, streamBytes.length - 1);
    }

    let decoded = null;
    if (/\/FlateDecode\b/.test(dictSlice)) {
      try {
        decoded = zlib.inflateSync(streamBytes).toString('latin1');
      } catch {
        try {
          decoded = zlib.inflateRawSync(streamBytes).toString('latin1');
        } catch {
          decoded = null;
        }
      }
    } else if (!/\/Image\b|\/DCTDecode\b|\/JPXDecode\b/.test(dictSlice)) {
      decoded = streamBytes.toString('latin1');
    }

    if (decoded && decoded.includes('BT')) {
      const piece = extractTextFromPdfStreamText(decoded).trim();
      if (piece) texts.push(piece);
    }
  }

  return texts
    .join('\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Normalizes pasted notes text and/or an uploaded file into text or multimodal inline data.
 */
function extractNotesPayload({ notesText = '', file = null } = {}) {
  const cleanText = typeof notesText === 'string' ? notesText.trim() : '';
  let extractedText = cleanText;
  let inlinePart = null;
  let fileLabel = null;
  let pdfExtractedText = '';

  if (file && file.contentBase64) {
    const fileName = file.fileName || 'notes';
    fileLabel = fileName;
    const ext = getExtension(fileName);
    const mimeType = (file.mimeType || '').toLowerCase();
    const base64 = file.contentBase64.includes(',')
      ? file.contentBase64.split(',').pop()
      : file.contentBase64;
    const buffer = Buffer.from(base64, 'base64');

    if (ext === '.docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const docxText = extractTextFromDocx(buffer);
      extractedText = [cleanText, docxText].filter(Boolean).join('\n\n');
    } else if (TEXT_EXTENSIONS.has(ext) || mimeType.startsWith('text/')) {
      const decoded = buffer.toString('utf8').trim();
      extractedText = [cleanText, decoded].filter(Boolean).join('\n\n');
    } else if (ext === '.pdf' || mimeType === 'application/pdf') {
      inlinePart = { mimeType: 'application/pdf', data: base64 };
      try {
        pdfExtractedText = extractTextFromPdf(buffer);
      } catch {
        pdfExtractedText = '';
      }
      if (pdfExtractedText.length >= 25) {
        extractedText = [cleanText, pdfExtractedText].filter(Boolean).join('\n\n');
      }
    } else if (IMAGE_MIME_TYPES.has(mimeType) || ['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      const normalizedMime = mimeType === 'image/jpg' || ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : mimeType || `image/${ext.replace('.', '')}`;
      inlinePart = { mimeType: normalizedMime, data: base64 };
    } else {
      throw new Error(`Unsupported file type "${fileName}". Upload TXT, MD, PDF, DOCX, CSV, JSON, or an image (PNG/JPG/WEBP).`);
    }
  }

  return { text: extractedText, inlinePart, fileLabel, hasPdfText: pdfExtractedText.length >= 25 };
}

/**
 * Smart deterministic description generator when no AI API key is configured.
 */
function buildFallbackDescription({ moduleTitle, examTitle, notesText }) {
  const cleanTitle = (moduleTitle || 'this module').trim();
  const examContext = examTitle ? ` as part of ${examTitle.trim()}` : '';

  // Try to pull a few meaningful lines/headings from notes if available
  const keywords = [];
  if (notesText) {
    const lines = notesText
      .split(/\r?\n/)
      .map(l => l.replace(/^[#*\-\d.)\s]+/, '').trim())
      .filter(l => l.length >= 4 && l.length <= 60);
    for (const line of lines) {
      if (!line.toLowerCase().includes(cleanTitle.toLowerCase()) && keywords.length < 4) {
        keywords.push(line.replace(/[:.]+$/, ''));
      }
    }
  }

  if (keywords.length > 0) {
    return `Covers ${cleanTitle}${examContext}, focusing on key concepts including ${keywords.join(', ')}. Assesses conceptual understanding and practical application.`;
  }

  return `Covers core concepts, fundamental principles, and practical applications of ${cleanTitle}${examContext}. Designed to evaluate student comprehension and problem-solving skills.`;
}

function buildQuestionsPrompt({
  moduleTitle,
  counts,
  marks,
  wordLimit,
  difficulty,
  notesText,
  hasInlineFile = false
}) {
  const mcqCount = Math.max(0, parseInt(counts?.mcq || 0, 10) || 0);
  const theoryCount = Math.max(0, parseInt(counts?.theory || 0, 10) || 0);
  const codingCount = Math.max(0, parseInt(counts?.coding || 0, 10) || 0);

  const mcqMarks = Math.max(1, parseInt(marks?.mcq || 2, 10) || 2);
  const theoryMarks = Math.max(1, parseInt(marks?.theory || 10, 10) || 10);
  const codingMarks = Math.max(1, parseInt(marks?.coding || 15, 10) || 15);
  const safeWordLimit = Math.max(20, parseInt(wordLimit || 150, 10) || 150);
  const safeDifficulty = difficulty || 'Mixed';

  const typeLines = [];
  if (mcqCount > 0) typeLines.push(`- MCQ questions: ${mcqCount} (marks: ${mcqMarks} each)`);
  if (theoryCount > 0) typeLines.push(`- Theory questions: ${theoryCount} (marks: ${theoryMarks} each, wordLimit: ${safeWordLimit})`);
  if (codingCount > 0) typeLines.push(`- Coding questions: ${codingCount} (marks: ${codingMarks} each)`);

  const omittedTypes = [];
  if (mcqCount === 0) omittedTypes.push('mcq');
  if (theoryCount === 0) omittedTypes.push('theory');
  if (codingCount === 0) omittedTypes.push('coding');

  const notesSection = hasInlineFile
    ? (notesText
      ? `Use the attached notes file AND these additional notes:\n\n${notesText}`
      : 'Use the attached notes file strictly as your source material.')
    : `### My Notes\n${notesText || '[Paste your notes here]'}`;

  return `You are an expert exam question generator for the ExamDesk online examination portal.
Generate exam questions strictly based ONLY on the provided notes/material.

### Exam Requirements
- Module Title: ${moduleTitle || 'Untitled Module'}
- Difficulty Level: ${safeDifficulty}
${typeLines.join('\n')}
${omittedTypes.length > 0 ? `\nDo NOT include any questions of type: ${omittedTypes.join(', ')}.` : ''}

### Strict Output Format (valid raw JSON ONLY)
Output ONLY a single valid JSON object with no markdown prose, no comments, and no trailing commas:
{
  "module": {
    "title": "${(moduleTitle || 'Untitled Module').replace(/"/g, '\\"')}",
    "questions": [
      {
        "type": "mcq",
        "question": "Clear single-choice question text",
        "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
        "correctAnswer": "Exact text matching ONE item from options",
        "marks": ${mcqMarks}
      },
      {
        "type": "theory",
        "question": "Clear descriptive question text",
        "wordLimit": ${safeWordLimit},
        "marks": ${theoryMarks}
      },
      {
        "type": "coding",
        "question": "Clear problem statement",
        "inputDescription": "Expected input format",
        "outputDescription": "Expected output format",
        "constraints": "Input constraints",
        "sampleInput": "Example input",
        "sampleOutput": "Example output",
        "marks": ${codingMarks}
      }
    ]
  }
}

### Strict Validation Rules
1. Exact total counts MUST match: ${mcqCount} mcq, ${theoryCount} theory, ${codingCount} coding.
2. "type" must be lowercase: "mcq", "theory", or "coding".
3. For "mcq": provide exactly 4 unique non-empty strings in "options" WITHOUT "A) / B) / C) / D)" prefixes. "correctAnswer" MUST exactly match one string inside "options". Vary which option is correct.
4. For "theory": "wordLimit" must be a positive integer (${safeWordLimit}).
5. For "coding": keep "inputDescription", "outputDescription", "constraints", "sampleInput", and "sampleOutput" as flat top-level keys (NOT nested inside "coding_details"). Fill all 5 with non-empty strings.
6. "marks" must be a positive integer.
7. Properly escape quotes and newlines so the output parses with JSON.parse().

${notesSection}`;
}

const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'];

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isRetryableGeminiError(status, message = '') {
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  const lower = String(message).toLowerCase();
  return (
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('unavailable') ||
    lower.includes('try again') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  );
}

function isModelUnavailableError(status, message = '') {
  if (status === 404) return true;
  const lower = String(message).toLowerCase();
  return (
    lower.includes('no longer available') ||
    lower.includes('not found') ||
    lower.includes('deprecated')
  );
}

async function callSingleGeminiModel({ apiKey, model, parts, jsonMode }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts }],
    ...(jsonMode ? { generationConfig: { responseMimeType: 'application/json' } } : {})
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(body)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = data?.error?.message || `Gemini API failed with status ${response.status}`;
    const err = new Error(msg);
    err.status = response.status;
    throw err;
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map(p => p.text || '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini API returned an empty response.');
  }

  return text;
}

async function callGemini({ apiKey, model = 'gemini-3.5-flash-lite', prompt, inlinePart = null, jsonMode = false }) {
  const resolvedKey = (apiKey || process.env.GEMINI_API_KEY || '').trim();
  const primaryModel = (model || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();

  const parts = [{ text: prompt }];
  if (inlinePart) {
    parts.push({
      inline_data: {
        mime_type: inlinePart.mimeType,
        data: inlinePart.data
      }
    });
  }

  // Try the selected model first, then fall back to other active Gemini models on temporary spikes
  const candidateModels = [
    primaryModel,
    ...GEMINI_FALLBACK_MODELS.filter(m => m !== primaryModel)
  ];

  let lastError = null;
  const attemptSummaries = [];

  for (let i = 0; i < candidateModels.length; i++) {
    const candidate = candidateModels[i];
    const maxAttempts = i === 0 ? 2 : 1; // retry primary once after brief delay

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await callSingleGeminiModel({
          apiKey: resolvedKey,
          model: candidate,
          parts,
          jsonMode
        });
      } catch (err) {
        lastError = err;
        const retryable = isRetryableGeminiError(err.status, err.message);
        const modelGone = isModelUnavailableError(err.status, err.message);

        if (!retryable && !modelGone) {
          // Real error (e.g. invalid API key, bad request) — fail immediately
          throw err;
        }

        attemptSummaries.push(`${candidate} (${err.status || 'err'})`);
        console.warn(`Gemini model "${candidate}" attempt ${attempt} failed (${err.status || 'err'}): ${err.message}`);

        if (retryable && attempt < maxAttempts) {
          await sleep(1200);
        }
      }
    }
  }

  const detail = attemptSummaries.length > 0 ? ` Tried: ${attemptSummaries.join(', ')}.` : '';
  const summaryErr = new Error(
    `All Gemini models are currently overloaded or unavailable.${detail} Google's free tier is congested right now — add a free Groq API key in Admin → Settings for instant, reliable generation.`
  );
  summaryErr.status = lastError?.status || 503;
  throw summaryErr;
}

async function callOpenAICompatible({ url, providerName, apiKey, model, prompt, jsonMode = false }) {
  const body = {
    model,
    messages: [{ role: 'user', content: prompt }],
    temperature: jsonMode ? 0.35 : 0.6,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(body)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = data?.error?.message || `${providerName} API failed with status ${response.status}`;
    const err = new Error(msg);
    err.status = response.status;
    throw err;
  }

  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error(`${providerName} API returned an empty response.`);
  }
  return text;
}

async function callGroq({ apiKey, model = 'openai/gpt-oss-120b', prompt, jsonMode = false }) {
  const resolvedKey = (apiKey || process.env.GROQ_API_KEY || '').trim();
  const resolvedModel = (model || process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim();
  return callOpenAICompatible({
    url: 'https://api.groq.com/openai/v1/chat/completions',
    providerName: 'Groq',
    apiKey: resolvedKey,
    model: resolvedModel,
    prompt,
    jsonMode
  });
}

async function callOpenAI({ apiKey, model = 'gpt-4o-mini', prompt, jsonMode = false }) {
  const resolvedKey = (apiKey || process.env.OPENAI_API_KEY || '').trim();
  const resolvedModel = (model || process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
  return callOpenAICompatible({
    url: 'https://api.openai.com/v1/chat/completions',
    providerName: 'OpenAI',
    apiKey: resolvedKey,
    model: resolvedModel,
    prompt,
    jsonMode
  });
}

async function invokeProvider({ cfg, prompt, inlinePart = null, jsonMode = false }) {
  if (cfg.provider === 'gemini') {
    return callGemini({ apiKey: cfg.apiKey, model: cfg.model, prompt, inlinePart, jsonMode });
  }
  if (cfg.provider === 'groq') {
    return callGroq({ apiKey: cfg.apiKey, model: cfg.model, prompt, jsonMode });
  }
  return callOpenAI({ apiKey: cfg.apiKey, model: cfg.model, prompt, jsonMode });
}

function stripJsonFences(rawText) {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function normalizeQuestion(q, defaultMarks, defaultWordLimit) {
  if (!q || typeof q !== 'object') return q;
  const type = String(q.type || '').toLowerCase().trim();
  const base = {
    type,
    question: typeof q.question === 'string' ? q.question.trim() : '',
    marks: Math.max(1, parseInt(q.marks || defaultMarks[type] || 1, 10) || 1)
  };

  if (type === 'theory') {
    base.wordLimit = Math.max(20, parseInt(q.wordLimit || q.word_limit || defaultWordLimit || 150, 10) || 150);
  } else if (type === 'mcq') {
    base.options = Array.isArray(q.options) ? q.options.map(o => String(o).trim()).filter(Boolean) : [];
    const ans = q.correctAnswer ?? q.correct_answer ?? '';
    base.correctAnswer = String(ans).trim();
  } else if (type === 'coding') {
    const nested = q.codingDetails || q.coding_details || {};
    base.inputDescription = String(q.inputDescription ?? nested.inputDescription ?? '').trim();
    base.outputDescription = String(q.outputDescription ?? nested.outputDescription ?? '').trim();
    base.constraints = String(q.constraints ?? nested.constraints ?? '').trim();
    base.sampleInput = String(q.sampleInput ?? nested.sampleInput ?? '').trim();
    base.sampleOutput = String(q.sampleOutput ?? nested.sampleOutput ?? '').trim();
  }

  return base;
}

async function generateModuleDescription({ moduleTitle, examTitle = '', notesText = '', file = null }) {
  if (!moduleTitle || !moduleTitle.trim()) {
    throw new Error('Please enter a module title first.');
  }

  const status = await getEffectiveAIConfig();
  let extracted = { text: notesText || '', inlinePart: null };
  if (file || notesText) {
    try {
      extracted = extractNotesPayload({ notesText, file });
    } catch {
      extracted = { text: notesText || '', inlinePart: null };
    }
  }

  if (!status.configured) {
    return {
      description: buildFallbackDescription({ moduleTitle, examTitle, notesText: extracted.text }),
      source: 'template',
      aiConfigured: false
    };
  }

  const prompt = `Write a concise, clear 1-2 sentence academic description for an exam module.
- Exam Title: ${examTitle || 'Online Examination'}
- Module Title: ${moduleTitle.trim()}
${extracted.text ? `- Notes excerpt:\n${extracted.text.slice(0, 2500)}` : ''}

Rules:
- Plain text only (no quotes, no markdown, no bullet points).
- Maximum 40 words.
- Clearly summarize the key topics and skills assessed.`;

  try {
    const description = await invokeProvider({
      cfg: status,
      prompt,
      inlinePart: extracted.inlinePart,
      jsonMode: false
    });

    return {
      description: description.replace(/^["']|["']$/g, '').trim(),
      source: 'ai',
      provider: status.provider,
      aiConfigured: true
    };
  } catch (err) {
    console.warn('AI description fallback:', err.message);
    return {
      description: buildFallbackDescription({ moduleTitle, examTitle, notesText: extracted.text }),
      source: 'template',
      aiConfigured: true,
      warning: err.message
    };
  }
}

async function generateQuestionsFromNotes({
  moduleTitle,
  notesText = '',
  file = null,
  counts = {},
  marks = {},
  wordLimit = 150,
  difficulty = 'Mixed'
}) {
  const mcqCount = Math.max(0, parseInt(counts.mcq || 0, 10) || 0);
  const theoryCount = Math.max(0, parseInt(counts.theory || 0, 10) || 0);
  const codingCount = Math.max(0, parseInt(counts.coding || 0, 10) || 0);

  if (mcqCount + theoryCount + codingCount === 0) {
    throw new Error('Please request at least 1 question (MCQ, Theory, or Coding).');
  }

  const extracted = extractNotesPayload({ notesText, file });
  if (!extracted.text && !extracted.inlinePart) {
    throw new Error('Please upload a notes file or paste your notes text first.');
  }

  const prompt = buildQuestionsPrompt({
    moduleTitle,
    counts: { mcq: mcqCount, theory: theoryCount, coding: codingCount },
    marks,
    wordLimit,
    difficulty,
    notesText: extracted.text,
    hasInlineFile: Boolean(extracted.inlinePart)
  });

  const status = await getEffectiveAIConfig();
  if (!status.configured) {
    return {
      aiConfigured: false,
      provider: null,
      prompt,
      extractedTextPreview: extracted.text ? extracted.text.slice(0, 400) : null,
      fileLabel: extracted.fileLabel,
      hasInlineFile: Boolean(extracted.inlinePart),
      message: 'No AI API key is configured yet. Open Admin Settings to paste your Groq (Free & Fast) or Gemini API key for 1-click generation, or copy the prompt below.'
    };
  }

  // Build ordered list of providers to try (active + configured backups)
  const providerChain = [status, ...(status.backups || [])];
  let rawResponse = null;
  let usedCfg = status;
  let lastProviderErr = null;

  for (const cfg of providerChain) {
    const isTextOnlyProvider = cfg.provider === 'groq' || cfg.provider === 'openai';
    const isImageOnly = extracted.inlinePart && extracted.inlinePart.mimeType.startsWith('image/');

    if (isTextOnlyProvider && (isImageOnly || (extracted.inlinePart && !extracted.text))) {
      // Cannot send raw image / scanned PDF without text to Groq/OpenAI
      if (providerChain.length === 1) {
        return {
          aiConfigured: false,
          provider: cfg.provider,
          prompt,
          fileLabel: extracted.fileLabel,
          hasInlineFile: true,
          message: isImageOnly
            ? 'Image notes require a Gemini API key. For Groq/OpenAI, please upload a PDF, DOCX, TXT, or MD file or paste the notes text.'
            : 'This PDF appears to be scanned/image-only (no selectable text found). Use a Gemini API key or paste the notes text.'
        };
      }
      continue;
    }

    const promptForProvider = cfg.provider === 'gemini'
      ? prompt
      : buildQuestionsPrompt({
        moduleTitle,
        counts: { mcq: mcqCount, theory: theoryCount, coding: codingCount },
        marks,
        wordLimit,
        difficulty,
        notesText: extracted.text.slice(0, 24000),
        hasInlineFile: false
      });

    try {
      rawResponse = await invokeProvider({
        cfg,
        prompt: promptForProvider,
        inlinePart: cfg.provider === 'gemini' ? extracted.inlinePart : null,
        jsonMode: true
      });
      usedCfg = cfg;
      break;
    } catch (err) {
      lastProviderErr = err;
      const shouldTryBackup = isRetryableGeminiError(err.status, err.message) || isModelUnavailableError(err.status, err.message);
      if (!shouldTryBackup) {
        throw err;
      }
      console.warn(`Provider "${cfg.provider}" failed, trying backup if available:`, err.message);
    }
  }

  if (!rawResponse) {
    throw lastProviderErr || new Error('All configured AI providers are temporarily unavailable. Please try again in a moment.');
  }

  let parsed;
  try {
    parsed = JSON.parse(stripJsonFences(rawResponse));
  } catch (err) {
    throw new Error(`AI returned invalid JSON: ${err.message}`);
  }

  const rawList = parsed?.module?.questions || parsed?.questions || (Array.isArray(parsed) ? parsed : []);
  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error('AI returned 0 questions. Please try again with more detailed notes.');
  }

  const defaultMarks = {
    mcq: Math.max(1, parseInt(marks.mcq || 2, 10) || 2),
    theory: Math.max(1, parseInt(marks.theory || 10, 10) || 10),
    coding: Math.max(1, parseInt(marks.coding || 15, 10) || 15)
  };

  const normalized = rawList.map(q => normalizeQuestion(q, defaultMarks, wordLimit));
  const validQuestions = [];
  const validationWarnings = [];

  normalized.forEach((q, idx) => {
    const errs = validateQuestion(q, idx);
    if (errs.length === 0) {
      validQuestions.push(q);
    } else {
      validationWarnings.push(...errs);
    }
  });

  if (validQuestions.length === 0) {
    throw new Error(`Generated questions failed validation: ${validationWarnings.join(' | ')}`);
  }

  const summary = {
    total: validQuestions.length,
    mcq: validQuestions.filter(q => q.type === 'mcq').length,
    theory: validQuestions.filter(q => q.type === 'theory').length,
    coding: validQuestions.filter(q => q.type === 'coding').length,
    totalMarks: validQuestions.reduce((sum, q) => sum + q.marks, 0)
  };

  const formattedJson = JSON.stringify({
    module: {
      title: moduleTitle || 'Generated Module',
      questions: validQuestions
    }
  }, null, 2);

  return {
    aiConfigured: true,
    provider: usedCfg.provider,
    model: usedCfg.model,
    questions: validQuestions,
    summary,
    rawJson: formattedJson,
    warnings: validationWarnings
  };
}

async function testAIConnection({ provider, apiKey, model } = {}) {
  const effective = await getEffectiveAIConfig();
  const targetProvider = provider || effective.provider || 'gemini';
  let fallbackSavedKey = '';
  if (effective.provider === targetProvider) {
    fallbackSavedKey = effective.apiKey;
  } else {
    const match = (effective.backups || []).find(b => b.provider === targetProvider);
    if (match) fallbackSavedKey = match.apiKey;
  }
  const targetKey = (apiKey && apiKey.trim()) ? apiKey.trim() : fallbackSavedKey;
  const defaultModel = targetProvider === 'openai'
    ? 'gpt-4o-mini'
    : (targetProvider === 'groq' ? 'openai/gpt-oss-120b' : 'gemini-3.5-flash-lite');
  const targetModel = (model && model.trim()) ? model.trim() : defaultModel;

  if (!targetKey) {
    const label = targetProvider === 'gemini' ? 'Gemini' : (targetProvider === 'groq' ? 'Groq' : 'OpenAI');
    throw new Error(`No ${label} API key provided or saved yet.`);
  }

  const reply = await invokeProvider({
    cfg: { provider: targetProvider, apiKey: targetKey, model: targetModel },
    prompt: 'Reply with only the word OK.',
    jsonMode: false
  });

  return {
    success: true,
    provider: targetProvider,
    model: targetModel,
    reply: reply.slice(0, 60)
  };
}

module.exports = {
  getAIStatus,
  generateModuleDescription,
  generateQuestionsFromNotes,
  testAIConnection
};
