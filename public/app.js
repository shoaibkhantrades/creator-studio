/* Creator Studio - app */
(function () {
'use strict';

// ---------- Constants ----------
var STAGES = ['Idea', 'Planning', 'Researching', 'Scripting', 'Filming', 'Editing', 'Thumbnail & Metadata', 'Ready', 'Published'];
var PRIORITIES = ['High', 'Medium', 'Low'];
var CHECK = [['validated', 'Idea validated'], ['research', 'Research done'], ['script', 'Script written'], ['filming', 'Filming done'], ['editing', 'Editing done'], ['thumbnail', 'Thumbnail made'], ['title', 'Title final'], ['description', 'Description and keywords added'], ['uploaded', 'Uploaded'], ['published', 'Published']];
var DOC_TYPES = ['Research', 'Script', 'Notes', 'Thumbnail brief', 'B-roll list', 'Custom'];
var BACKUP_KIND = { 'auto-start': 'Automatic (app start)', 'auto-daily': 'Automatic (daily)', 'manual': 'Manual', 'before-restore': 'Safety copy before restore', 'before-delete': 'Safety copy before deleting a document' };
var $app = document.getElementById('app');
var $modal = document.getElementById('modal');

// ---------- Small helpers ----------
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parseDay(s) { var a = s.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); }
function today() { return ymd(new Date()); }
function addDays(s, n) { var d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); }
function diffDays(a, b) { return Math.round((parseDay(a) - parseDay(b)) / 864e5); }
function fmtDay(s) {
  if (!s) return 'No date';
  var d = parseDay(s), o = { weekday: 'short', day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
  return d.toLocaleDateString('en-GB', o);
}
function relDay(s) { if (!s) return 'No date'; var n = diffDays(s, today()); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : fmtDay(s); }
function fmtTime(iso) { if (!iso) return 'Never'; return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function clock() { return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
function fmtSize(b) { return b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB'; }
function stageCls(s) { var i = STAGES.indexOf(s); return i <= 1 ? 'st-early' : s === 'Ready' ? 'st-ready' : s === 'Published' ? 'st-pub' : 'st-work'; }
function stageBadge(s) { return '<span class="badge ' + stageCls(s) + '"><i class="dot"></i>' + esc(s) + '</span>'; }
function prBadge(p) { return '<span class="badge pr-' + esc(p) + '">' + esc(p) + ' priority</span>'; }
function done(i) { return CHECK.filter(function (c) { return i.checklist && i.checklist[c[0]]; }).length; }
function progress(i) { var n = done(i); return '<div class="prog" title="Checklist: ' + n + ' of 10 done"><div class="bar"><i style="width:' + n * 10 + '%"></i></div>' + n + '/10</div>'; }
function prRank(p) { return PRIORITIES.indexOf(p); }
function seriesList(ideas) { var s = {}; ideas.forEach(function (i) { if (i.series) s[i.series] = 1; }); return Object.keys(s).sort(); }
function isTyping(e) { var t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); }
function isOverdue(i) { return !i.archived && i.work_start_date && i.work_start_date < today() && (i.stage === 'Idea' || i.stage === 'Planning'); }

// ---------- API ----------
function api(method, url, body, opt) {
  var o = { method: method, headers: { 'X-Creator-Studio': '1' } };
  if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
  if (opt && opt.keepalive) o.keepalive = true;
  return fetch(url, o).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (d) {
      if (!r.ok) throw new Error(d.error || ('Request failed (' + r.status + ')'));
      return d;
    });
  }, function () { throw new Error('Cannot reach the app. Is the Creator Studio window still open?'); });
}
function fail(e) { toast(e.message || String(e), { error: true }); }

// ---------- Save queue (autosave) ----------
var pending = {};
function queueSave(key, fn, delay) {
  if (pending[key]) clearTimeout(pending[key].t);
  pending[key] = { fn: fn, t: setTimeout(function () { var p = pending[key]; if (!p) return; delete pending[key]; p.fn(); }, delay == null ? 700 : delay) };
}
function flushSaves(keepalive) {
  var ks = Object.keys(pending), all = [];
  ks.forEach(function (k) { var p = pending[k]; clearTimeout(p.t); delete pending[k]; all.push(p.fn(keepalive)); });
  return Promise.all(all).catch(function () {});
}
window.addEventListener('beforeunload', function (e) {
  // A very long document cannot be sent while the tab closes, so ask before leaving with unsaved text.
  if (pending['doc-body'] && editor && editor.getHTML().length >= 60000) { e.preventDefault(); e.returnValue = ''; }
  flushSaves(true);
});

// ---------- Toasts ----------
function toast(msg, opt) {
  opt = opt || {};
  var t = document.createElement('div');
  t.className = 'toast' + (opt.error ? ' err' : '');
  t.innerHTML = '<span>' + esc(msg) + '</span>';
  if (opt.action) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = opt.action.label;
    b.onclick = function () { opt.action.fn(); remove(); };
    t.appendChild(b);
  }
  var box = document.getElementById('toasts');
  box.appendChild(t);
  while (box.children.length > 3) box.removeChild(box.firstChild);
  var tm = setTimeout(remove, opt.error ? 6000 : (opt.action ? 5000 : 2400));
  function remove() { clearTimeout(tm); t.classList.add('out'); setTimeout(function () { t.remove(); }, 220); }
}

// ---------- Modal ----------
function openModal(o) {
  $modal.innerHTML = '<form method="dialog" novalidate><div class="m-h"><h2>' + esc(o.title) + '</h2>' + (o.sub ? '<p>' + esc(o.sub) + '</p>' : '') + '</div><div class="m-b">' + (o.body || '') + '</div><div class="m-f">' +
    '<button type="button" class="btn ghost" data-close>' + esc(o.cancel || 'Cancel') + '</button><button type="submit" class="btn' + (o.danger ? ' danger solid' : '') + '" data-ok>' + esc(o.ok || 'Save') + '</button></div></form>';
  var f = $('form', $modal);
  $('[data-close]', f).onclick = function () { $modal.close(); if (o.onCancel) o.onCancel(); };
  f.onsubmit = function (e) { e.preventDefault(); var r = o.onOk ? o.onOk(f) : true; if (r !== false) $modal.close(); };
  $modal.oncancel = function () { if (o.onCancel) o.onCancel(); };
  $modal.showModal();
  if (o.onMount) o.onMount(f);
  var first = $('[autofocus]', f) || $('input,select,textarea', f); if (first) first.focus();
  return f;
}
function confirmBox(o) {
  return new Promise(function (res) {
    openModal({ title: o.title, sub: o.sub, body: o.body || '', ok: o.ok, danger: o.danger, onOk: function () { res(true); }, onCancel: function () { res(false); } });
  });
}

// ---------- Add idea ----------
function addIdea(pre) {
  pre = pre || {};
  api('GET', '/api/ideas').then(function (ideas) {
    var sl = seriesList(ideas);
    openModal({
      title: 'Add a new idea', sub: 'Only the title is needed. You can fill in the rest later.', ok: 'Add idea',
      body:
        '<div class="field"><label for="ni-t">Video idea title</label><input class="in" id="ni-t" name="ttl" maxlength="300" placeholder="e.g. I backtested a viral 10x strategy" autofocus autocomplete="off"></div>' +
        '<div class="row" style="align-items:flex-start"><div class="field" style="flex:1"><label for="ni-d">Work start date</label><input class="in" type="date" id="ni-d" name="date" value="' + esc(pre.date || '') + '"><small>Leave empty to keep it in Unscheduled.</small></div>' +
        '<div class="field" style="flex:1"><label for="ni-p">Priority</label><select class="in" id="ni-p" name="priority">' + PRIORITIES.map(function (p) { return '<option' + (p === 'Medium' ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="row" style="align-items:flex-start"><div class="field" style="flex:1"><label for="ni-s">Series / category</label><input class="in" id="ni-s" name="series" list="ni-sl" maxlength="120" placeholder="e.g. Exposed" autocomplete="off"><datalist id="ni-sl">' + sl.map(function (s) { return '<option value="' + esc(s) + '">'; }).join('') + '</datalist></div>' +
        '<div class="field" style="flex:1"><label for="ni-st">Stage</label><select class="in" id="ni-st" name="stage">' + STAGES.map(function (s) { return '<option' + (s === (pre.stage || 'Idea') ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></div></div>',
      onOk: function (f) {
        var title = f.ttl.value.trim();
        if (!title) { f.ttl.focus(); toast('Please write a title first', { error: true }); return false; }
        api('POST', '/api/ideas', { title: title, work_start_date: f.date.value || null, priority: f.priority.value, series: f.series.value, stage: f.stage.value })
          .then(function (idea) {
            toast('Idea added: ' + idea.title, { action: { label: 'Open workspace', fn: function () { location.hash = '#/idea/' + idea.id; } } });
            route();
          }).catch(fail);
      }
    });
  }).catch(fail);
}

// ---------- Page shell ----------
function header(o) {
  return '<div class="ph"><div>' + (o.crumb ? '<div class="crumb">' + o.crumb + '</div>' : '') + '<h1>' + esc(o.title) + '</h1><p>' + esc(o.sub) + '</p></div>' + (o.action || '') + '</div>';
}
var addBtn = '<button class="btn" type="button" data-add>+ Add idea</button>';
function bindAdd(root, pre) { $$('[data-add]', root).forEach(function (b) { b.onclick = function () { addIdea(pre); }; }); }
function emptyBox(t, p, btn) { return '<div class="empty"><h3>' + esc(t) + '</h3><p>' + esc(p) + '</p>' + (btn || '') + '</div>'; }
function openIdea(id) { location.hash = '#/idea/' + id; }

// ---------- Dashboard ----------
function viewDashboard() {
  return api('GET', '/api/ideas').then(function (all) {
    var ideas = all.filter(function (i) { return !i.archived; });
    var t = today(), wk = addDays(t, 7);
    var startToday = ideas.filter(function (i) { return i.work_start_date === t && i.stage !== 'Published'; });
    var active = ideas.filter(function (i) { var k = STAGES.indexOf(i.stage); return k >= 2 && k <= 7; }).sort(function (a, b) { return prRank(a.priority) - prRank(b.priority) || STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage); });
    var overdue = ideas.filter(isOverdue).sort(function (a, b) { return a.work_start_date.localeCompare(b.work_start_date); });
    var week = ideas.filter(function (i) { return i.work_start_date && i.work_start_date > t && i.work_start_date <= wk && i.stage !== 'Published'; }).sort(function (a, b) { return a.work_start_date.localeCompare(b.work_start_date); });
    function item(i, right) { return '<a class="li" href="#/idea/' + i.id + '"><span class="t">' + esc(i.title) + '</span>' + stageBadge(i.stage) + '<span class="d">' + right + '</span></a>'; }
    var h = new Date().getHours(), greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    var html = '<div class="page">' + header({ title: greet + ', Shoaib', sub: 'Your day at a glance: what to work on today, what is late, and what starts this week.', action: addBtn }) +
      '<div class="grid g3" style="margin-bottom:20px">' +
      '<section class="card"><div class="card-h"><div><h2>Today</h2><p>' + esc(fmtDay(t)) + '</p></div></div>' +
        '<div class="lbl" style="margin-bottom:4px">Starts today</div>' +
        (startToday.length ? '<div class="list" style="margin-bottom:14px">' + startToday.map(function (i) { return item(i, i.priority); }).join('') + '</div>' : '<div class="empty sm" style="margin-bottom:14px">Nothing starts today. Pick an idea from the Calendar or the Unscheduled list.</div>') +
        '<div class="lbl" style="margin-bottom:4px">Keep working on</div>' +
        (active.length ? '<div class="list">' + active.slice(0, 6).map(function (i) { return item(i, done(i) + '/10'); }).join('') + '</div>' : '<div class="empty sm">No videos in progress. Move an idea to Researching on the Pipeline board to start.</div>') +
      '</section>' +
      '<section class="card"><div class="card-h"><div><h2>Overdue</h2><p>Start date has passed, but work has not started yet.</p></div>' + (overdue.length ? '<span class="badge warn">' + overdue.length + '</span>' : '') + '</div>' +
        (overdue.length ? '<div class="list">' + overdue.map(function (i) { var n = -diffDays(i.work_start_date, t); return item(i, n + (n === 1 ? ' day late' : ' days late')); }).join('') + '</div>' : '<div class="empty sm">All clear. Nothing is late.</div>') +
      '</section>' +
      '<section class="card"><div class="card-h"><div><h2>This week</h2><p>Ideas that start in the next 7 days.</p></div><a class="btn ghost sm" href="#/calendar">Open calendar</a></div>' +
        (week.length ? '<div class="list">' + week.map(function (i) { return item(i, relDay(i.work_start_date)); }).join('') + '</div>' : '<div class="empty sm">Nothing planned this week. Drag ideas onto days in the Calendar.</div>') +
      '</section></div>' +
      '<section class="card"><div class="card-h"><div><h2>Pipeline summary</h2><p>How many videos are in each stage. Click a stage to open the board.</p></div><span class="badge">' + ideas.length + ' active ideas</span></div>' +
        '<div class="pipe">' + STAGES.map(function (s) { var n = ideas.filter(function (i) { return i.stage === s; }).length; return '<a href="#/board" title="Open Pipeline board"><b>' + n + '</b><span>' + esc(s) + '</span></a>'; }).join('') + '</div>' +
      '</section></div>';
    $app.innerHTML = html; bindAdd($app);
  });
}

// ---------- Ideas list ----------
var ideaFilter = { q: '', stage: '', priority: '', series: '', archived: false };
function viewIdeas() {
  return api('GET', '/api/ideas').then(function (all) {
    var sl = seriesList(all);
    $app.innerHTML = '<div class="page">' + header({ title: 'Ideas', sub: 'Every video idea in one list. Search, filter, and click any idea to open its workspace.', action: addBtn }) +
      '<div class="tools"><input class="in search" type="search" id="f-q" placeholder="Search ideas by title, tags or description" value="' + esc(ideaFilter.q) + '" aria-label="Search ideas">' +
      '<select class="in" id="f-stage" aria-label="Filter by stage"><option value="">All stages</option>' + STAGES.map(function (s) { return '<option' + (ideaFilter.stage === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
      '<select class="in" id="f-pr" aria-label="Filter by priority"><option value="">All priorities</option>' + PRIORITIES.map(function (s) { return '<option' + (ideaFilter.priority === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>' +
      '<select class="in" id="f-se" aria-label="Filter by series"><option value="">All series</option>' + sl.map(function (s) { return '<option' + (ideaFilter.series === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="chip" id="f-ar" aria-pressed="' + ideaFilter.archived + '">Show archived</button></div><div id="ilist"></div></div>';
    bindAdd($app);
    function draw() {
      var q = ideaFilter.q.toLowerCase();
      var rows = all.filter(function (i) {
        if (!!i.archived !== ideaFilter.archived) return false;
        if (ideaFilter.stage && i.stage !== ideaFilter.stage) return false;
        if (ideaFilter.priority && i.priority !== ideaFilter.priority) return false;
        if (ideaFilter.series && i.series !== ideaFilter.series) return false;
        if (q && (i.title + ' ' + i.tags + ' ' + i.description + ' ' + i.series).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      var box = $('#ilist');
      if (!all.length) { box.innerHTML = emptyBox('Your idea list is empty', 'Add your first video idea. Just a title is enough to start.', addBtn); bindAdd(box); return; }
      if (!rows.length) { box.innerHTML = emptyBox(ideaFilter.archived ? 'No archived ideas here' : 'No ideas match', 'Try a different search word or clear the filters.', '<button class="btn ghost" type="button" id="f-clear">Clear filters</button>'); $('#f-clear').onclick = function () { ideaFilter = { q: '', stage: '', priority: '', series: '', archived: false }; viewIdeas(); }; return; }
      box.innerHTML = '<p class="sub" style="color:var(--muted);font-size:13px;margin:0 0 10px">Showing ' + rows.length + ' of ' + all.filter(function (i) { return !!i.archived === ideaFilter.archived; }).length + (ideaFilter.archived ? ' archived' : '') + ' ideas</p>' +
        '<table class="tbl"><thead><tr><th>Title</th><th>Stage</th><th>Priority</th><th>Work start</th><th style="width:150px">Checklist</th><th>Docs</th></tr></thead><tbody>' +
        rows.map(function (i) {
          return '<tr tabindex="0" data-id="' + i.id + '"><td><div class="t">' + esc(i.title) + '</div>' + (i.series ? '<div class="sub">' + esc(i.series) + '</div>' : '') + '</td><td>' + stageBadge(i.stage) + '</td><td>' + prBadge(i.priority) + '</td><td class="num">' + (isOverdue(i) ? '<span class="badge warn">' + esc(relDay(i.work_start_date)) + ' \u00b7 late</span>' : esc(i.work_start_date ? relDay(i.work_start_date) : '\u2014')) + '</td><td>' + progress(i) + '</td><td class="num">' + i.doc_count + '</td></tr>';
        }).join('') + '</tbody></table>';
      $$('tbody tr', box).forEach(function (tr) {
        tr.onclick = function () { openIdea(tr.dataset.id); };
        tr.onkeydown = function (e) { if (e.key === 'Enter') openIdea(tr.dataset.id); };
      });
    }
    $('#f-q').oninput = function (e) { ideaFilter.q = e.target.value; draw(); };
    $('#f-stage').onchange = function (e) { ideaFilter.stage = e.target.value; draw(); };
    $('#f-pr').onchange = function (e) { ideaFilter.priority = e.target.value; draw(); };
    $('#f-se').onchange = function (e) { ideaFilter.series = e.target.value; draw(); };
    $('#f-ar').onclick = function (e) { ideaFilter.archived = !ideaFilter.archived; e.target.setAttribute('aria-pressed', ideaFilter.archived); draw(); };
    draw();
  });
}

// ---------- Move helpers (with Undo) ----------
function moveStage(idea, stage, redraw) {
  var old = idea.stage;
  if (old === stage) return;
  api('PATCH', '/api/ideas/' + idea.id, { stage: stage }).then(function () {
    toast('Moved to ' + stage, { action: { label: 'Undo', fn: function () { api('PATCH', '/api/ideas/' + idea.id, { stage: old }).then(function () { toast('Moved back to ' + old); redraw(); }).catch(fail); } } });
    redraw();
  }).catch(fail);
}
function moveDate(idea, date, redraw) {
  var old = idea.work_start_date || null;
  if (old === date) return;
  api('PATCH', '/api/ideas/' + idea.id, { work_start_date: date }).then(function () {
    toast(date ? 'Work start moved to ' + fmtDay(date) : 'Moved to Unscheduled', { action: { label: 'Undo', fn: function () { api('PATCH', '/api/ideas/' + idea.id, { work_start_date: old }).then(function () { toast('Change undone'); redraw(); }).catch(fail); } } });
    redraw();
  }).catch(fail);
}

// ---------- Pipeline board ----------
function viewBoard() {
  return api('GET', '/api/ideas').then(function (all) {
    var ideas = all.filter(function (i) { return !i.archived; });
    var byId = {}; ideas.forEach(function (i) { byId[i.id] = i; });
    $app.innerHTML = '<div class="page wide">' + header({ title: 'Pipeline board', sub: 'Drag a card to another column to change its stage. Scroll sideways to see all 9 stages. Keyboard: select a card, then press \u2190 or \u2192 to move it.', action: addBtn }) +
      '<div class="board">' + STAGES.map(function (s) {
        var list = ideas.filter(function (i) { return i.stage === s; }).sort(function (a, b) { return prRank(a.priority) - prRank(b.priority) || b.updated_at.localeCompare(a.updated_at); });
        return '<section class="col" data-stage="' + esc(s) + '" aria-label="' + esc(s) + '"><div class="col-h"><span>' + esc(s) + '</span><span class="num">' + list.length + '</span></div><div class="col-b">' +
          (list.length ? list.map(function (i) {
            return '<article class="kc" draggable="true" tabindex="0" data-id="' + i.id + '" aria-label="' + esc(i.title) + ', stage ' + esc(s) + '"><div class="t">' + esc(i.title) + '</div><div class="m">' + prBadge(i.priority) + (i.series ? '<span class="badge">' + esc(i.series) + '</span>' : '') + (isOverdue(i) ? '<span class="badge warn">Late</span>' : '') + '</div>' +
              (i.work_start_date ? '<div class="prog" style="justify-content:space-between"><span>Start: ' + esc(relDay(i.work_start_date)) + '</span></div>' : '') + progress(i) + '</article>';
          }).join('') : '<div class="col-empty">Drop a card here</div>') + '</div></section>';
      }).join('') + '</div></div>';
    bindAdd($app);
    var dragId = null;
    $$('.kc', $app).forEach(function (c) {
      c.addEventListener('dragstart', function (e) { dragId = c.dataset.id; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
      c.addEventListener('dragend', function () { c.classList.remove('dragging'); $$('.col.over').forEach(function (x) { x.classList.remove('over'); }); });
      c.addEventListener('click', function () { openIdea(c.dataset.id); });
      c.addEventListener('keydown', function (e) {
        var i = byId[c.dataset.id], k = STAGES.indexOf(i.stage);
        if (e.key === 'Enter') openIdea(i.id);
        if (e.key === 'ArrowRight' && k < STAGES.length - 1) { e.preventDefault(); moveStage(i, STAGES[k + 1], function () { viewBoard().then(function () { var n = $('.kc[data-id="' + i.id + '"]'); if (n) n.focus(); }); }); }
        if (e.key === 'ArrowLeft' && k > 0) { e.preventDefault(); moveStage(i, STAGES[k - 1], function () { viewBoard().then(function () { var n = $('.kc[data-id="' + i.id + '"]'); if (n) n.focus(); }); }); }
      });
    });
    $$('.col', $app).forEach(function (col) {
      col.addEventListener('dragover', function (e) { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', function (e) { if (!col.contains(e.relatedTarget)) col.classList.remove('over'); });
      col.addEventListener('drop', function (e) { e.preventDefault(); col.classList.remove('over'); var id = e.dataTransfer.getData('text/plain') || dragId; if (byId[id]) moveStage(byId[id], col.dataset.stage, viewBoard); });
    });
  });
}

// ---------- Calendar ----------
var calMonth = null;
function viewCalendar() {
  if (!calMonth) { var n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); }
  return api('GET', '/api/ideas').then(function (all) {
    var ideas = all.filter(function (i) { return !i.archived; });
    var byId = {}; ideas.forEach(function (i) { byId[i.id] = i; });
    var byDay = {};
    ideas.forEach(function (i) { if (i.work_start_date) (byDay[i.work_start_date] = byDay[i.work_start_date] || []).push(i); });
    var uns = ideas.filter(function (i) { return !i.work_start_date && i.stage !== 'Published'; }).sort(function (a, b) { return prRank(a.priority) - prRank(b.priority); });
    var y = calMonth.getFullYear(), m = calMonth.getMonth();
    var start = new Date(y, m, 1 - new Date(y, m, 1).getDay()); // weeks start on Sunday
    var lastDay = new Date(y, m + 1, 0);
    var cells = Math.ceil((new Date(y, m, 1).getDay() + lastDay.getDate()) / 7) * 7;
    var t = today();
    function chip(i) { return '<button type="button" class="ev ' + stageCls(i.stage) + '" draggable="true" data-id="' + i.id + '" title="' + esc(i.title) + ' (' + esc(i.stage) + ')"><i class="dot"></i><span>' + esc(i.title) + '</span></button>'; }
    var grid = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(function (d) { return '<div class="dow">' + d + '</div>'; }).join('');
    for (var k = 0; k < cells; k++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k), key = ymd(d);
      var list = (byDay[key] || []).sort(function (a, b) { return prRank(a.priority) - prRank(b.priority); });
      grid += '<div class="day' + (d.getMonth() !== m ? ' out' : '') + (key === t ? ' today' : '') + '" data-day="' + key + '" tabindex="0" aria-label="' + esc(fmtDay(key)) + ', ' + list.length + ' ideas. Press Enter to add an idea."><div class="dn"><b>' + d.getDate() + '</b><span class="add">+ Add</span></div>' + list.map(chip).join('') + '</div>';
    }
    $app.innerHTML = '<div class="page wide">' + header({ title: 'Calendar', sub: 'Ideas shown on their work start date. Click a day to add an idea. Drag an idea to another day to reschedule it.', action: addBtn }) +
      '<div class="cal-wrap"><div><div class="cal-nav"><button class="btn ghost sm" type="button" id="c-prev" aria-label="Previous month">\u2190 Previous</button><h2>' + calMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + '</h2><button class="btn ghost sm" type="button" id="c-next" aria-label="Next month">Next \u2192</button><button class="btn ghost sm" type="button" id="c-today">This month</button></div>' +
      '<div class="cal">' + grid + '</div>' +
      '<div class="legend"><span><i style="background:var(--muted)"></i>Idea / Planning</span><span><i style="background:var(--violet)"></i>In progress</span><span><i style="background:var(--amber)"></i>Ready</span><span><i style="background:var(--accent)"></i>Published</span></div></div>' +
      '<aside class="card uns"><div class="card-h"><div><h2>Unscheduled</h2><p>Ideas without a work start date. Drag one onto a day.</p></div><span class="badge">' + uns.length + '</span></div><div class="zone" id="uns-zone">' +
      (uns.length ? uns.map(chip).join('') : '<div class="empty sm">No unscheduled ideas. Drag an idea here to remove its date.</div>') + '</div></aside></div></div>';
    bindAdd($app);
    $('#c-prev').onclick = function () { calMonth = new Date(y, m - 1, 1); viewCalendar(); };
    $('#c-next').onclick = function () { calMonth = new Date(y, m + 1, 1); viewCalendar(); };
    $('#c-today').onclick = function () { calMonth = null; viewCalendar(); };
    var dragId = null;
    $$('.ev', $app).forEach(function (c) {
      c.addEventListener('dragstart', function (e) { dragId = c.dataset.id; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
      c.addEventListener('dragend', function () { c.classList.remove('dragging'); $$('.over').forEach(function (x) { x.classList.remove('over'); }); });
      c.addEventListener('click', function (e) { e.stopPropagation(); openIdea(c.dataset.id); });
      c.addEventListener('keydown', function (e) { e.stopPropagation(); });
    });
    function zone(el, getDate) {
      el.addEventListener('dragover', function (e) { e.preventDefault(); el.classList.add('over'); });
      el.addEventListener('dragleave', function (e) { if (!el.contains(e.relatedTarget)) el.classList.remove('over'); });
      el.addEventListener('drop', function (e) { e.preventDefault(); el.classList.remove('over'); var id = e.dataTransfer.getData('text/plain') || dragId; if (byId[id]) moveDate(byId[id], getDate(), viewCalendar); });
    }
    $$('.day', $app).forEach(function (d) {
      zone(d, function () { return d.dataset.day; });
      d.addEventListener('click', function () { addIdea({ date: d.dataset.day }); });
      d.addEventListener('keydown', function (e) { if (e.key === 'Enter') addIdea({ date: d.dataset.day }); });
    });
    zone($('#uns-zone'), function () { return null; });
  });
}

// ---------- Idea workspace ----------
function viewIdea(id) {
  return Promise.all([api('GET', '/api/ideas/' + id), api('GET', '/api/ideas')]).then(function (r) {
    var idea = r[0], sl = seriesList(r[1]);
    document.title = idea.title + ' \u00b7 Creator Studio';
    var opts = idea.title_options.length ? idea.title_options : [];
    $app.innerHTML = '<div class="page">' +
      '<div class="ph"><div style="flex:1;min-width:280px"><div class="crumb"><a href="#/ideas">Ideas</a> / Workspace</div>' +
      '<input class="title-in" id="w-title" value="' + esc(idea.title) + '" maxlength="300" aria-label="Idea title">' +
      '<div class="row" style="margin-top:8px" id="w-badges"></div></div>' +
      '<button class="btn" type="button" id="w-newdoc">+ New document</button></div>' +
      '<div class="ws"><div class="grid" style="gap:20px">' +
      '<section class="card"><div class="card-h"><div><h2>Documents</h2><p>Research, script and notes for this video. Each one opens as its own page.</p></div></div><div id="w-docs"></div></section>' +
      '<section class="card"><div class="card-h"><div><h2>Video details</h2><p>Everything you need for upload day. Changes save automatically.</p></div></div>' +
        '<div class="field"><span class="lbl">Title options</span><small>Write a few title ideas. Pick one with "Use as title".</small><div class="opts" id="w-opts"></div><div><button class="btn ghost sm" type="button" id="w-addopt">+ Add title option</button></div></div>' +
        '<div class="field"><label for="w-thumb">Thumbnail idea</label><textarea class="in" id="w-thumb" data-k="thumbnail_idea" rows="3" placeholder="What is on the thumbnail? Main text, number, accent color...">' + esc(idea.thumbnail_idea) + '</textarea></div>' +
        '<div class="field"><label for="w-desc">Description</label><textarea class="in" id="w-desc" data-k="description" rows="6" placeholder="YouTube description">' + esc(idea.description) + '</textarea><div class="count" data-count="w-desc" data-max="5000"></div></div>' +
        '<div class="field"><label for="w-tags">Keywords / tags</label><textarea class="in" id="w-tags" data-k="tags" rows="2" placeholder="quant trading, backtest, python">' + esc(idea.tags) + '</textarea><small>Separate with commas.</small><div class="count" data-count="w-tags" data-max="500"></div></div>' +
        '<div class="field"><label for="w-link">Video link</label><div class="opt-row"><input class="in" id="w-link" data-k="video_link" type="url" placeholder="https://youtube.com/watch?v=..." value="' + esc(idea.video_link) + '"><a class="btn ghost" id="w-open" target="_blank" rel="noopener">Open link</a></div></div>' +
      '</section></div>' +
      '<div class="ws-side">' +
      '<section class="card"><div class="card-h"><h2>Details</h2><span class="savestate" id="w-save">All changes saved</span></div>' +
        '<div class="field"><label for="w-stage">Stage</label><select class="in" id="w-stage">' + STAGES.map(function (s) { return '<option' + (s === idea.stage ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="w-pr">Priority</label><select class="in" id="w-pr">' + PRIORITIES.map(function (s) { return '<option' + (s === idea.priority ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="w-series">Series / category</label><input class="in" id="w-series" data-k="series" list="w-sl" value="' + esc(idea.series) + '" maxlength="120" autocomplete="off"><datalist id="w-sl">' + sl.map(function (s) { return '<option value="' + esc(s) + '">'; }).join('') + '</datalist></div>' +
        '<div class="field" style="margin-bottom:0"><label for="w-date">Work start date</label><div class="opt-row"><input class="in" type="date" id="w-date" value="' + esc(idea.work_start_date || '') + '"><button class="btn ghost sm" type="button" id="w-cleardate">Clear</button></div><small>The day you begin working on it. Shown on the Calendar.</small></div>' +
      '</section>' +
      '<section class="card"><div class="card-h"><h2>Checklist</h2><span class="num" id="w-cnt"></span></div><div id="w-prog" style="margin-bottom:10px"></div><div class="chk">' +
        CHECK.map(function (c) { return '<label><input type="checkbox" data-c="' + c[0] + '"' + (idea.checklist[c[0]] ? ' checked' : '') + '><span>' + esc(c[1]) + '</span></label>'; }).join('') + '</div></section>' +
      '<section class="card"><h2 style="margin-bottom:6px">' + (idea.archived ? 'Archived' : 'Archive') + '</h2><p style="margin:0 0 12px;color:var(--muted);font-size:13.5px">' + (idea.archived ? 'This idea is hidden from lists, the board and the calendar. Nothing was deleted.' : 'Hide this idea from lists, the board and the calendar. Nothing is deleted, and you can bring it back any time.') + '</p><button class="btn ghost sm" type="button" id="w-arch">' + (idea.archived ? 'Restore from archive' : 'Archive this idea') + '</button></section>' +
      '</div></div></div>';

    var $save = $('#w-save');
    function saving() { $save.textContent = 'Saving\u2026'; }
    function saved() { $save.textContent = 'Saved \u2713 ' + clock(); }
    function patch(body, keepalive) {
      saving();
      return api('PATCH', '/api/ideas/' + id, body, { keepalive: keepalive }).then(function (u) { idea = u; saved(); badges(); return u; }).catch(function (e) { $save.textContent = 'Not saved'; fail(e); throw e; });
    }
    function badges() {
      $('#w-badges').innerHTML = stageBadge(idea.stage) + prBadge(idea.priority) + (idea.series ? '<span class="badge">' + esc(idea.series) + '</span>' : '') + (isOverdue(idea) ? '<span class="badge warn">Start date passed</span>' : '') + (idea.archived ? '<span class="badge tag-arch">Archived</span>' : '') + (idea.published_at && idea.stage === 'Published' ? '<span class="badge st-pub">Published ' + esc(fmtTime(idea.published_at)) + '</span>' : '');
      var n = done(idea); $('#w-cnt').textContent = n + ' of 10 done'; $('#w-prog').innerHTML = progress(idea);
      var l = $('#w-link').value.trim(), o = $('#w-open');
      if (/^https?:\/\//i.test(l)) { o.href = l; o.removeAttribute('aria-disabled'); o.style.opacity = ''; o.style.pointerEvents = ''; } else { o.removeAttribute('href'); o.style.opacity = '.45'; o.style.pointerEvents = 'none'; o.setAttribute('aria-disabled', 'true'); }
    }
    function counts() { $$('[data-count]').forEach(function (c) { var v = $('#' + c.dataset.count).value.length; c.textContent = v + ' / ' + c.dataset.max + ' characters'; c.style.color = v > c.dataset.max ? 'var(--amber)' : ''; }); }
    badges(); counts();

    // Title
    $('#w-title').addEventListener('input', function (e) {
      var v = e.target.value.trim();
      if (!v) { $save.textContent = 'Title cannot be empty'; return; }
      saving(); queueSave('idea-title', function (k) { return patch({ title: v }, k).then(function () { document.title = v + ' \u00b7 Creator Studio'; }); });
    });
    $('#w-title').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.target.blur(); });
    // Text fields
    $$('[data-k]').forEach(function (f) {
      f.addEventListener('input', function () {
        counts(); saving();
        if (f.id === 'w-link') badges();
        var k = f.dataset.k; queueSave('idea-' + k, function (ka) { var b = {}; b[k] = f.value; return patch(b, ka); });
      });
    });
    $('#w-stage').onchange = function (e) { var old = idea.stage, s = e.target.value; patch({ stage: s }).then(function () { toast('Moved to ' + s, { action: { label: 'Undo', fn: function () { patch({ stage: old }).then(function () { $('#w-stage').value = old; toast('Moved back to ' + old); }); } } }); }); };
    $('#w-pr').onchange = function (e) { patch({ priority: e.target.value }).then(function () { toast('Priority set to ' + e.target.value); }); };
    $('#w-date').onchange = function (e) { var v = e.target.value || null; patch({ work_start_date: v }).then(function () { toast(v ? 'Work start date: ' + fmtDay(v) : 'Moved to Unscheduled'); }); };
    $('#w-cleardate').onclick = function () { $('#w-date').value = ''; patch({ work_start_date: null }).then(function () { toast('Date cleared. Idea is now Unscheduled.'); }); };
    $$('[data-c]').forEach(function (c) { c.onchange = function () { var cl = {}; $$('[data-c]').forEach(function (x) { cl[x.dataset.c] = x.checked; }); patch({ checklist: cl }); }; });
    $('#w-arch').onclick = function () {
      var to = !idea.archived;
      patch({ archived: to }).then(function () { toast(to ? 'Idea archived. Find it under Ideas \u2192 Show archived.' : 'Idea restored from archive'); viewIdea(id); });
    };

    // Title options
    function drawOpts() {
      var box = $('#w-opts');
      box.innerHTML = opts.length ? opts.map(function (o, k) {
        return '<div class="opt-row"><input class="in" data-o="' + k + '" value="' + esc(o) + '" maxlength="300" placeholder="Title option ' + (k + 1) + '" aria-label="Title option ' + (k + 1) + '"><button class="btn ghost sm" type="button" data-use="' + k + '">Use as title</button><button class="btn danger sm" type="button" data-rm="' + k + '" aria-label="Remove title option ' + (k + 1) + '">Remove</button></div>';
      }).join('') : '<div class="empty sm">No title options yet. Add two or three to compare.</div>';
      $$('[data-o]', box).forEach(function (inp) { inp.oninput = function () { opts[+inp.dataset.o] = inp.value; saving(); queueSave('idea-opts', function (k) { return patch({ title_options: opts }, k); }); }; });
      $$('[data-use]', box).forEach(function (b) { b.onclick = function () { var v = (opts[+b.dataset.use] || '').trim(); if (!v) return toast('This option is empty', { error: true }); $('#w-title').value = v; patch({ title: v }).then(function () { toast('Main title updated'); document.title = v + ' \u00b7 Creator Studio'; }); }; });
      $$('[data-rm]', box).forEach(function (b) { b.onclick = function () { opts.splice(+b.dataset.rm, 1); drawOpts(); patch({ title_options: opts }).then(function () { toast('Title option removed'); }); }; });
    }
    drawOpts();
    $('#w-addopt').onclick = function () { opts.push(''); drawOpts(); var all = $$('[data-o]'); all[all.length - 1].focus(); };

    // Documents
    function drawDocs() {
      var docs = idea.documents || [];
      var quick = '<div class="quick" style="margin-top:' + (docs.length ? '14px' : '0') + '">' + DOC_TYPES.map(function (t) { return '<button class="btn ghost sm" type="button" data-nd="' + esc(t) + '">+ ' + esc(t === 'Custom' ? 'Custom document' : t) + '</button>'; }).join('') + '</div>';
      $('#w-docs').innerHTML = (docs.length ? '<div class="docs">' + docs.map(function (d) {
        var mins = Math.max(1, Math.round((Number(d.word_count) || 0) / (d.type === 'Script' ? 150 : 200)));
        return '<a class="doc" href="#/doc/' + d.id + '"><span class="k">' + esc(d.type) + '</span><b>' + esc(d.title) + '</b><small>' + (Number(d.word_count) || 0) + ' words' + (d.word_count ? ' \u00b7 ~' + mins + ' min ' + (d.type === 'Script' ? 'spoken' : 'read') : '') + '</small><small>Edited ' + esc(fmtTime(d.updated_at)) + '</small></a>';
      }).join('') + '</div>' : '<div class="empty sm" style="margin-bottom:14px">No documents yet. Start with Research or Script below.</div>') + quick;
      $$('[data-nd]').forEach(function (b) { b.onclick = function () { newDoc(id, b.dataset.nd); }; });
    }
    drawDocs();
    $('#w-newdoc').onclick = function () { newDocModal(id); };
  });
}
function newDoc(ideaId, type, title) {
  if (type === 'Custom' && !title) return newDocModal(ideaId, 'Custom');
  api('POST', '/api/ideas/' + ideaId + '/documents', { type: type, title: title || type }).then(function (d) { toast('Document created: ' + d.title); location.hash = '#/doc/' + d.id; }).catch(fail);
}
function newDocModal(ideaId, preset) {
  var chosen = preset || 'Script';
  openModal({
    title: 'New document', sub: 'Pick a type. It opens as its own page and saves automatically.', ok: 'Create and open',
    body: '<div class="types" role="group" aria-label="Document type">' + DOC_TYPES.map(function (t) { return '<button type="button" data-t="' + esc(t) + '" aria-pressed="' + (t === chosen) + '">' + esc(t) + '</button>'; }).join('') + '</div>' +
      '<div class="field"><label for="nd-name">Document name</label><input class="in" id="nd-name" name="nm" maxlength="200" placeholder="' + esc(chosen) + '"><small>Optional for standard types. Needed for Custom.</small></div>',
    onMount: function (f) {
      $$('[data-t]', f).forEach(function (b) { b.onclick = function () { chosen = b.dataset.t; $$('[data-t]', f).forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); f.nm.placeholder = chosen === 'Custom' ? 'e.g. Sponsor notes' : chosen; f.nm.focus(); }; });
      if (preset === 'Custom') f.nm.focus();
    },
    onOk: function (f) {
      var name = f.nm.value.trim();
      if (chosen === 'Custom' && !name) { toast('Please give the custom document a name', { error: true }); f.nm.focus(); return false; }
      newDoc(ideaId, chosen, name || chosen);
    }
  });
}

// ---------- Document editor ----------
var editor = null;
function viewDoc(id) {
  return api('GET', '/api/documents/' + id).then(function (doc) {
    document.title = doc.title + ' \u00b7 Creator Studio';
    var isScript = doc.type === 'Script';
    $app.innerHTML = '<div class="page wide"><div class="ed-top"><div class="ed-bar">' +
      '<a class="btn ghost sm" href="#/idea/' + doc.idea_id + '">\u2190 Back to idea</a>' +
      '<div style="min-width:0;flex:1"><div class="crumb" style="margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><a href="#/idea/' + doc.idea_id + '">' + esc(doc.idea ? doc.idea.title : 'Idea') + '</a> / ' + esc(doc.type) + '</div></div>' +
      '<div class="meta"><span><b id="d-words">0</b> words</span><span id="d-time"></span><span class="savestate" id="d-save">All changes saved</span></div></div>' +
      '<div class="tb" id="d-tb" role="toolbar" aria-label="Formatting"></div></div>' +
      '<div class="paper"><input class="doc-title" id="d-title" value="' + esc(doc.title) + '" maxlength="200" aria-label="Document name">' +
      '<div class="rte" id="d-body" data-ph="Start writing\u2026 Tip: type # and a space for a heading, - for a list, [] for a to-do." aria-label="Document text" role="textbox" aria-multiline="true"></div>' +
      '<div style="border-top:1px solid var(--line);padding-top:16px;margin-top:20px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><span class="hint" style="text-align:left">Saves automatically. Press <kbd>Ctrl</kbd>+<kbd>S</kbd> to save right now.</span><button class="btn danger sm" type="button" id="d-del">Delete this document</button></div></div></div>';
    var $save = $('#d-save');
    var tag = doc.content_tag, running = null; // tag = fingerprint of the text we last loaded/saved
    function stats() {
      var w = editor.words();
      $('#d-words').textContent = w.toLocaleString('en-GB');
      var rm = Math.max(1, Math.round(w / 200)), sm = Math.max(1, Math.round(w / 150));
      $('#d-time').textContent = !w ? '' : isScript ? '~' + sm + ' min spoken \u00b7 ~' + rm + ' min read' : '~' + rm + ' min read';
    }
    function saveBody(keepalive) {
      // One save at a time, so each save carries the fingerprint returned by the previous one.
      function go() {
        $save.textContent = 'Saving\u2026';
        var html = editor.getHTML();
        return api('PATCH', '/api/documents/' + id, { content: html, word_count: editor.words(), base_tag: tag }, { keepalive: keepalive && html.length < 60000 })
          .then(function (r) { if (r && r.content_tag) tag = r.content_tag; $save.textContent = 'Saved \u2713 ' + clock(); }).catch(function (e) { $save.textContent = 'Not saved'; fail(e); });
      }
      var p = running ? running.then(go, go) : go();
      running = p;
      var clear = function () { if (running === p) running = null; };
      p.then(clear, clear);
      return p;
    }
    editor = RichEditor.create({
      el: $('#d-body'), toolbar: $('#d-tb'), html: doc.content,
      onChange: function () { stats(); $save.textContent = 'Typing\u2026'; queueSave('doc-body', saveBody, 800); },
      askLink: function (cur, cb) {
        var answered = false;
        openModal({ title: 'Add a link', sub: 'Paste a web address. Leave it empty to remove the link.', ok: 'Save link', body: '<div class="field"><label for="lk">Link address</label><input class="in" id="lk" name="lk" value="' + esc(cur || '') + '" placeholder="https://..." autofocus></div>',
          onOk: function (f) { answered = true; setTimeout(function () { cb(f.lk.value); }, 0); }, onCancel: function () { if (!answered) cb(null); } });
      }
    });
    stats();
    $('#d-title').addEventListener('input', function (e) {
      var v = e.target.value.trim(); if (!v) { $save.textContent = 'Name cannot be empty'; return; }
      $save.textContent = 'Typing\u2026';
      queueSave('doc-title', function (k) { return api('PATCH', '/api/documents/' + id, { title: v }, { keepalive: k }).then(function () { $save.textContent = 'Saved \u2713 ' + clock(); document.title = v + ' \u00b7 Creator Studio'; }).catch(fail); });
    });
    $('#d-title').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); editor.focus(); } });
    $('#d-del').onclick = function () {
      confirmBox({ title: 'Delete "' + doc.title + '"?', sub: 'This removes the document from this idea.', body: '<div class="alert warn"><b>Good to know:</b> a safety backup is saved first, so you can still get it back from Backup &amp; settings.</div>', ok: 'Delete document', danger: true })
        .then(function (ok) { if (!ok) return; ['doc-body', 'doc-title'].forEach(function (k) { if (pending[k]) { clearTimeout(pending[k].t); delete pending[k]; } }); api('DELETE', '/api/documents/' + id).then(function () { toast('Document deleted (safety backup saved)'); location.hash = '#/idea/' + doc.idea_id; }).catch(fail); });
    };
    if (!doc.content) editor.focus();
  });
}

// ---------- Published library ----------
var libFilter = { q: '', archived: false };
function viewLibrary() {
  return api('GET', '/api/ideas').then(function (all) {
    var pub = all.filter(function (i) { return i.stage === 'Published'; });
    $app.innerHTML = '<div class="page">' + header({ title: 'Published library', sub: 'Every video you have published, with its link. Published videos can be archived, but never deleted.' }) +
      '<div class="tools"><input class="in search" type="search" id="l-q" placeholder="Search published videos" value="' + esc(libFilter.q) + '" aria-label="Search published videos"><button type="button" class="chip" id="l-ar" aria-pressed="' + libFilter.archived + '">Show archived</button></div><div id="llist"></div></div>';
    function draw() {
      var q = libFilter.q.toLowerCase();
      var rows = pub.filter(function (i) { return !!i.archived === libFilter.archived && (!q || (i.title + ' ' + i.series + ' ' + i.tags).toLowerCase().indexOf(q) >= 0); })
        .sort(function (a, b) { return (b.published_at || '').localeCompare(a.published_at || ''); });
      var box = $('#llist');
      if (!pub.length) { box.innerHTML = emptyBox('No published videos yet', 'When a video goes live, move it to the Published stage on the Pipeline board. It will appear here.', '<a class="btn" href="#/board">Open Pipeline board</a>'); return; }
      if (!rows.length) { box.innerHTML = emptyBox(libFilter.archived ? 'No archived videos' : 'Nothing matches', libFilter.archived ? 'Archived published videos appear here.' : 'Try a different search word.', ''); return; }
      box.innerHTML = '<table class="tbl"><thead><tr><th>Video</th><th>Published on</th><th>Checklist</th><th style="text-align:right">Actions</th></tr></thead><tbody>' + rows.map(function (i) {
        var link = /^https?:\/\//i.test(i.video_link) ? '<a class="btn sm" href="' + esc(i.video_link) + '" target="_blank" rel="noopener" data-stop>Watch on YouTube</a>' : '<a class="btn ghost sm" href="#/idea/' + i.id + '" data-stop>Add video link</a>';
        return '<tr tabindex="0" data-id="' + i.id + '"><td><div class="t">' + esc(i.title) + '</div>' + (i.series ? '<div class="sub">' + esc(i.series) + '</div>' : '') + '</td><td class="num">' + esc(i.published_at ? fmtTime(i.published_at) : '\u2014') + '</td><td style="width:150px">' + progress(i) + '</td><td><div class="row end">' + link + '<button class="btn ghost sm" type="button" data-arch="' + i.id + '" data-stop>' + (i.archived ? 'Restore' : 'Archive') + '</button></div></td></tr>';
      }).join('') + '</tbody></table>';
      $$('tbody tr', box).forEach(function (tr) { tr.onclick = function (e) { if (!e.target.closest('[data-stop]')) openIdea(tr.dataset.id); }; tr.onkeydown = function (e) { if (e.key === 'Enter' && e.target === tr) openIdea(tr.dataset.id); }; });
      $$('[data-arch]', box).forEach(function (b) { b.onclick = function () {
        var i = pub.filter(function (x) { return String(x.id) === b.dataset.arch; })[0], to = !i.archived;
        api('PATCH', '/api/ideas/' + i.id, { archived: to }).then(function () { toast(to ? 'Archived. Turn on "Show archived" to see it.' : 'Restored to the library'); viewLibrary(); }).catch(fail);
      }; });
    }
    $('#l-q').oninput = function (e) { libFilter.q = e.target.value; draw(); };
    $('#l-ar').onclick = function (e) { libFilter.archived = !libFilter.archived; e.target.setAttribute('aria-pressed', libFilter.archived); draw(); };
    draw();
  });
}

// ---------- Backup & settings ----------
function viewSettings() {
  return api('GET', '/api/backups').then(function (b) {
    var mode = getTheme();
    $app.innerHTML = '<div class="page">' + header({ title: 'Backup & settings', sub: 'Keep your work safe, restore an older copy, and choose how the app looks.', action: '<button class="btn" type="button" id="s-backup">Backup now</button>' }) +
      '<div class="grid" style="gap:20px">' +
      '<section class="card"><div class="card-h"><div><h2>Backups</h2><p>A copy is saved automatically every time the app starts and once a day. The newest 30 automatic copies are kept. Manual copies are never removed.</p></div><button class="btn ghost" type="button" id="s-export">Export everything as JSON</button></div>' +
        '<dl class="kv" style="margin:0 0 18px"><dt>Last backup</dt><dd>' + esc(fmtTime(b.last_backup_at)) + '</dd><dt>Backups folder</dt><dd class="mono" style="font-size:13px">' + esc(b.folder) + '</dd><dt>Your data file</dt><dd class="mono" style="font-size:13px">' + esc(b.db_file) + '</dd></dl>' +
        (b.backups.length ? '<table class="tbl"><thead><tr><th>Saved on</th><th>Type</th><th>Size</th><th style="text-align:right">Action</th></tr></thead><tbody>' + b.backups.map(function (x) {
          return '<tr style="cursor:default"><td class="num">' + esc(fmtTime(x.created)) + '</td><td>' + esc(BACKUP_KIND[x.kind] || x.kind) + '</td><td class="num">' + fmtSize(x.size) + '</td><td><div class="row end"><button class="btn danger sm" type="button" data-restore="' + esc(x.name) + '" data-when="' + esc(fmtTime(x.created)) + '">Restore this copy</button></div></td></tr>';
        }).join('') + '</tbody></table>' : '<div class="empty sm">No backups yet. Click "Backup now".</div>') +
      '</section>' +
      '<section class="card"><div class="card-h"><div><h2>Appearance</h2><p>"Match my computer" follows the light or dark setting of your computer.</p></div></div>' +
        '<div class="seg" role="group" aria-label="Theme"><button type="button" data-th="system" aria-pressed="' + (mode === 'system') + '">Match my computer</button><button type="button" data-th="light" aria-pressed="' + (mode === 'light') + '">Light</button><button type="button" data-th="dark" aria-pressed="' + (mode === 'dark') + '">Dark</button></div>' +
      '</section></div></div>';
    $('#s-backup').onclick = function (e) {
      e.target.disabled = true; e.target.textContent = 'Saving backup\u2026';
      api('POST', '/api/backups').then(function (r) { toast('Backup saved: ' + r.name); viewSettings(); }).catch(function (err) { fail(err); e.target.disabled = false; e.target.textContent = 'Backup now'; });
    };
    $('#s-export').onclick = function () { location.href = '/api/export'; toast('Export started. Check your Downloads folder.'); };
    $$('[data-th]').forEach(function (x) { x.onclick = function () { setTheme(x.dataset.th); viewSettings(); toast('Theme updated'); }; });
    $$('[data-restore]').forEach(function (x) { x.onclick = function () { restoreFlow(x.dataset.restore, x.dataset.when); }; });
  });
}
function restoreFlow(name, when) {
  openModal({
    title: 'Restore the copy from ' + when + '?', ok: 'Yes, restore this copy', danger: true,
    body: '<div class="alert warn"><b>Warning:</b> all your current ideas and documents will be replaced by this older copy. Anything you changed after ' + esc(when) + ' will not be in it.</div>' +
      '<p style="margin:0 0 14px;font-size:14px;color:var(--muted)">To keep you safe, the app first saves a copy of your current data (named "Safety copy before restore"). If you change your mind, restore that copy.</p>' +
      '<label style="display:flex;gap:10px;align-items:center;font-weight:600;font-size:14px;cursor:pointer"><input type="checkbox" name="sure" style="width:17px;height:17px;accent-color:var(--accent)"> I understand, replace my current data</label>',
    onMount: function (f) { var ok = $('[data-ok]', f); ok.disabled = true; f.sure.onchange = function () { ok.disabled = !f.sure.checked; }; },
    onOk: function (f) {
      if (!f.sure.checked) return false;
      api('POST', '/api/restore', { name: name }).then(function () { toast('Restored. Your data is now the copy from ' + when + '.'); viewSettings(); }).catch(fail);
    }
  });
}

// ---------- Theme ----------
function getTheme() { try { return localStorage.getItem('cs-theme') || 'system'; } catch (e) { return 'system'; } }
function effectiveTheme() { var m = getTheme(); return m === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : m; }
function setTheme(m) {
  try { localStorage.setItem('cs-theme', m); } catch (e) {}
  if (m === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', m);
  themeLabel();
}
function themeLabel() { $('#themeBtn').textContent = effectiveTheme() === 'dark' ? 'Switch to light' : 'Switch to dark'; }
$('#themeBtn').onclick = function () { setTheme(effectiveTheme() === 'dark' ? 'light' : 'dark'); toast(effectiveTheme() === 'dark' ? 'Dark mode on' : 'Light mode on'); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themeLabel);
themeLabel();

// ---------- Router ----------
var ROUTES = { dashboard: viewDashboard, ideas: viewIdeas, board: viewBoard, calendar: viewCalendar, idea: viewIdea, doc: viewDoc, library: viewLibrary, settings: viewSettings };
var NAV_OF = { idea: 'ideas', doc: 'ideas' };
var TITLES = { dashboard: 'Dashboard', ideas: 'Ideas', board: 'Pipeline board', calendar: 'Calendar', library: 'Published library', settings: 'Backup & settings' };
var routing = 0;
function route() {
  var my = ++routing;
  var parts = (location.hash || '#/dashboard').replace(/^#\/?/, '').split('/');
  var name = ROUTES[parts[0]] ? parts[0] : 'dashboard';
  return flushSaves().then(function () {
    if (my !== routing) return;
    if (editor) { editor.destroy(); editor = null; }
    $$('#nav a').forEach(function (a) { a.classList.toggle('on', a.dataset.r === (NAV_OF[name] || name)); a.toggleAttribute('aria-current', a.dataset.r === (NAV_OF[name] || name)); });
    if (TITLES[name]) document.title = TITLES[name] + ' \u00b7 Creator Studio';
    return ROUTES[name](parts[1]).then(function () { if (my === routing) window.scrollTo(0, 0); });
  }).catch(function (e) {
    $app.innerHTML = '<div class="page">' + emptyBox('Could not open this page', e.message, '<a class="btn" href="#/dashboard">Go to Dashboard</a>') + '</div>';
  });
}
window.addEventListener('hashchange', route);
document.addEventListener('keydown', function (e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); flushSaves().then(function () { toast('Saved'); }); return; }
  if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey || $modal.open) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); addIdea(); }
});
if (!location.hash) history.replaceState(null, '', '#/dashboard');
route();
})();
