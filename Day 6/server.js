const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const app = express();
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || "fallback_ephemeral_dev_secret_never_use_in_prod";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1h";

const users = new Map();
const questions = new Map();
const answers = new Map();

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Unauthorized",
      message: "Missing or malformed Authorization header. Expected 'Bearer <token>'."
    });
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Authentication token has expired. Please log in again."
      });
    }
    return res.status(401).json({
      error: "Unauthorized",
      message: "Invalid authentication token signature."
    });
  }
}

function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: "Forbidden",
        message: `Access denied. Requires one of roles: [${allowedRoles.join(", ")}]. Your role: '${req.user?.role}'.`
      });
    }
    next();
  };
}

app.post("/api/auth/register", async (req, res) => {
  const { username, email, password, role } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Fields 'username', 'email', and 'password' are required."
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Password must be at least 6 characters long."
    });
  }

  const normalizedEmail = email.toLowerCase().trim();
  for (const existing of users.values()) {
    if (existing.email === normalizedEmail) {
      return res.status(409).json({
        error: "Conflict",
        message: "User with this email already exists."
      });
    }
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const assignedRole = role === "moderator" ? "moderator" : "member";
  const userId = `usr-${Date.now().toString(36)}-${Math.random().toString(36).substr(2, 5)}`;

  const user = {
    id: userId,
    username: username.trim(),
    email: normalizedEmail,
    passwordHash,
    role: assignedRole,
    createdAt: new Date().toISOString()
  };

  users.set(userId, user);

  return res.status(201).json({
    message: "User registered successfully",
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role
    }
  });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Both 'email' and 'password' are required."
    });
  }

  const normalizedEmail = email.toLowerCase().trim();
  let user = null;
  for (const u of users.values()) {
    if (u.email === normalizedEmail) {
      user = u;
      break;
    }
  }

  if (!user) {
    return res.status(401).json({
      error: "Unauthorized",
      message: "Invalid email or password."
    });
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    return res.status(401).json({
      error: "Unauthorized",
      message: "Invalid email or password."
    });
  }

  const tokenPayload = {
    sub: user.id,
    username: user.username,
    role: user.role
  };

  const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

  return res.status(200).json({
    message: "Login successful",
    token,
    tokenType: "Bearer",
    expiresIn: JWT_EXPIRES_IN,
    user: {
      id: user.id,
      username: user.username,
      role: user.role
    }
  });
});

app.post("/api/questions", authenticate, (req, res) => {
  const { title, body } = req.body;

  if (!title || !body) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Both 'title' and 'body' are required for a question."
    });
  }

  const qId = `q-${Date.now().toString(36)}`;
  const question = {
    id: qId,
    title: title.trim(),
    body: body.trim(),
    authorId: req.user.sub,
    authorName: req.user.username,
    votes: 0,
    voters: new Set(),
    acceptedAnswerId: null,
    isModerated: false,
    createdAt: new Date().toISOString()
  };

  questions.set(qId, question);

  return res.status(201).json({
    message: "Question published successfully",
    question: {
      id: question.id,
      title: question.title,
      authorName: question.authorName,
      createdAt: question.createdAt
    }
  });
});

app.post("/api/questions/:id/answers", authenticate, (req, res) => {
  const question = questions.get(req.params.id);
  if (!question || question.isModerated) {
    return res.status(404).json({ error: "Not Found", message: "Question not found." });
  }

  const { body } = req.body;
  if (!body) {
    return res.status(400).json({ error: "Validation Error", message: "Answer 'body' is required." });
  }

  const aId = `ans-${Date.now().toString(36)}`;
  const answer = {
    id: aId,
    questionId: question.id,
    body: body.trim(),
    authorId: req.user.sub,
    authorName: req.user.username,
    votes: 0,
    voters: new Set(),
    isAccepted: false,
    isModerated: false,
    createdAt: new Date().toISOString()
  };

  answers.set(aId, answer);

  return res.status(201).json({
    message: "Answer submitted",
    answer: {
      id: answer.id,
      questionId: answer.questionId,
      authorName: answer.authorName,
      createdAt: answer.createdAt
    }
  });
});

app.post("/api/questions/:id/vote", authenticate, (req, res) => {
  const question = questions.get(req.params.id);
  if (!question) {
    return res.status(404).json({ error: "Not Found", message: "Question not found." });
  }

  if (question.authorId === req.user.sub) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Authors cannot vote on their own questions."
    });
  }

  if (question.voters.has(req.user.sub)) {
    return res.status(409).json({
      error: "Conflict",
      message: "You have already voted on this question."
    });
  }

  const direction = req.body.direction === "down" ? -1 : 1;
  question.votes += direction;
  question.voters.add(req.user.sub);

  return res.status(200).json({
    message: `Vote recorded (${direction > 0 ? "+1" : "-1"})`,
    questionId: question.id,
    currentScore: question.votes
  });
});

app.patch("/api/questions/:qId/accept-answer/:aId", authenticate, (req, res) => {
  const question = questions.get(req.params.qId);
  if (!question) {
    return res.status(404).json({ error: "Not Found", message: "Question not found." });
  }

  if (question.authorId !== req.user.sub) {
    return res.status(403).json({
      error: "Forbidden",
      message: "Only the author of this question can accept an answer."
    });
  }

  const answer = answers.get(req.params.aId);
  if (!answer || answer.questionId !== question.id) {
    return res.status(404).json({ error: "Not Found", message: "Answer not found for this question." });
  }

  for (const a of answers.values()) {
    if (a.questionId === question.id) {
      a.isAccepted = false;
    }
  }

  answer.isAccepted = true;
  question.acceptedAnswerId = answer.id;

  return res.status(200).json({
    message: "Answer marked as accepted solution",
    questionId: question.id,
    acceptedAnswerId: answer.id
  });
});

app.delete("/api/moderation/questions/:id", authenticate, requireRole(["moderator"]), (req, res) => {
  const question = questions.get(req.params.id);
  if (!question) {
    return res.status(404).json({ error: "Not Found", message: "Question not found." });
  }

  question.isModerated = true;
  return res.status(200).json({
    message: `Question '${question.id}' was taken down by moderator @${req.user.username}.`,
    moderatedBy: req.user.username
  });
});

const PORT = 3002;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Q&A Platform API listening on http://localhost:${PORT}`);
  });
}

module.exports = app;
