/**
 * Shared question validation helper used by both JSON importer and AI generator.
 */
function validateQuestion(q, index) {
  const errors = [];
  const pos = `Question #${index + 1}`;

  if (!q || typeof q !== 'object') {
    return [`${pos}: Invalid question object.`];
  }

  if (!q.type || !['theory', 'mcq', 'coding'].includes(String(q.type).toLowerCase())) {
    errors.push(`${pos}: 'type' must be one of 'theory', 'mcq', or 'coding'. Received: '${q.type}'`);
  }

  if (!q.question || typeof q.question !== 'string' || !q.question.trim()) {
    errors.push(`${pos}: 'question' text is required.`);
  }

  const marks = Number(q.marks);
  if (isNaN(marks) || marks <= 0) {
    errors.push(`${pos}: 'marks' must be a positive number.`);
  }

  const type = q.type ? String(q.type).toLowerCase() : '';

  if (type === 'theory') {
    const wordLimit = Number(q.wordLimit);
    if (isNaN(wordLimit) || wordLimit <= 0) {
      errors.push(`${pos} (Theory): 'wordLimit' must be a positive integer.`);
    }
  } else if (type === 'mcq') {
    if (!Array.isArray(q.options) || q.options.length < 2) {
      errors.push(`${pos} (MCQ): 'options' must be an array with at least 2 choices.`);
    } else {
      const emptyOption = q.options.some(opt => typeof opt !== 'string' || !opt.trim());
      if (emptyOption) {
        errors.push(`${pos} (MCQ): all options must be non-empty strings.`);
      }
    }

    if (!q.correctAnswer || typeof q.correctAnswer !== 'string' || !q.correctAnswer.trim()) {
      errors.push(`${pos} (MCQ): 'correctAnswer' is required.`);
    } else if (
      Array.isArray(q.options) &&
      !q.options.map(o => String(o).trim()).includes(String(q.correctAnswer).trim())
    ) {
      errors.push(`${pos} (MCQ): 'correctAnswer' ("${q.correctAnswer}") must match one of the provided options.`);
    }
  } else if (type === 'coding') {
    if (!q.inputDescription && !q.sampleInput) {
      errors.push(`${pos} (Coding): 'inputDescription' or 'sampleInput' is required.`);
    }
    if (!q.outputDescription && !q.sampleOutput) {
      errors.push(`${pos} (Coding): 'outputDescription' or 'sampleOutput' is required.`);
    }
  }

  return errors;
}

module.exports = { validateQuestion };
