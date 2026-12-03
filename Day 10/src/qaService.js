class QaError extends Error {
  /**
   * @param {string} message
   * @param {number} statusCode
   * @param {string} code
   */
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function createQaService() {
  const questions = [];
  const answers = [];
  let nextQuestionId = 1;
  let nextAnswerId = 1;

  function listQuestions() {
    return questions.map((q) => ({
      ...q,
      answers: answers
        .filter((a) => a.questionId === q.id)
        .map((a) => ({ ...a, voters: undefined }))
    }));
  }

  function createQuestion({ title, body, authorId }) {
    if (!title || !body || !authorId) {
      throw new QaError('title, body, and authorId are required', 400, 'VALIDATION_ERROR');
    }
    const question = {
      id: nextQuestionId++,
      title: String(title).trim(),
      body: String(body).trim(),
      authorId: String(authorId).trim(),
      status: 'OPEN',
      acceptedAnswerId: null,
      moderationReason: null,
      createdAt: new Date().toISOString()
    };
    questions.push(question);
    return { ...question };
  }

  function addAnswer(questionId, { body, authorId }) {
    const question = questions.find((q) => q.id === Number(questionId));
    if (!question) {
      throw new QaError(`Question ${questionId} not found`, 404, 'QUESTION_NOT_FOUND');
    }
    if (question.status !== 'OPEN') {
      throw new QaError(
        `Cannot answer question in status ${question.status}`,
        403,
        'QUESTION_NOT_OPEN'
      );
    }
    if (!body || !authorId) {
      throw new QaError('body and authorId are required', 400, 'VALIDATION_ERROR');
    }

    const answer = {
      id: nextAnswerId++,
      questionId: question.id,
      body: String(body).trim(),
      authorId: String(authorId).trim(),
      score: 0,
      voters: new Map(),
      createdAt: new Date().toISOString()
    };
    answers.push(answer);
    return { ...answer, voters: undefined };
  }

  function voteAnswer(answerId, { voterId, direction }) {
    const answer = answers.find((a) => a.id === Number(answerId));
    if (!answer) {
      throw new QaError(`Answer ${answerId} not found`, 404, 'ANSWER_NOT_FOUND');
    }
    const question = questions.find((q) => q.id === answer.questionId);
    if (question.status !== 'OPEN') {
      throw new QaError(
        `Voting disabled when question is ${question.status}`,
        403,
        'QUESTION_NOT_OPEN'
      );
    }
    if (!voterId || (direction !== 'up' && direction !== 'down')) {
      throw new QaError('voterId and direction ("up" | "down") are required', 400, 'VALIDATION_ERROR');
    }

    const delta = direction === 'up' ? 1 : -1;
    if (answer.voters.get(voterId) === delta) {
      throw new QaError('Duplicate vote from same voter', 409, 'DUPLICATE_VOTE');
    }
    const previous = answer.voters.get(voterId) || 0;
    answer.voters.set(voterId, delta);
    answer.score += delta - previous;

    return { ...answer, voters: undefined };
  }

  function acceptAnswer(questionId, { answerId, actorId }) {
    const question = questions.find((q) => q.id === Number(questionId));
    if (!question) {
      throw new QaError(`Question ${questionId} not found`, 404, 'QUESTION_NOT_FOUND');
    }
    if (question.authorId !== actorId) {
      throw new QaError('Only the question author can accept an answer', 403, 'FORBIDDEN_ACCEPT');
    }
    const answer = answers.find((a) => a.id === Number(answerId) && a.questionId === question.id);
    if (!answer) {
      throw new QaError(`Answer ${answerId} not found for question ${questionId}`, 404, 'ANSWER_NOT_FOUND');
    }

    question.acceptedAnswerId = answer.id;
    return { ...question };
  }

  function moderateQuestion(questionId, { moderatorId, status, reason }) {
    const question = questions.find((q) => q.id === Number(questionId));
    if (!question) {
      throw new QaError(`Question ${questionId} not found`, 404, 'QUESTION_NOT_FOUND');
    }
    if (!moderatorId) {
      throw new QaError('X-Moderator-Id header is required', 401, 'MODERATOR_REQUIRED');
    }
    if (!['OPEN', 'LOCKED', 'HIDDEN'].includes(status)) {
      throw new QaError('status must be OPEN, LOCKED, or HIDDEN', 400, 'INVALID_STATUS');
    }

    question.status = status;
    question.moderationReason = reason || null;
    return { ...question };
  }

  return {
    listQuestions,
    createQuestion,
    addAnswer,
    voteAnswer,
    acceptAnswer,
    moderateQuestion
  };
}

module.exports = { createQaService, QaError };
