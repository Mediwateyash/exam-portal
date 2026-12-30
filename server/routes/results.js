const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const ExamSubmission = require('../models/ExamSubmission');
const StudentAnswer = require('../models/StudentAnswer');
const Question = require('../models/Question');
const Exam = require('../models/Exam');
const Module = require('../models/Module');
const { requireStudent } = require('../middleware/auth');

// 1. GET all results for current student
router.get('/', requireStudent, async (req, res) => {
  try {
    const studentId = req.user.id;

    const submissions = await ExamSubmission.find({
      student_id: studentId,
      $or: [
        { submitted_at: { $ne: null } },
        { 'completed_modules.0': { $exists: true } }
      ]
    })
      .populate('exam_id')
      .sort({ updated_at: -1, submitted_at: -1 })
      .lean();

    const formattedResults = await Promise.all(submissions.filter(s => s.exam_id).map(async (s) => {
      const exam = s.exam_id;
      const examId = exam._id;

      const modules = await Module.find({ exam_id: examId }).sort({ order_num: 1 }).lean();
      const moduleIds = modules.map(m => m._id);
      const questions = await Question.find({ module_id: { $in: moduleIds } }).lean();
      const totalQuestions = questions.length;

      const studentAnswers = await StudentAnswer.find({ submission_id: s._id }).lean();
      const answersMap = {};
      studentAnswers.forEach(sa => {
        answersMap[sa.question_id.toString()] = sa;
      });
      const answeredCount = studentAnswers.filter(sa => sa.answer && sa.answer.trim() !== '').length;

      const completedMap = {};
      (s.completed_modules || []).forEach(cm => {
        completedMap[cm.module_id.toString()] = cm;
      });

      const moduleResults = modules.map((m, idx) => {
        const mId = m._id.toString();
        const mQs = questions.filter(q => q.module_id.toString() === mId);
        const mTotal = mQs.reduce((sum, q) => sum + (q.marks || 0), 0);
        let mScore = 0;
        let mAnswered = 0;
        mQs.forEach(q => {
          const sa = answersMap[q._id.toString()];
          if (sa) {
            mScore += (sa.marks_obtained || 0);
            if (sa.answer && sa.answer.trim() !== '') mAnswered++;
          }
        });
        const cm = completedMap[mId] || null;
        const isSubmitted = Boolean(cm) || Boolean(s.submitted_at);
        let hasPendingEval = false;
        mQs.forEach(q => {
          const sa = answersMap[q._id.toString()];
          if ((q.type === 'theory' || q.type === 'coding') && (!sa || !sa.is_evaluated)) {
            hasPendingEval = true;
          }
        });
        const modStatus = !isSubmitted
          ? 'not_started'
          : (cm?.status === 'graded' || !hasPendingEval ? 'graded' : 'submitted');
        return {
          module_id: mId,
          module_number: m.order_num || (idx + 1),
          title: m.title,
          score: mScore,
          total_marks: mTotal,
          percentage: mTotal > 0 ? parseFloat(((mScore / mTotal) * 100).toFixed(2)) : 0,
          answered_count: mAnswered,
          total_questions: mQs.length,
          is_submitted: isSubmitted,
          status: modStatus,
          submitted_at: cm?.submitted_at || s.submitted_at || null
        };
      });

      const isPassed = s.status === 'graded' ? s.score >= exam.passing_marks : null;
      const latestSubmittedAt = s.submitted_at || (s.completed_modules || []).reduce((latest, cm) => {
        if (!cm.submitted_at) return latest;
        return !latest || new Date(cm.submitted_at) > new Date(latest) ? cm.submitted_at : latest;
      }, null) || s.updated_at || s.started_at;

      return {
        submission_id: s._id.toString(),
        exam_id: examId.toString(),
        attempt_number: s.attempt_number || 1,
        started_at: s.started_at,
        submitted_at: latestSubmittedAt,
        is_fully_submitted: Boolean(s.submitted_at),
        completed_modules_count: moduleResults.filter(mr => mr.is_submitted).length,
        total_modules_count: modules.length,
        module_results: moduleResults,
        score: s.score,
        total_marks: s.total_marks,
        percentage: s.percentage,
        status: s.status,
        tab_switch_count: s.tab_switch_count || 0,
        is_cancelled: s.is_cancelled || false,
        cancel_reason: s.cancel_reason || null,
        exam_title: exam.title,
        exam_description: exam.description,
        exam_duration: exam.duration,
        passing_marks: exam.passing_marks,
        total_questions: totalQuestions,
        answered_questions: answeredCount,
        can_reattempt: true,
        isPassed
      };
    }));

    return res.json({ results: formattedResults });
  } catch (err) {
    console.error('Get student results error:', err);
    return res.status(500).json({ error: 'Failed to retrieve examination results.' });
  }
});

// 2. GET detailed result breakdown by submission ID
router.get('/:submissionId', requireStudent, async (req, res) => {
  try {
    const studentId = req.user.id;
    const submissionId = req.params.submissionId;

    const submission = await ExamSubmission.findOne({
      _id: submissionId,
      student_id: studentId
    }).populate('exam_id').lean();

    if (!submission) {
      return res.status(404).json({ error: 'Result not found or unauthorized.' });
    }

    const exam = submission.exam_id;

    // Fetch all attempts by this student for this exam (including partial module attempts)
    const otherAttempts = await ExamSubmission.find({
      exam_id: exam._id,
      student_id: studentId,
      $or: [
        { submitted_at: { $ne: null } },
        { 'completed_modules.0': { $exists: true } }
      ]
    })
      .sort({ attempt_number: -1 })
      .select('_id attempt_number score total_marks percentage status submitted_at is_cancelled')
      .lean();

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

    const completedMap = {};
    (submission.completed_modules || []).forEach(cm => {
      completedMap[cm.module_id.toString()] = cm;
    });

    const moduleResults = modules.map((m, idx) => {
      const mId = m._id.toString();
      const mQs = questions.filter(q => q.module_id.toString() === mId);
      const mTotalMarks = mQs.reduce((sum, q) => sum + (q.marks || 0), 0);
      let mScore = 0;
      let mAnswered = 0;
      let hasPendingEval = false;

      mQs.forEach(q => {
        const sa = answersMap[q._id.toString()];
        if (sa) {
          mScore += (sa.marks_obtained || 0);
          if (sa.answer && sa.answer.trim() !== '') mAnswered++;
          if ((q.type === 'theory' || q.type === 'coding') && !sa.is_evaluated) {
            hasPendingEval = true;
          }
        } else if (q.type === 'theory' || q.type === 'coding') {
          hasPendingEval = true;
        }
      });

      const cm = completedMap[mId] || null;
      const isSubmitted = Boolean(cm) || Boolean(submission.submitted_at);
      const modStatus = !isSubmitted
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
        status: modStatus,
        submitted_at: cm?.submitted_at || (submission.submitted_at || null)
      };
    });

    const breakdown = questions.map(q => {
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
        correctAnswer: q.type === 'mcq' ? q.correct_answer : undefined,
        codingDetails: q.coding_details || null,
        answer: sa.answer || '',
        language: sa.language || '',
        wordCount: sa.word_count || 0,
        marksObtained: sa.marks_obtained !== undefined ? sa.marks_obtained : 0,
        isEvaluated: !!sa.is_evaluated,
        teacherRemarks: sa.teacher_remarks || ''
      };
    });

    const overallScore = moduleResults.reduce((sum, mr) => sum + mr.score, 0);
    const overallTotalMarks = moduleResults.reduce((sum, mr) => sum + mr.total_marks, 0) || submission.total_marks || exam.total_marks;
    const overallPercentage = overallTotalMarks > 0 ? parseFloat(((overallScore / overallTotalMarks) * 100).toFixed(2)) : 0;
    const isPassed = submission.status === 'graded' ? overallScore >= exam.passing_marks : null;

    return res.json({
      submission: {
        id: submission._id.toString(),
        exam_id: exam._id.toString(),
        exam_title: exam.title,
        exam_description: exam.description,
        passing_marks: exam.passing_marks,
        instructions: exam.instructions,
        attempt_number: submission.attempt_number || 1,
        started_at: submission.started_at,
        submitted_at: submission.submitted_at,
        is_fully_submitted: Boolean(submission.submitted_at),
        completed_modules_count: moduleResults.filter(mr => mr.is_submitted).length,
        total_modules_count: moduleResults.length,
        score: overallScore,
        total_marks: overallTotalMarks,
        percentage: overallPercentage,
        status: submission.status,
        tab_switch_count: submission.tab_switch_count || 0,
        is_cancelled: submission.is_cancelled || false,
        cancel_reason: submission.cancel_reason || null,
        can_reattempt: true,
        isPassed
      },
      other_attempts: otherAttempts.map(a => ({ ...a, id: a._id.toString() })),
      module_results: moduleResults,
      answers: breakdown
    });
  } catch (err) {
    console.error('Get result detail error:', err);
    return res.status(500).json({ error: 'Failed to retrieve result details.' });
  }
});

module.exports = router;
