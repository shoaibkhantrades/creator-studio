'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 4799, BASE = 'http://localhost:' + PORT;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-test-'));
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, 'server.js')], {
  cwd: __dirname,
  env: Object.assign({}, process.env, { CS_PORT: String(PORT), CS_DATA: path.join(tmp, 'data'), CS_BACKUPS: path.join(tmp, 'backups') }),
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
srv.stdout.on('data', d => serverLog += d);
srv.stderr.on('data', d => serverLog += d);

let pass = 0, bad = 0;
function check(c, name) { if (c) { pass++; console.log('  PASS  ' + name); } else { bad++; console.log('  FAIL  ' + name); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function call(method, url, body, noHeader) {
  const headers = {};
  if (!noHeader) headers['X-Creator-Studio'] = '1';
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(BASE + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = text; try { data = JSON.parse(text); } catch (e) {}
  return { status: r.status, data, text };
}
function rawGet(p, host) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p, headers: { Host: host || 'localhost:' + PORT } }, res => {
      let s = ''; res.on('data', c => s += c); res.on('end', () => resolve({ status: res.statusCode, text: s }));
    }).on('error', reject);
  });
}

async function main() {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(BASE + '/api/health')).ok; } catch (e) { await sleep(100); } }
  check(up, 'server starts');
  if (!up) { console.log(serverLog); return; }

  let r = await call('POST', '/api/ideas', { title: 'বাংলা টাইটেল test', priority: 'High', series: 'S1', work_start_date: '2026-12-01' });
  check(r.status === 201 && r.data.title === 'বাংলা টাইটেল test', 'create idea (Bangla title kept)');
  const A = r.data.id;
  r = await call('POST', '/api/ideas', { title: 'x' }, true); check(r.status === 403, 'POST without app header is blocked');
  r = await call('POST', '/api/ideas', { title: '   ' }); check(r.status === 400, 'empty title rejected');
  r = await call('PATCH', '/api/ideas/' + A, { stage: 'Nope' }); check(r.status === 400, 'bad stage rejected');
  r = await call('PATCH', '/api/ideas/' + A, { priority: 'Huge' }); check(r.status === 400, 'bad priority rejected');
  r = await call('PATCH', '/api/ideas/' + A, { work_start_date: '31-12-2026' }); check(r.status === 400, 'bad date rejected');
  r = await call('PATCH', '/api/ideas/' + A, { checklist: { script: true }, tags: 'a,b', title_options: ['t1', 't2'] });
  check(r.status === 200 && r.data.checklist.script === true && r.data.checklist.filming === false && r.data.title_options.length === 2, 'checklist, tags, title options save');
  r = await call('PATCH', '/api/ideas/' + A, { work_start_date: null }); check(r.status === 200 && r.data.work_start_date === null, 'date can be cleared');

  r = await call('POST', '/api/ideas/' + A + '/documents', { type: 'Script' }); check(r.status === 201, 'create document');
  const D1 = r.data.id;
  r = await call('POST', '/api/ideas/' + A + '/documents', { type: 'Script' }); check(r.data.title === 'Script 2', 'duplicate doc name becomes "Script 2"');
  const D2 = r.data.id;
  r = await call('PATCH', '/api/documents/' + D1, { content: '<p>হ্যালো world</p>', word_count: 2 }); check(r.status === 200, 'save document content');
  r = await call('GET', '/api/documents/' + D1); check(r.data.content === '<p>হ্যালো world</p>' && r.data.idea.id === A, 'document reads back correctly');

  r = await call('PATCH', '/api/ideas/' + A, { stage: 'Published' }); check(!!r.data.published_at, 'Published sets published_at');
  r = await call('DELETE', '/api/ideas/' + A); check(r.status === 405, 'idea delete is refused');
  r = await call('PATCH', '/api/ideas/' + A, { archived: true }); check(r.data.archived === true, 'published idea can be archived');
  r = await call('PATCH', '/api/ideas/' + A, { archived: false });

  r = await call('POST', '/api/backups'); check(r.status === 201, 'manual backup');
  const bname = r.data.name;
  r = await call('POST', '/api/ideas', { title: 'created after backup' }); const B = r.data.id;
  r = await call('GET', '/api/ideas'); check(r.data.length === 2, 'two ideas before restore');
  r = await call('POST', '/api/restore', { name: bname }); check(r.status === 200, 'restore works');
  r = await call('GET', '/api/ideas'); check(r.data.length === 1 && r.data[0].id === A, 'restore brought back the old data');
  r = await call('POST', '/api/restore', { name: '../../evil' }); check(r.status === 400, 'restore: bad name rejected');
  r = await call('POST', '/api/restore', { name: 'creator-studio_2000-01-01_00-00-00_manual.db' }); check(r.status === 404, 'restore: missing file -> 404');
  r = await call('DELETE', '/api/documents/' + D2); check(r.status === 200, 'delete document');
  r = await call('GET', '/api/backups');
  const kinds = r.data.backups.map(b => b.kind);
  check(['manual', 'before-restore', 'before-delete', 'auto-start'].every(k => kinds.includes(k)), 'all backup kinds exist (' + kinds.join(', ') + ')');

  r = await call('GET', '/api/export'); let ex = null; try { ex = JSON.parse(r.text); } catch (e) {}
  check(r.status === 200 && ex && ex.ideas.length === 1 && ex.documents.length === 1, 'export works');

  r = await rawGet('/'); check(r.status === 200 && r.text.includes('Creator Studio'), 'home page served');
  r = await rawGet('/app.js'); check(r.status === 200 && r.text.includes('Creator Studio - app'), 'app.js served');
  r = await rawGet('/..%2fserver.js'); check(r.status === 403 && !r.text.includes('DatabaseSync'), 'path traversal blocked');
  r = await rawGet('/../server.js'); check(!r.text.includes('DatabaseSync'), 'server.js not exposed');
  r = await rawGet('/api/health', 'evil.com:80'); check(r.status === 403, 'wrong Host header blocked');

  // ---- regression tests for the review fixes ----
  const good = '<p>precious text</p>';
  await call('PATCH', '/api/documents/' + D1, { content: good, word_count: 2 });
  r = await call('PATCH', '/api/documents/' + D1, { content: null });
  check(r.status === 400, 'FIX data-loss: content:null is refused');
  r = await call('GET', '/api/documents/' + D1);
  check(r.data.content === good, 'FIX data-loss: document text survived content:null');
  const tag0 = r.data.content_tag;
  check(typeof tag0 === 'string' && tag0.length > 8, 'document GET returns content_tag');
  r = await call('PATCH', '/api/documents/' + D1, { content: '<p>newer text from a sync</p>', word_count: 4 });
  check(r.status === 200 && r.data.content_tag && r.data.content_tag !== tag0, 'normal save works and returns a new content_tag');
  r = await call('PATCH', '/api/documents/' + D1, { content: '<p>STALE editor text</p>', base_tag: tag0 });
  check(r.status === 409, 'FIX stale editor: save based on old text is refused (409)');
  r = await call('GET', '/api/documents/' + D1);
  check(r.data.content === '<p>newer text from a sync</p>', 'FIX stale editor: newer text was NOT overwritten');
  r = await call('PATCH', '/api/documents/' + D1, { content: '<p>edit 2</p>', base_tag: r.data.content_tag });
  check(r.status === 200, 'save with the current content_tag is accepted');
  r = await call('PATCH', '/api/documents/' + D1, { title: 'renamed' , base_tag: 'ignored-for-title-only'});
  check(r.status === 200, 'renaming a document is not blocked by base_tag');
  const keep = (await call('GET', '/api/documents/' + D1)).data.content;
  r = await call('PATCH', '/api/documents/' + D1, { content: 'x'.repeat(10 * 1024 * 1024 + 1) });
  check(r.status === 413, 'FIX silent truncation: over-long text is refused (413), not cut');
  check((await call('GET', '/api/documents/' + D1)).data.content === keep, 'over-long save left the stored text untouched');
  r = await fetch(BASE + '/api/ideas/' + A, { method: 'PATCH', headers: { 'X-Creator-Studio': '1', 'Content-Type': 'application/json' }, body: 'null' });
  check(r.status === 200, 'FIX: JSON null body no longer crashes (was 500)');
  r = await rawGet('/%E0%A4%A'); check(r.status === 400, 'FIX: malformed % in URL gives 400 (was 500)');
}

main().catch(e => { bad++; console.log('  ERROR ', e); console.log(serverLog); }).finally(async () => {
  srv.kill(); await sleep(600);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  console.log('\n' + pass + ' passed, ' + bad + ' failed');
  process.exitCode = bad ? 1 : 0;
});
