require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const mammoth = require('mammoth');
const HTMLtoDOCX = require('html-to-docx');
const sanitizeHtml = require('sanitize-html');
const rateLimit = require('express-rate-limit');
const db = require('./db');

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
const DEFAULT_PASSWORD = process.env.DEFAULT_USER_PASSWORD || 'kavya@123';
const UPLOAD_DIR = path.join(__dirname, 'uploads');

if (!JWT_SECRET || JWT_SECRET.length < 16) {
  console.error('ERROR: set JWT_SECRET (at least 16 characters) in backend/.env');
  process.exit(1);
}
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.use(express.json({ limit: '25mb' })); // edited documents can contain embedded images
app.use(express.static(path.join(__dirname, '..', 'frontend')));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

// ---------------------------------------------------------------
//  Helpers
// ---------------------------------------------------------------
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Cleans HTML so nobody can store <script> or other dangerous markup.
function cleanHtml(dirty) {
  return sanitizeHtml(dirty, {
    allowedTags: [
      'p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup',
      'ul', 'ol', 'li', 'a', 'blockquote', 'hr', 'span', 'div',
      'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'img',
    ],
    allowedAttributes: {
      a: ['href'],
      img: ['src', 'alt', 'width', 'height'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
      '*': ['style'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['data', 'http', 'https'] },
    allowedStyles: {
      '*': {
        'text-align': [/^(left|right|center|justify)$/],
        color: [/^#[0-9a-fA-F]{3,8}$/, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/],
        'font-size': [/^\d{1,3}(px|pt)$/],
        'font-weight': [/^(normal|bold|[1-9]00)$/],
        'font-style': [/^(normal|italic)$/],
        'text-decoration': [/^(none|underline|line-through)$/],
      },
    },
  });
}

function safeFilename(name, fallback = 'document') {
  const base = String(name || fallback).replace(/\.docx$/i, '').replace(/[^\w\- .()]/g, '_').trim();
  return (base || fallback).slice(0, 100);
}

// ---------------------------------------------------------------
//  Auth middleware
// ---------------------------------------------------------------
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Please log in again.' });
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only.' });
  next();
}

// ---------------------------------------------------------------
//  Public API
// ---------------------------------------------------------------
app.get('/api/departments', asyncHandler(async (req, res) => {
  const [rows] = await db.query('SELECT id, name FROM departments ORDER BY id');
  res.json(rows);
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in 15 minutes.' },
});

// A fixed hash used to keep response time similar when the user name does not exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

app.post('/api/login', loginLimiter, asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const department = String(req.body.department || '').trim();

  if (!username || !password || !department) {
    return res.status(400).json({ error: 'Login name, password and department are all required.' });
  }

  const [rows] = await db.query(
    `SELECT u.id, u.username, u.password_hash, u.role, u.department_id, d.name AS department
       FROM users u LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.username = ?`,
    [username]
  );
  const user = rows[0];
  const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  // The admin may log in under any department. Normal users must pick their own.
  const deptOk = user && (user.role === 'admin' || user.department.toLowerCase() === department.toLowerCase());

  if (!user || !passwordOk || !deptOk) {
    return res.status(401).json({ error: 'Invalid login name, password or department.' });
  }

  const payload = {
    id: user.id,
    username: user.username,
    role: user.role,
    department_id: user.department_id,
    department: user.role === 'admin' ? 'All Departments' : user.department,
  };
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, user: payload });
}));

// ---------------------------------------------------------------
//  Logged-in API
// ---------------------------------------------------------------
app.post('/api/change-password', auth, asyncHandler(async (req, res) => {
  const oldPassword = String(req.body.oldPassword || '');
  const newPassword = String(req.body.newPassword || '');
  if (newPassword.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  if (newPassword === DEFAULT_PASSWORD) return res.status(400).json({ error: 'Choose a password different from the default one.' });

  const [rows] = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!rows[0] || !(await bcrypt.compare(oldPassword, rows[0].password_hash))) {
    return res.status(400).json({ error: 'Current password is wrong.' });
  }
  await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(newPassword, 10), req.user.id]);
  res.json({ ok: true });
}));

// ---------- Documents ----------
// Normal users see only their own department. The admin sees everything.
function deptScope(user) {
  return user.role === 'admin' ? { sql: '', params: [] } : { sql: 'AND d.department_id = ?', params: [user.department_id] };
}

async function loadDocument(req, res) {
  const scope = deptScope(req.user);
  const [rows] = await db.query(
    `SELECT d.*, dep.name AS department, u.username AS uploaded_by_name
       FROM documents d
       JOIN departments dep ON dep.id = d.department_id
       LEFT JOIN users u ON u.id = d.uploaded_by
      WHERE d.id = ? ${scope.sql}`,
    [req.params.id, ...scope.params]
  );
  if (!rows[0]) {
    res.status(404).json({ error: 'Document not found.' });
    return null;
  }
  return rows[0];
}

app.get('/api/documents', auth, asyncHandler(async (req, res) => {
  const scope = deptScope(req.user);
  const [rows] = await db.query(
    `SELECT d.id, d.title, d.original_filename, d.created_at, d.updated_at,
            dep.name AS department, u.username AS uploaded_by_name
       FROM documents d
       JOIN departments dep ON dep.id = d.department_id
       LEFT JOIN users u ON u.id = d.uploaded_by
      WHERE 1=1 ${scope.sql}
      ORDER BY d.updated_at DESC`,
    scope.params
  );
  res.json(rows);
}));

app.post('/api/documents/upload', auth, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a Word (.docx) file.' });
  const original = req.file.originalname;
  const isZip = req.file.buffer.slice(0, 2).toString('latin1') === 'PK'; // .docx is a zip file
  if (!/\.docx$/i.test(original) || !isZip) {
    return res.status(400).json({ error: 'Only Word .docx files are allowed (old .doc files must be saved as .docx first).' });
  }

  // Which department does the document belong to?
  let departmentId = req.user.department_id;
  if (req.user.role === 'admin') {
    departmentId = Number.parseInt(req.body.department_id, 10);
    const [d] = Number.isInteger(departmentId)
      ? await db.query('SELECT id FROM departments WHERE id = ?', [departmentId])
      : [[]];
    if (!d[0]) return res.status(400).json({ error: 'Admin must choose a department for the document.' });
  }

  let html;
  try {
    // "u => u" keeps underlined text (mammoth drops underline by default)
    const result = await mammoth.convertToHtml({ buffer: req.file.buffer }, { styleMap: ['u => u'] });
    html = cleanHtml(result.value) || '<p></p>';
  } catch {
    return res.status(400).json({ error: 'This file could not be read as a Word document.' });
  }

  const storedName = crypto.randomUUID() + '.docx';
  fs.writeFileSync(path.join(UPLOAD_DIR, storedName), req.file.buffer);

  const title = safeFilename(original);
  const [result] = await db.query(
    `INSERT INTO documents (title, original_filename, stored_filename, html_content, department_id, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [title, original.slice(0, 255), storedName, html, departmentId, req.user.id]
  );
  res.status(201).json({ id: result.insertId, title });
}));

app.get('/api/documents/:id', auth, asyncHandler(async (req, res) => {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  res.json({
    id: doc.id,
    title: doc.title,
    department: doc.department,
    html: doc.html_content,
    updated_at: doc.updated_at,
  });
}));

app.put('/api/documents/:id', auth, asyncHandler(async (req, res) => {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const html = cleanHtml(String(req.body.html || '')) || '<p></p>';
  const title = req.body.title ? safeFilename(req.body.title) : doc.title;
  await db.query('UPDATE documents SET html_content = ?, title = ? WHERE id = ?', [html, title, doc.id]);
  res.json({ ok: true });
}));

// Download the edited version as a new .docx
app.get('/api/documents/:id/download', auth, asyncHandler(async (req, res) => {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const full = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${doc.html_content}</body></html>`;
  const buffer = await HTMLtoDOCX(full, null, { table: { row: { cantSplit: true } }, footer: false, pageNumber: false });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.attachment(`${safeFilename(doc.title)}.docx`);
  res.send(Buffer.from(buffer));
}));

// Download exactly what was uploaded
app.get('/api/documents/:id/original', auth, asyncHandler(async (req, res) => {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  const file = path.join(UPLOAD_DIR, doc.stored_filename);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Original file is missing on the server.' });
  res.download(file, doc.original_filename);
}));

app.delete('/api/documents/:id', auth, asyncHandler(async (req, res) => {
  const doc = await loadDocument(req, res);
  if (!doc) return;
  await db.query('DELETE FROM documents WHERE id = ?', [doc.id]);
  fs.rmSync(path.join(UPLOAD_DIR, doc.stored_filename), { force: true });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------
//  Admin API
// ---------------------------------------------------------------
app.get('/api/admin/users', auth, adminOnly, asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT u.id, u.username, u.role, d.name AS department, u.created_at
       FROM users u LEFT JOIN departments d ON d.id = u.department_id
      ORDER BY (u.role = 'admin') DESC, d.id, u.username`
  );
  res.json(rows);
}));

app.post('/api/admin/users', auth, adminOnly, asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const departmentId = Number.parseInt(req.body.department_id, 10);
  const password = req.body.password ? String(req.body.password) : DEFAULT_PASSWORD;

  if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
    return res.status(400).json({ error: 'Login name: 3-30 letters, numbers, dot, dash or underscore.' });
  }
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (!Number.isInteger(departmentId)) return res.status(400).json({ error: 'Choose a department.' });
  const [d] = await db.query('SELECT id FROM departments WHERE id = ?', [departmentId]);
  if (!d[0]) return res.status(400).json({ error: 'Choose a department.' });
  const [dup] = await db.query('SELECT id FROM users WHERE username = ?', [username]);
  if (dup[0]) return res.status(409).json({ error: 'That login name already exists.' });

  const hash = await bcrypt.hash(password, 10);
  await db.query("INSERT INTO users (username, password_hash, role, department_id) VALUES (?, ?, 'user', ?)", [username, hash, departmentId]);
  res.status(201).json({ ok: true, password_used: password === DEFAULT_PASSWORD ? 'default' : 'custom' });
}));

// Set a new password for a user (empty password = reset to the default).
app.put('/api/admin/users/:id/password', auth, adminOnly, asyncHandler(async (req, res) => {
  const password = req.body.password ? String(req.body.password) : DEFAULT_PASSWORD;
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const [rows] = await db.query('SELECT id FROM users WHERE id = ?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'User not found.' });
  await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(password, 10), req.params.id]);
  res.json({ ok: true });
}));

app.delete('/api/admin/users/:id', auth, adminOnly, asyncHandler(async (req, res) => {
  const [rows] = await db.query('SELECT id, role FROM users WHERE id = ?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'User not found.' });
  if (rows[0].role === 'admin') return res.status(400).json({ error: 'The admin account cannot be deleted.' });
  await db.query('DELETE FROM users WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

// ---------------------------------------------------------------
//  Errors
// ---------------------------------------------------------------
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 10 MB.' : err.message;
    return res.status(400).json({ error: msg });
  }
  console.error(err);
  res.status(500).json({ error: 'Server error. Check the terminal for details.' });
});

app.listen(PORT, () => console.log(`Apex Portal running at http://localhost:${PORT}`));
