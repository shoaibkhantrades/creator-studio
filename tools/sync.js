// Creator Studio: merge your data with the copy saved in your private GitHub backup folder.
// Used by backup.sh. Nothing is ever deleted: items are only added or updated (newest edit wins).
// Usage: node --disable-warning=ExperimentalWarning tools/sync.js <backup-folder>
const fs = require('fs');
const path = require('path');

function fail(msg) { console.error('\n    PROBLEM: ' + msg + '\n'); process.exit(1); }

let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); }
catch (e) { fail('Built-in SQLite is not available. Please install Node.js LTS (22.13 or newer).'); }

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.CS_DATA || path.join(ROOT, 'data');
const BACKUP_DIR = process.env.CS_BACKUPS || path.join(ROOT, 'backups');
const DB_FILE = path.join(DATA_DIR, 'creator-studio.db');
const SYNC_FILE = 'creator-studio-sync.json';
const VOLATILE_SETTINGS = ['last_backup_at', 'last_auto_backup_day'];

const repoDir = process.argv[2];
if (!repoDir || !fs.existsSync(repoDir)) fail('Backup folder not found.');
if (!fs.existsSync(DB_FILE)) fail('Your Creator Studio database was not found. Start the app once, then try again.');

// ---- read the saved copy from GitHub (may not exist yet) ----
const syncPath = path.join(repoDir, SYNC_FILE);
let cloud = { ideas: [], documents: [], settings: [] };
if (fs.existsSync(syncPath)) {
  try { cloud = JSON.parse(fs.readFileSync(syncPath, 'utf8')); }
  catch (e) { fail('The saved data on GitHub (' + SYNC_FILE + ') is damaged. Nothing was changed.'); }
  if (cloud.app !== 'creator-studio') fail('The file ' + SYNC_FILE + ' on GitHub is not a Creator Studio file. Nothing was changed.');
}
cloud.ideas = Array.isArray(cloud.ideas) ? cloud.ideas : [];
cloud.documents = Array.isArray(cloud.documents) ? cloud.documents : [];
cloud.settings = Array.isArray(cloud.settings) ? cloud.settings : [];

// ---- open local database ----
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 8000;');
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
['ideas', 'documents', 'settings'].forEach(t => { if (!tables.includes(t)) fail('Your database is missing the "' + t + '" table. Start Creator Studio once to update it, then try again.'); });
const cols = t => db.prepare('PRAGMA table_info(' + t + ')').all().map(c => c.name);
const ideaCols = cols('ideas'), docCols = cols('documents');

// Identity of an item (ids differ between PCs, so we use creation time instead)
const docKey = (ideaKey, d) => ideaKey + '|' + d.created_at + '|' + d.type;

function loadLocal() {
  const ideas = db.prepare('SELECT * FROM ideas ORDER BY id').all();
  const ideaKeyById = new Map(ideas.map(i => [i.id, i.created_at]));
  const docs = db.prepare('SELECT * FROM documents ORDER BY id').all().map(d => ({ row: d, ideaKey: ideaKeyById.get(d.idea_id) }));
  return { ideas, docs };
}

let L = loadLocal();
const localIdeaByKey = new Map();
L.ideas.forEach(i => { if (!localIdeaByKey.has(i.created_at)) localIdeaByKey.set(i.created_at, i); });
const localDocByKey = new Map();
L.docs.forEach(d => { const k = docKey(d.ideaKey, d.row); if (!localDocByKey.has(k)) localDocByKey.set(k, d.row); });

// ---- work out what changes ----
const addIdeas = [], updIdeas = [], addDocs = [], updDocs = [];
const cloudIdeaKeys = new Set();
cloud.ideas.forEach(c => {
  if (!c || !c.created_at) return;
  if (cloudIdeaKeys.has(c.created_at)) return;
  cloudIdeaKeys.add(c.created_at);
  const l = localIdeaByKey.get(c.created_at);
  if (!l) addIdeas.push(c);
  else if (String(c.updated_at || '') > String(l.updated_at || '')) updIdeas.push([l, c]);
});
const cloudDocKeys = new Set();
cloud.documents.forEach(c => {
  if (!c || !c.created_at || !c.idea_created_at) return;
  if (!cloudIdeaKeys.has(c.idea_created_at) && !localIdeaByKey.has(c.idea_created_at)) return;
  const k = docKey(c.idea_created_at, c);
  if (cloudDocKeys.has(k)) return;
  cloudDocKeys.add(k);
  const l = localDocByKey.get(k);
  if (!l) addDocs.push(c);
  else if (String(c.updated_at || '') > String(l.updated_at || '')) updDocs.push([l, c]);
});
const localOnlyIdeas = L.ideas.filter(i => !cloudIdeaKeys.has(i.created_at)).length;
const localOnlyDocs = L.docs.filter(d => !cloudDocKeys.has(docKey(d.ideaKey, d.row))).length;
const cloudSettingKeys = new Set(cloud.settings.map(s => s && s.key));
const localSettings = db.prepare('SELECT * FROM settings').all();
const localSettingKeys = new Set(localSettings.map(s => s.key));
const addSettings = cloud.settings.filter(s => s && s.key && !localSettingKeys.has(s.key) && !VOLATILE_SETTINGS.includes(s.key));

const changes = addIdeas.length + updIdeas.length + addDocs.length + updDocs.length + addSettings.length;

// ---- safety copy of your PC's data before anything changes ----
if (changes > 0) {
  const p = n => String(n).padStart(2, '0'), d = new Date();
  const stamp = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + '-' + p(d.getMinutes()) + '-' + p(d.getSeconds());
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const target = path.join(BACKUP_DIR, 'creator-studio_' + stamp + '_before-sync.db');
  if (!fs.existsSync(target)) db.exec("VACUUM INTO '" + target.replace(/'/g, "''") + "'");
  console.log('    Safety copy of your data saved: backups/' + path.basename(target));
  // keep the 20 newest safety copies so the backups folder does not grow forever
  try {
    fs.readdirSync(BACKUP_DIR).filter(f => /^creator-studio_[\d_-]+_before-sync\.db$/.test(f)).sort().reverse().slice(20)
      .forEach(f => { try { fs.unlinkSync(path.join(BACKUP_DIR, f)); } catch (e) {} });
  } catch (e) {}
}

// ---- apply (all or nothing) ----
function insertRow(table, tableCols, src, extra) {
  const use = tableCols.filter(c => c !== 'id' && c !== 'idea_id' && src[c] !== undefined);
  const names = use.concat(Object.keys(extra || {}));
  const vals = use.map(c => src[c]).concat(Object.values(extra || {}));
  db.prepare('INSERT INTO ' + table + '(' + names.join(',') + ') VALUES(' + names.map(() => '?').join(',') + ')').run(...vals);
}
function updateRow(table, tableCols, id, src) {
  const use = tableCols.filter(c => !['id', 'idea_id', 'created_at'].includes(c) && src[c] !== undefined);
  if (!use.length) return;
  db.prepare('UPDATE ' + table + ' SET ' + use.map(c => c + ' = ?').join(',') + ' WHERE id = ?').run(...use.map(c => src[c]), id);
}
if (changes > 0) {
  db.exec('BEGIN IMMEDIATE');
  try {
    addIdeas.forEach(c => insertRow('ideas', ideaCols, c));
    updIdeas.forEach(([l, c]) => updateRow('ideas', ideaCols, l.id, c));
    const idByKey = new Map(db.prepare('SELECT id, created_at FROM ideas ORDER BY id').all().reverse().map(r => [r.created_at, r.id]));
    addDocs.forEach(c => insertRow('documents', docCols, c, { idea_id: idByKey.get(c.idea_created_at) }));
    updDocs.forEach(([l, c]) => updateRow('documents', docCols, l.id, c));
    addSettings.forEach(s => db.prepare('INSERT INTO settings(key, value) VALUES(?, ?)').run(s.key, String(s.value)));
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (e2) {}
    fail('Could not merge the data, so nothing was changed on your PC. Details: ' + e.message);
  }
}

// ---- write the merged result back for GitHub (stable order, no timestamps => no needless commits) ----
L = loadLocal();
const strip = (row, drop) => { const o = {}; Object.keys(row).sort().forEach(k => { if (!drop.includes(k)) o[k] = row[k]; }); return o; };
const out = {
  app: 'creator-studio',
  format: 1,
  ideas: L.ideas.map(i => strip(i, ['id'])).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))),
  documents: L.docs.filter(d => d.ideaKey !== undefined)
    .map(d => Object.assign({ idea_created_at: d.ideaKey }, strip(d.row, ['id', 'idea_id'])))
    .sort((a, b) => (a.idea_created_at + '|' + a.created_at + '|' + a.type).localeCompare(b.idea_created_at + '|' + b.created_at + '|' + b.type)),
  settings: db.prepare('SELECT key, value FROM settings ORDER BY key').all().filter(s => !VOLATILE_SETTINGS.includes(s.key))
};
db.close();
const text = JSON.stringify(out, null, 1) + '\n';
if (!fs.existsSync(syncPath) || fs.readFileSync(syncPath, 'utf8') !== text) fs.writeFileSync(syncPath, text);

console.log('    From GitHub into this PC: ' + addIdeas.length + ' new ideas, ' + addDocs.length + ' new documents, ' + (updIdeas.length + updDocs.length) + ' updated');
console.log('    From this PC into GitHub: ' + localOnlyIdeas + ' new ideas, ' + localOnlyDocs + ' new documents (plus any edits)');
console.log('    Total now: ' + out.ideas.length + ' ideas, ' + out.documents.length + ' documents');
