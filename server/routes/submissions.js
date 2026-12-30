const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const ExamSubmission = require('../models/ExamSubmission');
const StudentAnswer = require('../models/StudentAnswer');
const Question = require('../models/Question');
const Exam = require('../models/Exam');
const User = require('../models/User');
const Module = require('../models/Module');
const { requireAdmin } = require('../middleware/auth');

function buildModuleResults(modules, questions, studentAnswersMap, submission) {
  const completedMap = {};
  (submission.completed_modules || []).forEach(cm => {
    completedMap[cm.module_id.toString()] = cm;
  });

  return modules.map((m, idx) => {
    const mId = m._id.toString();
    const mQs = questions.filter(q => q.module_id.toString() === mId);
    const mTotalMarks = mQs.reduce((sum, q) => sum + (q.marks || 0), 0);
    let mScore = 0;
    let mAnswered = 0;
    let hasPendingEval = false;

    mQs.forEach(q => {
      const sa = studentAnswersMap[q._id.toString()];
      if (sa) {
        mScore += (sa.marks_obtained || 0);
        if (sa.answer && String(sa.answer).trim() !== '') mAnswered++;
        if ((q.type === 'theory' || q.type === 'coding') && !sa.is_evaluated) {
          hasPendingEval = true;
        }
      } else if (q.type === 'theory' || q.type === 'coding') {
        hasPendingEval = true;
      }
    });

    const cm = completedMap[mId] || null;
    const isSubmitted = Boolean(cm) || Boolean(submission.submitted_at);
    const status = !isSubmitted
      ? 'not_started'
      : (cm?.status === 'graded' || !hasPendingEval ? 'graded' : 'submitted');

    return {
      module_id: mId,
      module_number: m.order_num || (idx + 1),
      title: m.title,
      description: m.description || '',
      score: mScore,
      total_marks: mTotalMarks,
      percentage: mTotalMarks > 0 ? parseFloat(((mScore / mTotalMarks) * 100).toFixed(2)) : 0,
      answered_count: mAnswered,
      total_questions: mQs.length,
      mcq_count: mQs.filter(q => q.type === 'mcq').length,
      theory_count: mQs.filter(q => q.type === 'theory').length,
      coding_count: mQs.filter(q => q.type === 'coding').length,
      is_submitted: isSubmitted,
      has_pending_eval: isSubmitted && status === 'submitted',
      status,
      submitted_at: cm?.submitted_at || submission.submitted_at || null
    };
  });
}

// 1. GET all submissions (Admin — includes partial module submissions)
router.get('/', requireAdmin, async (req, res) => {
  try {
    const { examId, status } = req.query;

    const filter = {
      $or: [
        { submitted_at: { $ne: null } },
        { 'completed_modules.0': { $exists: true } }
      ]
    };
    if (examId) filter.exam_id = examId;

    const submissions = await ExamSubmission.find(filter)
      .populate('student_id', 'name email')
      .populate('exam_id', 'title passing_marks')
      .sort({ updated_at: -1, submitted_at: -1 })
      .lean();

    let formattedSubmissions = await Promise.all(submissions.filter(s => s.exam_id && s.student_id).map(async (s) => {
      const targetExamId = s.exam_id._id;
      const modules = await Module.find({ exam_id: targetExamId }).sort({ order_num: 1 }).lean();
      const moduleIds = modules.map(m => m._id);
      const questions = await Question.find({ module_id: { $in: moduleIds } }).lean();
      const studentAnswers = await StudentAnswer.find({ submission_id: s._id }).lean();
      const answersMap = {};
      studentAnswers.forEach(sa => {
        answersMap[sa.question_id.toString()] = sa;
      });

      const moduleResults = buildModuleResults(modules, questions, answersMap, s);
      const submittedModules = moduleResults.filter(mr => mr.is_submitted);
      const pendingModulesCount = submittedModules.filter(mr => mr.status === 'submitted').length;
      const totalScore = moduleResults.reduce((sum, mr) => sum + mr.score, 0);
      const totalMarks = moduleResults.reduce((sum, mr) => sum + mr.total_marks, 0) || s.total_marks || 0;
      const percentage = totalMarks > 0 ? parseFloat(((totalScore / totalMarks) * 100).toFixed(2)) : 0;
      const answeredCount = studentAnswers.filter(sa => sa.answer && String(sa.answer).trim() !== '').length;

      const latestSubmittedAt = s.submitted_at || (s.completed_modules || []).reduce((latest, cm) => {
        if (!cm.submitted_at) return latest;
        return !latest || new Date(cm.submitted_at) > new Date(latest) ? cm.submitted_at : latest;
      }, null) || s.updated_at || s.started_at;

      return {
        submission_id: s._id.toString(),
        exam_id: targetExamId.toString(),
        student_id: s.student_id._id.toString(),
        attempt_number: s.attempt_number || 1,
        started_at: s.started_at,
        submitted_at: latestSubmittedAt,
        is_fully_submitted: Boolean(s.submitted_at),
        completed_modules_count: submittedModules.length,
        total_modules_count: modules.length,
        pending_modules_count: pendingModulesCount,
        module_results: moduleResults,
        score: totalScore,
        total_marks: totalMarks,
        percentage,
        status: s.status,
        tab_switch_count: s.tab_switch_count || 0,
        is_cancelled: s.is_cancelled || false,
        cancel_reason: s.cancel_reason || null,
        student_name: s.student_id.name,
        student_email: s.student_id.email,
        exam_title: s.exam_id.title,
        passing_marks: s.exam_id.passing_marks,
        answered_count: answeredCount,
        total_questions: questions.length,
        pending_manual_eval: pendingModulesCount
      };
    }));

    if (status === 'submitted') {
      formattedSubmissions = formattedSubmissions.filter(s => s.pending_modules_count > 0 || s.status === 'submitted');
    } else if (status === 'graded') {
      formattedSubmissions = formattedSubmissions.filter(s => s.pending_modules_count === 0 && (s.status === 'graded' || s.completed_modules_count > 0));
    }

    return res.json({ submissions: formattedSubmissions });
  } catch (err) {
    console.error('Get submissions error:', err);
    return res.status(500).json({ error: 'Failed to retrieve submissions.' });
  }
});

// 2. GET detailed submission for module-wise grading & review (Admin)
router.get('/:id', requireAdmin, async (req, res) => {
  try {
    const submissionId = req.params.id;

    const submission = await ExamSubmission.findById(submissionId)
      .populate('student_id', 'name email')
      .populate('exam_id')
      .lean();

    if (!submission) {
      return res.status(404).json({ error: 'Submission not found.' });
    }

    const exam = submission.exam_id;
    const modules = await Module.find({ exam_id: exam._id }).sort({ order_num: 1 }).lean();
    const moduleMap = {};
    modules.forEach(m => { moduleMap[m._id.toString()] = m.title; });
    const moduleIds = modules.map(m => m._id);

    const questions = await Question.find({ module_id: { $in: moduleIds } }).lean();
    const typeOrder = { theory: 1, mcq: 2, coding: 3 };
    questions.sort((a, b) => (typeOrder[a.type] || 4) - (typeOrder[b.type] || 4));

    const studentAnswers = await StudentAnswer.find({ submission_id: submission._id }).lean();
    const answersMap = {};
    studentAnswers.forEach(sa => {
      answersMap[sa.question_id.toString()] = sa;
    });

    const moduleResults = buildModuleResults(modules, questions, answersMap, submission);
    const overallScore = moduleResults.reduce((sum, mr) => sum + mr.score, 0);
    const overallTotalMarks = moduleResults.reduce((sum, mr) => sum + mr.total_marks, 0) || submission.total_marks || exam.total_marks;
    const overallPercentage = overallTotalMarks > 0 ? parseFloat(((overallScore / overallTotalMarks) * 100).toFixed(2)) : 0;

    const questionsWithAnswers = questions.map(q => {
      const sa = answersMap[q._id.toString()] || {};
      return {
        questionId: q._id.toString(),
        moduleId: q.module_id.toString(),
        moduleTitle: moduleMap[q.module_id.toString()] || 'Module',
        type: q.type,
        question: q.question,
        maxMarks: q.marks,
        wordLimit: q.word_limit,
        options: q.options || [],
        correctAnswer: q.correct_answer,
        codingDetails: q.coding_details || null,
        answer: sa.answer || '',
        language: sa.language || '',
        wordCount: sa.word_count || 0,
        marksObtained: sa.marks_obtained !== undefined ? sa.marks_obtained : 0,
        isEvaluated: !!sa.is_evaluated,
        teacherRemarks: sa.teacher_remarks || ''
      };
    });

    return res.json({
      submission: {
        id: submission._id.toString(),
        student_name: submission.student_id?.name || 'Student',
        student_email: submission.student_id?.email || 'N/A',
        exam_title: exam.title,
        exam_description: exam.description,
        exam_duration: exam.duration,
        passing_marks: exam.passing_marks,
        attempt_number: submission.attempt_number || 1,
        started_at: submission.started_at,
        submitted_at: submission.submitted_at,
        is_fully_submitted: Boolean(submission.submitted_at),
        completed_modules_count: moduleResults.filter(mr => mr.is_submitted).length,
        total_modules_count: moduleResults.length,
        pending_modules_count: moduleResults.filter(mr => mr.is_submitted && mr.status === 'submitted').length,
        score: overallScore,
        total_marks: overallTotalMarks,
        percentage: overallPercentage,
        status: submission.status,
        tab_switch_count: submission.tab_switch_count || 0,
        is_cancelled: submission.is_cancelled || false,
        cancel_reason: submission.cancel_reason || null
      },
      module_results: moduleResults,
      answers: questionsWithAnswers
    });
  } catch (err) {
    console.error('Get submission details error:', err);
    return res.status(500).json({ error: 'Failed to retrieve submission details.' });
  }
});

// 3. POST evaluate submission (supports evaluating ONE module OR all modules)
router.post('/:id/evaluate', requireAdmin, async (req, res) => {
  try {
    const submissionId = req.params.id;
    const { evaluations, moduleId = null } = req.body;

    const submission = await ExamSubmission.findById(submissionId);
    if (!submission) {
      return res.status(404).json({ error: 'Submission not found.' });
    }

    const modules = await Module.find({ exam_id: submission.exam_id }).sort({ order_num: 1 }).lean();
    const moduleIds = modules.map(m => m._id);
    const questions = await Question.find({ module_id: { $in: moduleIds } }).lean();
    const questionsById = {};
    questions.forEach(q => { questionsById[q._id.toString()] = q; });

    for (const item of (evaluations || [])) {
      const qId = item.questionId?.toString();
      const q = questionsById[qId];
      if (!q) continue;
      if (moduleId && q.module_id.toString() !== String(moduleId)) continue;

      const maxMarks = q.marks || 0;
      const marks = Math.min(maxMarks, Math.max(0, parseFloat(item.marksObtained || 0)));
      const remarks = item.teacherRemarks ? String(item.teacherRemarks).trim() : '';

      await StudentAnswer.findOneAndUpdate(
        { submission_id: submission._id, question_id: q._id },
        {
          marks_obtained: marks,
          teacher_remarks: remarks,
          is_evaluated: true
        },
        { upsert: true, new: true }
      );
    }

    const allAnswers = await StudentAnswer.find({ submission_id: submission._id }).lean();
    const answersMap = {};
    allAnswers.forEach(sa => {
      answersMap[sa.question_id.toString()] = sa;
    });

    // Update completed_modules entries (only mark evaluated module(s) as graded)
    const updatedCompleted = Array.isArray(submission.completed_modules)
      ? submission.completed_modules.map(cm => (cm.toObject ? cm.toObject() : { ...cm }))
      : [];

    const modulesToMark = moduleId
      ? modules.filter(m => m._id.toString() === String(moduleId))
      : modules.filter(m =>
        Boolean(submission.submitted_at) ||
        updatedCompleted.some(cm => cm.module_id.toString() === m._id.toString())
      );

    modulesToMark.forEach(m => {
      const mId = m._id.toString();
      const mQs = questions.filter(q => q.module_id.toString() === mId);
      const mTotalMarks = mQs.reduce((sum, q) => sum + (q.marks || 0), 0);
      const mScore = mQs.reduce((sum, q) => sum + (answersMap[q._id.toString()]?.marks_obtained || 0), 0);
      const mAttempted = mQs.filter(q => {
        const ans = answersMap[q._id.toString()]?.answer;
        return ans && String(ans).trim() !== '';
      }).length;
      const mPct = mTotalMarks > 0 ? parseFloat(((mScore / mTotalMarks) * 100).toFixed(2)) : 0;

      const idx = updatedCompleted.findIndex(cm => cm.module_id.toString() === mId);
      if (idx >= 0) {
        updatedCompleted[idx] = {
          ...updatedCompleted[idx],
          score: mScore,
          total_marks: mTotalMarks,
          percentage: mPct,
          attempted_count: mAttempted,
          total_questions: mQs.length,
          status: 'graded'
        };
      } else if (Boolean(submission.submitted_at)) {
        updatedCompleted.push({
          module_id: m._id,
          submitted_at: submission.submitted_at,
          score: mScore,
          total_marks: mTotalMarks,
          percentage: mPct,
          attempted_count: mAttempted,
          total_questions: mQs.length,
          status: 'graded'
        });
      }
    });

    submission.completed_modules = updatedCompleted;

    const totalEarned = allAnswers.reduce((sum, a) => sum + (a.marks_obtained || 0), 0);
    const totalPossible = questions.reduce((sum, q) => sum + (q.marks || 0), 0) || submission.total_marks || 100;
    const percentage = totalPossible > 0 ? parseFloat(((totalEarned / totalPossible) * 100).toFixed(2)) : 0;

    // Recompute module results using updated completed_modules
    const freshModuleResults = buildModuleResults(modules, questions, answersMap, submission.toObject());
    const submittedMods = freshModuleResults.filter(mr => mr.is_submitted);
    const anyPendingModule = submittedMods.some(mr => mr.status === 'submitted');

    submission.score = totalEarned;
    submission.total_marks = totalPossible;
    submission.percentage = percentage;

    if (!submission.submitted_at) {
      // Partial attempt — keep in_progress so student can still take remaining modules
      submission.status = 'in_progress';
    } else if (anyPendingModule) {
      submission.status = 'submitted';
    } else {
      submission.status = 'graded';
    }

    await submission.save();

    const evaluatedModTitle = moduleId
      ? (modules.find(m => m._id.toString() === String(moduleId))?.title || 'Module')
      : null;

    return res.json({
      message: evaluatedModTitle
        ? `Evaluation saved for "${evaluatedModTitle}"!`
        : 'Evaluation saved successfully!',
      submission: {
        id: submission._id.toString(),
        score: submission.score,
        total_marks: submission.total_marks,
        percentage: submission.percentage,
        status: submission.status,
        is_fully_submitted: Boolean(submission.submitted_at),
        completed_modules_count: submittedMods.length,
        total_modules_count: freshModuleResults.length,
        pending_modules_count: submittedMods.filter(mr => mr.status === 'submitted').length
      },
      module_results: freshModuleResults
    });
  } catch (err) {
    console.error('Evaluate submission error:', err);
    return res.status(500).json({ error: 'Failed to save evaluation.' });
  }
});

module.exports = router;
