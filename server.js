// Creator Studio - local server (Node 22.13+, no extra packages)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec, spawn } = require('child_process');
const crypto = require('crypto');

const PORT = Number(process.env.CS_PORT) || 4787;
const HOST = '127.0.0.1';
const APP_VERSION = '1.0.0';
const ROOT = __dirname;
const DATA_DIR = process.env.CS_DATA || path.join(ROOT, 'data');
const BACKUP_DIR = process.env.CS_BACKUPS || path.join(ROOT, 'backups');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DB_FILE = path.join(DATA_DIR, 'creator-studio.db');
const KEEP_AUTO_BACKUPS = 30;
const MAX_DOC_CHARS = 10 * 1024 * 1024;
const OPEN_BROWSER = process.argv.includes('--open');
const URL_LOCAL = 'http://localhost:' + PORT;

// ---------- Node + SQLite check ----------
const [maj, min] = process.versions.node.split('.').map(Number);
// OS-specific advice, so a Mac or Linux user is never told to install "Git for Windows" or use winget
const NODE_HELP = process.platform === 'win32' ? 'Run the install line from README.md again (it updates Node.js), or get the LTS version from https://nodejs.org'
  : process.platform === 'darwin' ? 'Run the install line from README.md again, or get the LTS version from https://nodejs.org (or run: brew install node)'
  : 'Run the install line from README.md again, or see https://nodejs.org/en/download for Node.js LTS on your Linux';
if (maj < 22 || (maj === 22 && min < 13)) {
  console.error('\n  Node.js ' + process.versions.node + ' is too old. Please install Node.js LTS (22.13 or newer).\n  ' + NODE_HELP + '\n');
  process.exit(1);
}
let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); }
catch (e) { console.error('\n  Built-in SQLite not available in this Node.js. Please install Node.js LTS.\n  ' + NODE_HELP + '\n'); process.exit(1); }

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

// ---------- Database + migrations ----------
const STAGES = ['Idea', 'Planning', 'Researching', 'Scripting', 'Filming', 'Editing', 'Thumbnail & Metadata', 'Ready', 'Published'];
const PRIORITIES = ['High', 'Medium', 'Low'];

// Each migration runs once, in order. Never edit an old one; only add new ones at the end.
const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS ideas (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     title TEXT NOT NULL,
     stage TEXT NOT NULL DEFAULT 'Idea',
     priority TEXT NOT NULL DEFAULT 'Medium',
     series TEXT NOT NULL DEFAULT '',
     work_start_date TEXT,
     title_options TEXT NOT NULL DEFAULT '[]',
     thumbnail_idea TEXT NOT NULL DEFAULT '',
     description TEXT NOT NULL DEFAULT '',
     tags TEXT NOT NULL DEFAULT '',
     video_link TEXT NOT NULL DEFAULT '',
     checklist TEXT NOT NULL DEFAULT '{}',
     archived INTEGER NOT NULL DEFAULT 0,
     published_at TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS documents (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     idea_id INTEGER NOT NULL REFERENCES ideas(id),
     type TEXT NOT NULL,
     title TEXT NOT NULL,
     content TEXT NOT NULL DEFAULT '',
     word_count INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS idx_docs_idea ON documents(idea_id);
   CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   -- Safety net: the database itself refuses to delete a published video.
   CREATE TRIGGER IF NOT EXISTS no_delete_published BEFORE DELETE ON ideas
   WHEN OLD.stage = 'Published' OR OLD.published_at IS NOT NULL
   BEGIN SELECT RAISE(ABORT, 'Published videos can only be archived'); END;`
];

let db;
function openDb() {
  db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;');
  let v = db.prepare('PRAGMA user_version').get().user_version;
  for (let i = v; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[i]); db.exec('PRAGMA user_version = ' + (i + 1)); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
    console.log('  Database updated to version ' + (i + 1));
  }
}

function now() { return new Date().toISOString(); }
function pad(n) { return String(n).padStart(2, '0'); }
function localStamp(d = new Date()) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '_' + pad(d.getHours()) + '-' + pad(d.getMinutes()) + '-' + pad(d.getSeconds());
}
function localDay(d = new Date()) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

function getSetting(k) { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? r.value : null; }
function setSetting(k, v) { db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v)); }

// ---------- Backups ----------
// kind: auto-start | auto-daily | manual | before-restore
function makeBackup(kind) {
  const name = 'creator-studio_' + localStamp() + '_' + kind + '.db';
  const target = path.join(BACKUP_DIR, name);
  if (fs.existsSync(target)) return name;
  db.exec("VACUUM INTO '" + target.replace(/'/g, "''") + "'");
  setSetting('last_backup_at', now());
  if (kind.startsWith('auto')) setSetting('last_auto_backup_day', localDay());
  pruneBackups();
  console.log('  Backup saved: backups/' + name);
  return name;
}
function listBackups() {
  return fs.readdirSync(BACKUP_DIR)
    .filter(f => /^creator-studio_[\d_-]+_[a-z-]+\.db$/.test(f))
    .map(f => {
      const st = fs.statSync(path.join(BACKUP_DIR, f));
      const kind = f.replace(/^creator-studio_[\d_-]+_/, '').replace(/\.db$/, '');
      return { name: f, size: st.size, created: st.mtime.toISOString(), kind };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}
function pruneBackups() {
  // Keep the newest 30 automatic and 30 before-delete copies. Manual and before-restore copies are always kept.
  const all = listBackups();
  [all.filter(b => b.kind.startsWith('auto')), all.filter(b => b.kind === 'before-delete')].forEach(group => {
    group.slice(KEEP_AUTO_BACKUPS).forEach(b => { try { fs.unlinkSync(path.join(BACKUP_DIR, b.name)); } catch (e) {} });
  });
}
function dailyBackupCheck() {
  try { if (getSetting('last_auto_backup_day') !== localDay()) makeBackup('auto-daily'); }
  catch (e) { console.error('  Daily backup failed:', e.message); }
}
function restoreBackup(name) {
  if (!/^creator-studio_[\d_-]+_[a-z-]+\.db$/.test(name)) throw httpError(400, 'Invalid backup name');
  const src = path.join(BACKUP_DIR, name);
  if (!fs.existsSync(src)) throw httpError(404, 'Backup not found');
  // Check the backup is a real Creator Studio database before touching anything
  try {
    const test = new DatabaseSync(src, { readOnly: true });
    test.prepare('SELECT COUNT(*) AS n FROM ideas').get();
    test.close();
  } catch (e) { throw httpError(400, 'This backup file is damaged or not a Creator Studio backup'); }
  const safety = makeBackup('before-restore');
  db.close();
  try {
    fs.copyFileSync(src, DB_FILE + '.restoring');
    fs.renameSync(DB_FILE + '.restoring', DB_FILE);
    ['-wal', '-shm', '-journal'].forEach(s => { try { fs.unlinkSync(DB_FILE + s); } catch (e) {} });
  } finally { openDb(); }
  try { setSetting('last_backup_at', now()); } catch (e) {}
  return safety;
}

// ---------- Data helpers ----------
const CHECK_KEYS = ['validated', 'research', 'script', 'filming', 'editing', 'thumbnail', 'title', 'description', 'uploaded', 'published'];
function parseJSON(s, d) { try { return JSON.parse(s); } catch (e) { return d; } }
function ideaOut(r) {
  if (!r) return r;
  r.title_options = parseJSON(r.title_options, []);
  r.checklist = parseJSON(r.checklist, {});
  r.archived = !!r.archived;
  return r;
}
function getIdea(id) { return ideaOut(db.prepare('SELECT * FROM ideas WHERE id = ?').get(id)); }
function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function cleanText(s, max) { return String(s == null ? '' : s).slice(0, max); }
// Short fingerprint of a document's text. The editor sends the one it loaded; if the text changed meanwhile
// (a sync, another tab, a restore) the save is refused instead of silently overwriting newer text.
function contentTag(s) { return crypto.createHash('sha1').update(String(s == null ? '' : s)).digest('hex').slice(0, 16); }

function updateIdea(id, body) {
  const cur = getIdea(id);
  if (!cur) throw httpError(404, 'Idea not found');
  const set = {};
  if ('title' in body) { const t = cleanText(body.title, 300).trim(); if (!t) throw httpError(400, 'Title cannot be empty'); set.title = t; }
  if ('stage' in body) { if (!STAGES.includes(body.stage)) throw httpError(400, 'Unknown stage'); set.stage = body.stage; if (body.stage === 'Published' && !cur.published_at) set.published_at = now(); }
  if ('priority' in body) { if (!PRIORITIES.includes(body.priority)) throw httpError(400, 'Unknown priority'); set.priority = body.priority; }
  if ('series' in body) set.series = cleanText(body.series, 120).trim();
  if ('work_start_date' in body) { const d = body.work_start_date; if (d !== null && d !== '' && !isDate(d)) throw httpError(400, 'Bad date'); set.work_start_date = d || null; }
  if ('title_options' in body) { const a = Array.isArray(body.title_options) ? body.title_options.map(x => cleanText(x, 300)).slice(0, 50) : []; set.title_options = JSON.stringify(a); }
  ['thumbnail_idea', 'description', 'tags', 'video_link'].forEach(k => { if (k in body) set[k] = cleanText(body[k], 20000); });
  if ('checklist' in body) { const c = {}; CHECK_KEYS.forEach(k => { c[k] = !!(body.checklist && body.checklist[k]); }); set.checklist = JSON.stringify(c); }
  if ('archived' in body) set.archived = body.archived ? 1 : 0;
  const keys = Object.keys(set);
  if (!keys.length) return cur;
  set.updated_at = now();
  const all = Object.keys(set);
  db.prepare('UPDATE ideas SET ' + all.map(k => k + ' = ?').join(', ') + ' WHERE id = ?').run(...all.map(k => set[k]), id);
  return getIdea(id);
}

// ---------- HTTP helpers ----------
function httpError(status, msg) { const e = new Error(msg); e.status = status; return e; }
function send(res, status, data, headers = {}) {
  const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers));
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 25 * 1024 * 1024) { reject(httpError(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!chunks.length) return resolve({}); try { const j = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(j && typeof j === 'object' && !Array.isArray(j) ? j : {}); } catch (e) { reject(httpError(400, 'Bad JSON')); } });
    req.on('error', reject);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
function serveStatic(req, res, pathname) {
  let p = pathname === '/' ? '/index.html' : pathname;
  let decoded;
  try { decoded = decodeURIComponent(p); } catch (e) { return send(res, 400, { error: 'Bad address' }); }
  const file = path.normalize(path.join(PUBLIC_DIR, decoded));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, { error: 'Forbidden' });
  fs.readFile(file, (err, buf) => {
    if (err) { // unknown path -> app shell
      return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, b2) => e2 ? send(res, 404, 'Not found', { 'Content-Type': 'text/plain' }) : send(res, 200, b2, { 'Content-Type': MIME['.html'] }));
    }
    send(res, 200, buf, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  });
}

// ---------- API ----------
async function api(req, res, url) {
  const m = req.method;
  const p = url.pathname.replace(/\/+$/, '');
  const seg = p.split('/').filter(Boolean); // ['api', ...]

  if (p === '/api/health') return send(res, 200, { ok: true, app: 'creator-studio', version: APP_VERSION });

  // Ideas
  if (p === '/api/ideas' && m === 'GET') {
    const rows = db.prepare(`SELECT i.*, (SELECT COUNT(*) FROM documents d WHERE d.idea_id = i.id) AS doc_count FROM ideas i ORDER BY i.updated_at DESC`).all();
    return send(res, 200, rows.map(ideaOut));
  }
  if (p === '/api/ideas' && m === 'POST') {
    const b = await readBody(req);
    const title = cleanText(b.title, 300).trim();
    if (!title) throw httpError(400, 'Please write a title');
    const stage = STAGES.includes(b.stage) ? b.stage : 'Idea';
    const pr = PRIORITIES.includes(b.priority) ? b.priority : 'Medium';
    const d = isDate(b.work_start_date) ? b.work_start_date : null;
    const t = now();
    const r = db.prepare(`INSERT INTO ideas (title, stage, priority, series, work_start_date, published_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(title, stage, pr, cleanText(b.series, 120).trim(), d, stage === 'Published' ? t : null, t, t);
    return send(res, 201, getIdea(Number(r.lastInsertRowid)));
  }
  if (seg[1] === 'ideas' && seg[2] && /^\d+$/.test(seg[2])) {
    const id = Number(seg[2]);
    if (seg.length === 3 && m === 'GET') {
      const idea = getIdea(id);
      if (!idea) throw httpError(404, 'Idea not found');
      idea.documents = db.prepare('SELECT id, type, title, word_count, created_at, updated_at FROM documents WHERE idea_id = ? ORDER BY created_at').all(id);
      return send(res, 200, idea);
    }
    if (seg.length === 3 && m === 'PATCH') return send(res, 200, updateIdea(id, await readBody(req)));
    if (seg.length === 3 && m === 'DELETE') throw httpError(405, 'Ideas are never deleted. Use Archive instead.');
    if (seg[3] === 'documents' && m === 'POST') {
      if (!getIdea(id)) throw httpError(404, 'Idea not found');
      const b = await readBody(req);
      const type = cleanText(b.type || 'Custom', 60).trim() || 'Custom';
      let title = cleanText(b.title || type, 200).trim() || type;
      const same = db.prepare('SELECT title FROM documents WHERE idea_id = ?').all(id).map(r => r.title);
      if (same.includes(title)) { let n = 2; while (same.includes(title + ' ' + n)) n++; title = title + ' ' + n; }
      const t = now();
      const r = db.prepare('INSERT INTO documents (idea_id, type, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, type, title, '', t, t);
      db.prepare('UPDATE ideas SET updated_at = ? WHERE id = ?').run(t, id);
      return send(res, 201, db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(r.lastInsertRowid)));
    }
  }

  // Documents
  if (seg[1] === 'documents' && seg[2] && /^\d+$/.test(seg[2])) {
    const id = Number(seg[2]);
    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
    if (!doc) throw httpError(404, 'Document not found');
    if (m === 'GET') {
      const idea = db.prepare('SELECT id, title, stage FROM ideas WHERE id = ?').get(doc.idea_id);
      return send(res, 200, Object.assign(doc, { idea, content_tag: contentTag(doc.content) }));
    }
    if (m === 'PATCH' || m === 'POST') {
      const b = await readBody(req);
      const set = {};
      if ('title' in b) { const t = cleanText(b.title, 200).trim(); if (t) set.title = t; }
      if ('content' in b) {
        // Only real text may replace the document. null/numbers are ignored, and too-long text is refused (never cut).
        if (typeof b.content !== 'string') throw httpError(400, 'Document text must be text');
        if (b.content.length > MAX_DOC_CHARS) throw httpError(413, 'This document is too long to save (over 10 million characters). Split it into two documents.');
        if (typeof b.base_tag === 'string' && b.base_tag !== contentTag(doc.content)) throw httpError(409, 'This document was changed somewhere else (for example by a sync or another tab). Your latest typing was NOT saved, so the newer text is safe. Copy what you typed, then reload the page.');
        set.content = b.content;
      }
      if ('word_count' in b) set.word_count = Math.max(0, parseInt(b.word_count, 10) || 0);
      const keys = Object.keys(set);
      if (keys.length) {
        set.updated_at = now();
        const all = Object.keys(set);
        db.prepare('UPDATE documents SET ' + all.map(k => k + ' = ?').join(', ') + ' WHERE id = ?').run(...all.map(k => set[k]), id);
        db.prepare('UPDATE ideas SET updated_at = ? WHERE id = ?').run(set.updated_at, doc.idea_id);
      }
      return send(res, 200, { ok: true, updated_at: set.updated_at || doc.updated_at, content_tag: contentTag('content' in set ? set.content : doc.content) });
    }
    if (m === 'DELETE') {
      // Keep a safety copy before removing a document
      makeBackup('before-delete');
      db.prepare('DELETE FROM documents WHERE id = ?').run(id);
      return send(res, 200, { ok: true });
    }
  }

  // Backups
  if (p === '/api/backups' && m === 'GET') return send(res, 200, { backups: listBackups(), last_backup_at: getSetting('last_backup_at'), folder: BACKUP_DIR, db_file: DB_FILE });
  if (p === '/api/backups' && m === 'POST') return send(res, 201, { name: makeBackup('manual') });
  if (p === '/api/restore' && m === 'POST') {
    const b = await readBody(req);
    const safety = restoreBackup(String(b.name || ''));
    return send(res, 200, { ok: true, safety });
  }
  if (p === '/api/export' && m === 'GET') {
    const data = {
      app: 'creator-studio', version: APP_VERSION, exported_at: now(),
      ideas: db.prepare('SELECT * FROM ideas ORDER BY id').all().map(ideaOut),
      documents: db.prepare('SELECT * FROM documents ORDER BY id').all(),
      settings: db.prepare('SELECT * FROM settings').all()
    };
    return send(res, 200, JSON.stringify(data, null, 2), { 'Content-Disposition': 'attachment; filename="creator-studio-export_' + localStamp() + '.json"' });
  }

  throw httpError(404, 'Not found');
}

// ---------- Server ----------
const ALLOWED_HOSTS = ['localhost:' + PORT, '127.0.0.1:' + PORT];
const server = http.createServer(async (req, res) => {
  try {
    // Only this PC, only this app: block other websites from talking to it
    if (!ALLOWED_HOSTS.includes(req.headers.host)) return send(res, 403, { error: 'Forbidden host' });
    const url = new URL(req.url, URL_LOCAL);
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET') {
        const origin = req.headers.origin;
        if (origin && !ALLOWED_HOSTS.map(h => 'http://' + h).includes(origin)) return send(res, 403, { error: 'Forbidden origin' });
        if (req.headers['x-creator-studio'] !== '1') return send(res, 403, { error: 'Missing app header' });
      }
      return await api(req, res, url);
    }
    serveStatic(req, res, url.pathname);
  } catch (e) {
    if (!e.status) console.error(e);
    send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong: ' + e.message });
  }
});

function openBrowser() {
  if (!OPEN_BROWSER) return;
  if (process.platform === 'win32') { exec('start "" "' + URL_LOCAL + '"', () => {}); return; }
  // macOS: open, Linux: xdg-open. If there is no browser (for example a server without a screen), just say where to go.
  const manual = () => console.log('  Could not open the browser by itself. Please open this address yourself: ' + URL_LOCAL);
  try {
    const c = spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [URL_LOCAL], { stdio: 'ignore', detached: true });
    c.on('error', manual);
    c.unref();
  } catch (e) { manual(); }
}

server.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    // Probably already running: just open the browser
    http.get(URL_LOCAL + '/api/health', r => {
      let s = ''; r.on('data', c => s += c); r.on('end', () => {
        if (s.includes('creator-studio')) { console.log('\n  Creator Studio is already running. Opening it in your browser...\n'); openBrowser(); setTimeout(() => process.exit(0), 800); }
        else { console.error('\n  Port ' + PORT + ' is used by another program.\n'); process.exit(1); }
      });
    }).on('error', () => { console.error('\n  Port ' + PORT + ' is busy.\n'); process.exit(1); });
  } else { console.error(e); process.exit(1); }
});

server.listen(PORT, HOST, () => {
  openDb();
  makeBackup('auto-start');
  setInterval(dailyBackupCheck, 30 * 60 * 1000);
  console.log('\n  Creator Studio is running at ' + URL_LOCAL);
  console.log('  Keep this window open while you work. To stop: press Ctrl + C (or close this window).\n');
  openBrowser();
});
function shutdown() { try { db.close(); } catch (e) {} process.exit(0); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
