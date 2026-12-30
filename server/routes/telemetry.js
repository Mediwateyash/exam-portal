const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Exam = require('../models/Exam');
const Module = require('../models/Module');
const Question = require('../models/Question');
const ExamSubmission = require('../models/ExamSubmission');
const TelemetryLog = require('../models/TelemetryLog');
const { requireAuth, requireStudent, requireAdmin } = require('../middleware/auth');
const telegramBot = require('../services/telegramBot');

// 1. Record Live Student Telemetry Event (Answer Click, Time Spent, Question View)
router.post('/event', requireStudent, async (req, res) => {
  try {
    const studentId = req.user.id;
    const {
      examId,
      moduleId,
      questionId,
      eventType,
      selectedAnswer,
      previousAnswer,
      timeSpentSeconds,
      totalElapsedSeconds,
      wordCount,
      details
    } = req.body;

    const student = await User.findById(studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    let exam = null;
    if (examId) {
      exam = await Exam.findById(examId).lean();
    }

    let question = null;
    if (questionId) {
      question = await Question.findById(questionId).lean();
    }

    let targetModule = null;
    if (moduleId) {
      targetModule = await Module.findById(moduleId).lean();
    } else if (question && question.module_id) {
      targetModule = await Module.findById(question.module_id).lean();
    }

    const location = req.body.location || student.last_location || null;

    // Save Telemetry Log to MongoDB
    await TelemetryLog.create({
      student_id: student._id,
      exam_id: exam ? exam._id : null,
      module_id: targetModule ? targetModule._id : null,
      question_id: question ? question._id : null,
      event_type: eventType || 'answer_select',
      time_spent_seconds: Number(timeSpentSeconds) || 0,
      details: {
        selectedAnswer: selectedAnswer !== undefined ? String(selectedAnswer).substring(0, 500) : '',
        previousAnswer: previousAnswer !== undefined ? String(previousAnswer).substring(0, 500) : '',
        wordCount: Number(wordCount) || 0,
        totalElapsedSeconds: Number(totalElapsedSeconds) || 0,
        location: location || null,
        ...(details || {})
      },
      ip_address: req.ip || req.headers['x-forwarded-for'] || '',
      user_agent: req.headers['user-agent'] || ''
    });

    // Send Real-Time Alert to Telegram Bot
    if (eventType === 'answer_select' || eventType === 'theory_input' || eventType === 'code_edit') {
      telegramBot.notifyQuestionInteraction({
        student,
        exam,
        moduleTitle: targetModule?.title || '',
        questionNumber: question ? question.question_number : req.body.questionNumber,
        questionType: question?.type || req.body.questionType || 'mcq',
        questionText: question?.question || req.body.questionText || '',
        marks: question?.marks || req.body.marks || 0,
        selectedAnswer,
        previousAnswer,
        timeSpentSeconds: Number(timeSpentSeconds) || 0,
        totalElapsedSeconds: Number(totalElapsedSeconds) || 0,
        wordCount: Number(wordCount) || 0,
        location
      }).catch(err => console.warn('[Telegram Telemetry Notification Failed]:', err.message));
    }

    return res.json({ success: true, message: 'Telemetry recorded.' });
  } catch (err) {
    console.error('Telemetry error:', err);
    return res.status(500).json({ error: 'Failed to record telemetry.' });
  }
});

// 2. Test Telegram Bot Connection
router.post('/test-telegram', requireAuth, async (req, res) => {
  try {
    const { customToken, customChatId } = req.body;
    const now = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });

    const testMsg = [
      `🤖 <b>ExamDesk Telegram Bot Test</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `✅ <b>Connection Status:</b> Successfully Connected!`,
      `👤 <b>Triggered By:</b> ${telegramBot.escapeHtml(req.user.name)} (${req.user.role})`,
      `⏰ <b>Server Time:</b> ${now} (IST)`,
      `🔔 <i>Real-time proctoring alerts and student click tracking are active.</i>`
    ].join('\n');

    let result;
    if (customToken && customChatId) {
      // Direct custom test
      const url = `https://api.telegram.org/bot${customToken}/sendMessage`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: customChatId, text: testMsg, parse_mode: 'HTML' })
      });
      const data = await response.json();
      result = { success: data.ok, error: data.description };
    } else {
      result = await telegramBot.sendMessage(testMsg);
    }

    if (!result.success) {
      return res.status(400).json({ error: result.error || result.reason || 'Failed to send test message to Telegram.' });
    }

    return res.json({ success: true, message: 'Test message delivered to Telegram successfully!' });
  } catch (err) {
    console.error('Telegram test error:', err);
    return res.status(500).json({ error: 'Telegram test failed: ' + err.message });
  }
});

// 3. Admin: Get Most Recent Students Summary (default top 3 for Live Feed cards)
router.get('/recent-students', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(20, Math.max(1, parseInt(req.query.limit || '3', 10) || 3));

    const grouped = await TelemetryLog.aggregate([
      { $match: { student_id: { $ne: null } } },
      { $sort: { created_at: -1 } },
      {
        $group: {
          _id: '$student_id',
          last_activity_at: { $first: '$created_at' },
          last_event_type: { $first: '$event_type' },
          last_exam_id: { $first: '$exam_id' },
          last_module_id: { $first: '$module_id' },
          total_events: { $sum: 1 },
          tab_switches: {
            $sum: {
              $cond: [
                { $in: ['$event_type', ['tab_switch', 'fullscreen_exit']] },
                1,
                0
              ]
            }
          }
        }
      },
      { $sort: { last_activity_at: -1 } },
      { $limit: limit }
    ]);

    const students = await Promise.all(grouped.map(async (entry) => {
      const [student, exam, mod] = await Promise.all([
        User.findById(entry._id).select('name email').lean(),
        entry.last_exam_id ? Exam.findById(entry.last_exam_id).select('title').lean() : null,
        entry.last_module_id ? Module.findById(entry.last_module_id).select('title').lean() : null
      ]);

      return {
        student_id: entry._id.toString(),
        student_name: student?.name || 'Student',
        student_email: student?.email || '',
        last_activity_at: entry.last_activity_at,
        last_event_type: entry.last_event_type,
        exam_id: exam?._id?.toString() || null,
        exam_title: exam?.title || 'General Activity',
        module_title: mod?.title || '',
        total_events: entry.total_events || 0,
        tab_switches: entry.tab_switches || 0
      };
    }));

    return res.json({ students });
  } catch (err) {
    console.error('Fetch recent telemetry students error:', err);
    return res.status(500).json({ error: 'Failed to fetch recent students.' });
  }
});

// 4. Admin: Get Telemetry Logs for an Exam or Student
router.get('/logs', requireAdmin, async (req, res) => {
  try {
    const { examId, studentId, limit = 50 } = req.query;
    const query = {};
    if (examId) query.exam_id = examId;
    if (studentId) query.student_id = studentId;

    const logs = await TelemetryLog.find(query)
      .populate('student_id', 'name email')
      .populate('exam_id', 'title')
      .populate('module_id', 'title')
      .populate('question_id', 'question type marks')
      .sort({ created_at: -1 })
      .limit(Math.min(200, Math.max(1, Number(limit) || 50)))
      .lean();

    const normalizedLogs = logs.map((l) => ({
      ...l,
      id: l._id.toString()
    }));

    return res.json({ logs: normalizedLogs });
  } catch (err) {
    console.error('Fetch telemetry logs error:', err);
    return res.status(500).json({ error: 'Failed to fetch telemetry logs.' });
  }
});

module.exports = router;
