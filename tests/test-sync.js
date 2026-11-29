'use strict';
// Tests tools/sync.js with temporary databases (never touches your real data).
// Run:  node --disable-warning=ExperimentalWarning tests/test-sync.js
const { spawnSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs'), os = require('os'), path = require('path');

const SYNC = path.join(__dirname, '..', 'tools', 'sync.js');
const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8').match(/const MIGRATIONS = \[\s*`([\s\S]*?)`\s*\];/)[1];
let pass = 0, bad = 0;
const check = (c, n) => { c ? pass++ : bad++; console.log((c ? '  PASS  ' : '  FAIL  ') + n); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-sync-'));

function newPc(name) {
  const dir = path.join(tmp, name); fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'data', 'creator-studio.db')); db.exec(SCHEMA); return { dir, db };
}
function addIdea(pc, title, created, updated, extra) {
  const r = pc.db.prepare("INSERT INTO ideas(title,created_at,updated_at,tags) VALUES(?,?,?,?)").run(title, created, updated, (extra && extra.tags) || '');
  return Number(r.lastInsertRowid);
}
function addDoc(pc, ideaId, content, created, updated) {
  pc.db.prepare("INSERT INTO documents(idea_id,type,title,content,created_at,updated_at) VALUES(?,?,?,?,?,?)").run(ideaId, 'Script', 'Script', content, created, updated);
}
function sync(pc, repo) {
  pc.db.close();
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', SYNC, repo], { env: Object.assign({}, process.env, { CS_DATA: path.join(pc.dir, 'data'), CS_BACKUPS: path.join(pc.dir, 'backups') }), encoding: 'utf8' });
  pc.db = new DatabaseSync(path.join(pc.dir, 'data', 'creator-studio.db'));
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
const rows = (pc, q) => pc.db.prepare(q).all();
// P = a moment in the past (items created before the last sync), F = a moment after the last sync (new edits)
const P = n => new Date(Date.now() - 86400000 + n * 1000).toISOString();
const F = n => new Date(Date.now() + 3600000 + n * 1000).toISOString();

// ---- two PCs, colliding ids ----
const repo = path.join(tmp, 'repo'); fs.mkdirSync(repo);
const A = newPc('A'), B = newPc('B');
const a1 = addIdea(A, 'Idea from A', P(1), P(1)); addDoc(A, a1, '<p>A text</p>', P(1), P(1));
const b1 = addIdea(B, 'Idea from B', P(2), P(2)); addDoc(B, b1, '<p>B text</p>', P(2), P(2));
check(a1 === b1, 'setup: both PCs use the same idea id (collision)');
let r = sync(A, repo); check(r.code === 0, 'A first sync ok');
r = sync(B, repo); check(r.code === 0 && rows(B, 'select * from ideas').length === 2, 'B sync: both ideas present, ids did not collide');
check(rows(B, "select d.content from documents d join ideas i on i.id=d.idea_id where i.title='Idea from A'")[0].content === '<p>A text</p>', 'B: A\'s document attached to the right idea');
sync(A, repo);
const snapshot = fs.readFileSync(path.join(repo, 'creator-studio-sync.json'), 'utf8');
sync(A, repo); sync(B, repo);
check(fs.readFileSync(path.join(repo, 'creator-studio-sync.json'), 'utf8') === snapshot, 'repeated syncs give a byte-identical file (no extra commits)');
check(!snapshot.includes('last_sync_at') && !snapshot.includes('last_backup_at'), 'per-PC settings are never uploaded');
check(!fs.existsSync(path.join(repo, 'creator-studio-sync.json.tmp')), 'no leftover temp file');

// ---- edited on both: newest wins AND the older copy is kept ----
A.db.prepare("UPDATE ideas SET title='A title edit', updated_at=? WHERE title='Idea from A'").run(F(3));
sync(A, repo);                                   // A pushes its edit
B.db.prepare("UPDATE ideas SET tags='B tags edit', updated_at=? WHERE title='Idea from A'").run(F(4));
r = sync(B, repo);                               // B edited the same idea later, without having pulled
check(/WARNING: 1 item/.test(r.out), 'FIX: edit on both PCs prints a WARNING');
const cdir = path.join(repo, 'conflicts'), lsc = () => fs.existsSync(cdir) ? fs.readdirSync(cdir) : [];
const cf = lsc();
check(cf.length === 1 && fs.readFileSync(path.join(repo, 'conflicts', cf[0]), 'utf8').includes('A title edit'), 'FIX: the losing version (A title edit) is saved in conflicts/');
const n1 = cf.length; sync(B, repo);
check(lsc().length === n1, 'a conflict is not logged again on the next run');
// B newer doc vs A older doc, B had NOT edited since last sync => no false alarm
A.db.prepare("UPDATE documents SET content='<p>A text v2</p>', updated_at=? WHERE content='<p>A text</p>'").run(F(5));
sync(A, repo); r = sync(B, repo);
check(!/WARNING/.test(r.out) && rows(B, "select content from documents where content like '%v2%'").length === 1, 'plain one-sided edit is pulled with no false conflict warning');

// ---- hostile / damaged sync files: never change or lose local data ----
const before = JSON.stringify(rows(A, 'select * from ideas order by id')) + JSON.stringify(rows(A, 'select * from documents order by id'));
const bad1 = { 'empty file': '', 'garbage': 'not json {{', 'JSON null (was a crash)': 'null', 'wrong app': '{"app":"other"}', 'idea with null title': '{"app":"creator-studio","ideas":[{"created_at":"2001","updated_at":"9","title":null}]}' };
Object.keys(bad1).forEach(k => {
  fs.writeFileSync(path.join(repo, 'creator-studio-sync.json'), bad1[k]);
  const x = sync(A, repo);
  const after = JSON.stringify(rows(A, 'select * from ideas order by id')) + JSON.stringify(rows(A, 'select * from documents order by id'));
  check(x.code === 1 && /PROBLEM/.test(x.out) && !/TypeError|at Object/.test(x.out) && after === before, 'damaged file "' + k + '": clear PROBLEM message, local data unchanged');
});
fs.writeFileSync(path.join(repo, 'creator-studio-sync.json'), '\uFEFF' + snapshot);
r = sync(A, repo); check(r.code === 0, 'FIX: sync file with a Windows BOM is read fine');
fs.writeFileSync(path.join(repo, 'creator-studio-sync.json'), '{"app":"creator-studio","ideas":[null,5,"x",{}],"documents":[null],"settings":[null]}');
r = sync(A, repo); check(r.code === 0 && rows(A, 'select * from ideas').length === 2, 'junk rows are ignored, nothing deleted');

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exitCode = bad ? 1 : 0;
