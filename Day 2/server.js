const express = require("express");
const crypto = require("crypto");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(express.json());

const notes = new Map();

const ENCRYPTION_KEY = crypto.randomBytes(32);
const ALGORITHM = "aes-256-gcm";

function encrypt(plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");
  const authTag = cipher.getAuthTag().toString("hex");
  return { iv: iv.toString("hex"), authTag, data: encrypted };
}

function decrypt(encObj) {
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    ENCRYPTION_KEY,
    Buffer.from(encObj.iv, "hex")
  );
  decipher.setAuthTag(Buffer.from(encObj.authTag, "hex"));
  let decrypted = decipher.update(encObj.data, "hex", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

const USERS = {
  "token-alice-secret": { userId: "alice", role: "owner" },
  "token-bob-secret":   { userId: "bob",   role: "viewer" },
};

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Unauthorized",
      message: "Missing or malformed Authorization header. Use: Bearer <token>",
    });
  }
  const token = authHeader.split(" ")[1];
  const user = USERS[token];
  if (!user) {
    return res.status(401).json({
      error: "Unauthorized",
      message: "Invalid bearer token.",
    });
  }
  req.user = user;
  next();
}

app.use("/api/notes", authenticate);

app.post("/api/notes", (req, res) => {
  const { title, content } = req.body;

  if (!title || typeof title !== "string" || title.trim().length === 0) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Field 'title' is required and must be a non-empty string.",
    });
  }
  if (!content || typeof content !== "string" || content.trim().length === 0) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Field 'content' is required and must be a non-empty string.",
    });
  }
  if (title.length > 200) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Field 'title' must be at most 200 characters.",
    });
  }
  if (content.length > 10000) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Field 'content' must be at most 10 000 characters.",
    });
  }

  const id = uuidv4();
  const encryptedContent = encrypt(content.trim());
  const now = new Date().toISOString();

  const note = {
    id,
    title: title.trim(),
    encryptedContent,
    owner: req.user.userId,
    createdAt: now,
    updatedAt: now,
  };
  notes.set(id, note);

  return res.status(201).json({
    id: note.id,
    title: note.title,
    owner: note.owner,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    _meta: { encrypted: true, algorithm: ALGORITHM },
  });
});

app.get("/api/notes/:id", (req, res) => {
  const note = notes.get(req.params.id);

  if (!note) {
    return res.status(404).json({
      error: "Not Found",
      message: `Note with id '${req.params.id}' does not exist.`,
    });
  }

  if (note.owner !== req.user.userId && req.user.role !== "viewer") {
    return res.status(403).json({
      error: "Forbidden",
      message: "You do not have permission to read this note.",
    });
  }

  const plainContent = decrypt(note.encryptedContent);

  return res.status(200).json({
    id: note.id,
    title: note.title,
    content: plainContent,
    owner: note.owner,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  });
});

app.put("/api/notes/:id", (req, res) => {
  const note = notes.get(req.params.id);

  if (!note) {
    return res.status(404).json({
      error: "Not Found",
      message: `Note with id '${req.params.id}' does not exist.`,
    });
  }

  if (note.owner !== req.user.userId) {
    return res.status(403).json({
      error: "Forbidden",
      message: "Only the note owner can update this note.",
    });
  }

  const { title, content } = req.body;

  if (title !== undefined) {
    if (typeof title !== "string" || title.trim().length === 0) {
      return res.status(400).json({
        error: "Validation Error",
        message: "Field 'title' must be a non-empty string.",
      });
    }
    if (title.length > 200) {
      return res.status(400).json({
        error: "Validation Error",
        message: "Field 'title' must be at most 200 characters.",
      });
    }
    note.title = title.trim();
  }

  if (content !== undefined) {
    if (typeof content !== "string" || content.trim().length === 0) {
      return res.status(400).json({
        error: "Validation Error",
        message: "Field 'content' must be a non-empty string.",
      });
    }
    if (content.length > 10000) {
      return res.status(400).json({
        error: "Validation Error",
        message: "Field 'content' must be at most 10 000 characters.",
      });
    }
    note.encryptedContent = encrypt(content.trim());
  }

  if (!title && !content) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Provide at least one of 'title' or 'content' to update.",
    });
  }

  note.updatedAt = new Date().toISOString();
  notes.set(note.id, note);

  return res.status(200).json({
    id: note.id,
    title: note.title,
    owner: note.owner,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    _meta: { encrypted: true, algorithm: ALGORITHM },
  });
});

app.delete("/api/notes/:id", (req, res) => {
  const note = notes.get(req.params.id);

  if (!note) {
    return res.status(404).json({
      error: "Not Found",
      message: `Note with id '${req.params.id}' does not exist.`,
    });
  }

  if (note.owner !== req.user.userId) {
    return res.status(403).json({
      error: "Forbidden",
      message: "Only the note owner can delete this note.",
    });
  }

  notes.delete(note.id);

  return res.status(200).json({
    message: "Note deleted successfully.",
    deletedId: note.id,
  });
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Secure Notes API running on http://localhost:${PORT}`);
  console.log("Tokens:  alice -> token-alice-secret");
  console.log("         bob   -> token-bob-secret");
});
