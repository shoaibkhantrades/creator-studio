/* Creator Studio - rich text editor (no extra packages) */
(function () {
  'use strict';
  var ALLOWED = { P:1, H1:1, H2:1, H3:1, STRONG:1, EM:1, U:1, S:1, MARK:1, CODE:1, PRE:1, BLOCKQUOTE:1, UL:1, OL:1, LI:1, A:1, HR:1, BR:1, TABLE:1, THEAD:1, TBODY:1, TR:1, TD:1, TH:1 };
  var RENAME = { B:'STRONG', I:'EM', STRIKE:'S', DEL:'S', H4:'H3', H5:'H3', H6:'H3', DIV:'P', SECTION:'P', ARTICLE:'P', HEADER:'P', FOOTER:'P', MAIN:'P', NAV:'P', ASIDE:'P', FIGURE:'P', FIGCAPTION:'P', ADDRESS:'P', CENTER:'P', DL:'P', DT:'P', DD:'P', DETAILS:'P', SUMMARY:'P', FIELDSET:'P', TFOOT:'TBODY' };
  var DROP = { SCRIPT:1, STYLE:1, META:1, LINK:1, TITLE:1, IFRAME:1, OBJECT:1, EMBED:1, SVG:1, NOSCRIPT:1, TEMPLATE:1, FORM:1, INPUT:1, BUTTON:1, SELECT:1, TEXTAREA:1, IMG:1, VIDEO:1, AUDIO:1 };

  function sanitize(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html || '');
    clean(t.content);
    var d = document.createElement('div');
    d.appendChild(t.content.cloneNode(true));
    return d.innerHTML;
  }
  function clean(node) {
    var kids = Array.prototype.slice.call(node.childNodes);
    kids.forEach(function (n) {
      if (n.parentNode !== node) return; // already moved by an earlier step
      if (n.nodeType === 3) return;
      if (n.nodeType !== 1) { n.remove(); return; }
      var tag = n.tagName.toUpperCase();
      if (DROP[tag]) { n.remove(); return; }
      // Google Docs wraps everything in <b style="font-weight:normal">
      if (tag === 'B' && /font-weight:\s*(normal|400)/i.test(n.getAttribute('style') || '')) { unwrap(n); clean(node); return; }
      if (RENAME[tag]) n = rename(n, RENAME[tag]);
      tag = n.tagName.toUpperCase();
      clean(n);
      if (!ALLOWED[tag]) { unwrap(n); return; }
      if (tag === 'P' && n.querySelector('p,ul,ol,blockquote,pre,table,hr,h1,h2,h3')) { unwrap(n); return; }
      if (tag === 'P' && node.nodeType === 1 && node.tagName === 'LI') { if (/^(P|DIV)$/.test((n.nextElementSibling || {}).tagName || '')) n.appendChild(document.createElement('br')); unwrap(n); return; }
      var keep = {};
      if (tag === 'A') { var h = n.getAttribute('href') || ''; if (/^(https?:|mailto:)/i.test(h.trim())) keep.href = h.trim(); }
      if (tag === 'LI' && n.getAttribute('data-checked') === 'true') keep['data-checked'] = 'true';
      if (tag === 'UL' && n.classList.contains('checklist')) keep['class'] = 'checklist';
      Array.prototype.slice.call(n.attributes).forEach(function (a) { n.removeAttribute(a.name); });
      Object.keys(keep).forEach(function (k) { n.setAttribute(k, keep[k]); });
      if (tag === 'A' && keep.href) { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
    });
  }
  function unwrap(n) { var p = n.parentNode; while (n.firstChild) p.insertBefore(n.firstChild, n); p.removeChild(n); }
  function rename(n, tag) { var r = document.createElement(tag); Array.prototype.slice.call(n.attributes).forEach(function (a) { r.setAttribute(a.name, a.value); }); while (n.firstChild) r.appendChild(n.firstChild); n.parentNode.replaceChild(r, n); return r; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }

  function countWords(text) { var m = String(text || '').trim().split(/\s+/).filter(Boolean); return m.length; }

  var TOOLS = [
    { type: 'select' },
    { sep: 1 },
    { cmd: 'bold', label: 'B', title: 'Bold (Ctrl+B)', style: 'font-weight:800' },
    { cmd: 'italic', label: 'I', title: 'Italic (Ctrl+I)', style: 'font-style:italic' },
    { cmd: 'underline', label: 'U', title: 'Underline (Ctrl+U)', style: 'text-decoration:underline' },
    { cmd: 'strikeThrough', label: 'S', title: 'Strikethrough (Ctrl+Shift+X)', style: 'text-decoration:line-through' },
    { cmd: 'mark', label: 'Highlight', title: 'Highlight text (Ctrl+Shift+H)' },
    { cmd: 'code', label: 'Code', title: 'Inline code (Ctrl+E)' },
    { sep: 1 },
    { cmd: 'insertUnorderedList', label: '\u2022 List', title: 'Bullet list (Ctrl+Shift+8)' },
    { cmd: 'insertOrderedList', label: '1. List', title: 'Numbered list (Ctrl+Shift+7)' },
    { cmd: 'checklist', label: '\u2610 To-do', title: 'To-do list with checkboxes (Ctrl+Shift+9)' },
    { sep: 1 },
    { cmd: 'link', label: 'Link', title: 'Add or edit link (Ctrl+K)' },
    { cmd: 'table', label: 'Table', title: 'Insert a table' },
    { cmd: 'hr', label: 'Line', title: 'Insert a divider line' },
    { sep: 1 },
    { cmd: 'clear', label: 'Clear format', title: 'Remove formatting from selection' },
    { cmd: 'undo', label: 'Undo', title: 'Undo (Ctrl+Z)' },
    { cmd: 'redo', label: 'Redo', title: 'Redo (Ctrl+Y)' }
  ];
  var BLOCKS = [['p', 'Normal text'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['blockquote', 'Quote'], ['pre', 'Code block']];

  function create(opts) {
    var el = opts.el, tb = opts.toolbar, onChange = opts.onChange || function () {};
    el.contentEditable = 'true';
    el.spellcheck = true;
    el.innerHTML = sanitize(opts.html || '');
    function ensureBlock() {
      var BL = /^(P|H1|H2|H3|UL|OL|BLOCKQUOTE|PRE|TABLE|HR)$/, run = null;
      Array.prototype.slice.call(el.childNodes).forEach(function (n) {
        if (n.nodeType === 1 && BL.test(n.tagName)) { run = null; return; }
        if (n.nodeType === 3 && !n.textContent.trim()) { if (run) run.appendChild(n); else n.remove(); return; }
        if (!run) { run = document.createElement('p'); el.insertBefore(run, n); }
        run.appendChild(n);
      });
      if (!el.hasChildNodes()) el.innerHTML = '<p><br></p>';
    }
    ensureBlock();
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false); } catch (e) {}

    // Toolbar
    var h = '';
    TOOLS.forEach(function (t) {
      if (t.sep) h += '<span class="sep" aria-hidden="true"></span>';
      else if (t.type === 'select') h += '<select data-block aria-label="Text style" title="Text style (Ctrl+Alt+0..3)">' + BLOCKS.map(function (b) { return '<option value="' + b[0] + '">' + b[1] + '</option>'; }).join('') + '</select>';
      else h += '<button type="button" data-cmd="' + t.cmd + '" title="' + esc(t.title) + '" aria-label="' + esc(t.title) + '"' + (t.style ? ' style="' + t.style + '"' : '') + '>' + esc(t.label) + '</button>';
    });
    tb.innerHTML = h;
    tb.addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
    tb.addEventListener('click', function (e) { var b = e.target.closest('button[data-cmd]'); if (b) run(b.getAttribute('data-cmd')); });
    var sel = tb.querySelector('[data-block]');
    sel.addEventListener('change', function () { el.focus(); restore(); block(sel.value); });

    var saved = null;
    function save() { var s = getSelection(); if (s.rangeCount && el.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); }
    function restore() { if (!saved) return; var s = getSelection(); s.removeAllRanges(); s.addRange(saved); }
    function exec(c, v) { el.focus(); document.execCommand(c, false, v == null ? null : v); changed(); }
    function changed() { normalize(); refresh(); onChange(); }
    // Browsers sometimes put lists inside a paragraph. Lift them out so the document stays clean.
    function normalize() {
      el.querySelectorAll('p,h1,h2,h3').forEach(function (p) {
        if (p.querySelector('ul,ol,p,blockquote,h1,h2,h3,pre,table,hr')) unwrap(p);
      });
      if (!el.querySelector('p,h1,h2,h3,ul,ol,blockquote,pre,table,hr')) {
        var t0 = el.textContent;
        el.innerHTML = '<p>' + (t0 ? esc(t0) : '<br>') + '</p>';
        if (t0) caretEnd(el.firstChild); else caretStart(el.firstChild);
      }
    }
    function caretEnd(node) { var r = document.createRange(); r.selectNodeContents(node); r.collapse(false); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    function caretStart(node) { var r = document.createRange(); r.setStart(node, 0); r.collapse(true); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }

    function block(tag) {
      var cur = currentBlock();
      var q0 = (tag === 'blockquote' || tag === 'p') && closest('BLOCKQUOTE');
      if (q0) {
        var keep = (cur && cur !== q0) ? cur : null;
        if (q0.querySelector('p,h1,h2,h3,ul,ol,pre,table')) unwrap(q0); else keep = rename(q0, 'P');
        if (keep) caretEnd(keep);
        return changed();
      }
      if (cur && cur.tagName.toLowerCase() === tag && tag !== 'p') tag = 'p';
      if (cur && cur.tagName === 'LI') { var lst = closest('OL') || closest('UL'); el.focus(); document.execCommand(lst && lst.tagName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList'); }
      exec('formatBlock', '<' + tag + '>');
    }
    function currentBlock() {
      var s = getSelection(); if (!s.rangeCount) return null;
      var n = s.anchorNode; if (!el.contains(n)) return null;
      while (n && n !== el) { if (n.nodeType === 1 && /^(P|H1|H2|H3|BLOCKQUOTE|PRE|LI)$/.test(n.tagName)) return n; n = n.parentNode; }
      return null;
    }
    function closest(tag) {
      var s = getSelection(); if (!s.rangeCount) return null;
      var n = s.anchorNode; while (n && n !== el) { if (n.nodeType === 1 && n.tagName === tag) return n; n = n.parentNode; }
      return null;
    }
    function wrapInline(tag) {
      var found = closest(tag.toUpperCase());
      if (found) { unwrap(found); changed(); return; }
      var s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
      var rg = s.getRangeAt(0);
      try { var w = document.createElement(tag); rg.surroundContents(w); s.removeAllRanges(); var r2 = document.createRange(); r2.selectNodeContents(w); s.addRange(r2); return changed(); } catch (err) {}
      var d = document.createElement('div'); d.appendChild(s.getRangeAt(0).cloneContents());
      exec('insertHTML', '<' + tag + '>' + d.innerHTML + '</' + tag + '>');
    }
    function checklist() {
      var ul = closest('UL');
      if (ul && ul.classList.contains('checklist')) { exec('insertUnorderedList'); return; }
      if (ul) { ul.classList.add('checklist'); changed(); return; }
      var b = currentBlock();
      if (b && b.tagName !== 'LI') {
        var list = document.createElement('ul'); list.className = 'checklist';
        var li = document.createElement('li');
        while (b.firstChild) li.appendChild(b.firstChild);
        if (!li.firstChild) li.appendChild(document.createElement('br'));
        list.appendChild(li); b.parentNode.replaceChild(list, b); caretEnd(li);
        return changed();
      }
      exec('insertUnorderedList');
      var n = closest('UL'); if (n) n.classList.add('checklist');
      changed();
    }
    function run(c) {
      el.focus();
      if (c === 'mark') return wrapInline('mark');
      if (c === 'code') return wrapInline('code');
      if (c === 'checklist') return checklist();
      if (c === 'hr') return exec('insertHorizontalRule');
      if (c === 'clear') { exec('removeFormat'); var a = closest('MARK') || closest('CODE'); if (a) unwrap(a); return changed(); }
      if (c === 'table') return exec('insertHTML', '<table><thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead><tbody><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><p><br></p>');
      if (c === 'link') {
        save();
        var a2 = closest('A'), cur = a2 ? a2.getAttribute('href') : '';
        var ask = opts.askLink || function (v, cb) { cb(window.prompt('Paste the link (https://...)', v || 'https://')); };
        ask(cur, function (url) {
          el.focus(); restore();
          if (url === null || url === undefined) return;
          url = String(url).trim();
          if (!url) { if (a2) { unwrap(a2); changed(); } return; }
          if (!/^(https?:|mailto:)/i.test(url)) url = 'https://' + url;
          var s = getSelection();
          if (a2) { a2.setAttribute('href', url); changed(); }
          else if (s.isCollapsed) exec('insertHTML', '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(url) + '</a>&nbsp;');
          else exec('createLink', url);
        });
        return;
      }
      exec(c);
    }

    function refresh() {
      save(); if (!el.contains(getSelection().anchorNode)) return;
      tb.querySelectorAll('button[data-cmd]').forEach(function (b) {
        var c = b.getAttribute('data-cmd'), on = false;
        try {
          if (/^(bold|italic|underline|strikeThrough|insertUnorderedList|insertOrderedList)$/.test(c)) on = document.queryCommandState(c);
        } catch (e) {}
        if (c === 'insertUnorderedList' && on) { var u = closest('UL'); if (u && u.classList.contains('checklist')) on = false; }
        if (c === 'checklist') { var u2 = closest('UL'); on = !!(u2 && u2.classList.contains('checklist')); }
        if (c === 'mark') on = !!closest('MARK');
        if (c === 'code') on = !!closest('CODE');
        if (c === 'link') on = !!closest('A');
        b.classList.toggle('on', on);
      });
      var bl = currentBlock(), tag = bl ? bl.tagName.toLowerCase() : 'p';
      if (tag === 'li') { var p = bl.parentNode; tag = 'p'; }
      if (tag === 'p' && closest('BLOCKQUOTE')) tag = 'blockquote';
      sel.value = BLOCKS.some(function (x) { return x[0] === tag; }) ? tag : 'p';
    }
    document.addEventListener('selectionchange', refresh);

    // Markdown-style shortcuts: "# " heading, "- " list, "1. " numbered, "[] " to-do, "> " quote
    var MD = { '#': ['block', 'h1'], '##': ['block', 'h2'], '###': ['block', 'h3'], '-': ['cmd', 'insertUnorderedList'], '*': ['cmd', 'insertUnorderedList'], '1.': ['cmd', 'insertOrderedList'], '[]': ['cmd', 'checklist'], '[ ]': ['cmd', 'checklist'], '>': ['block', 'blockquote'], '```': ['block', 'pre'] };

    el.addEventListener('keydown', function (e) {
      var k = e.key, ctrl = e.ctrlKey || e.metaKey;
      if (e.isComposing || e.keyCode === 229) return; // Bangla/IME typing in progress
      if (ctrl && !e.shiftKey && !e.altKey && k.toLowerCase() === 'k') { e.preventDefault(); return run('link'); }
      if (ctrl && !e.shiftKey && !e.altKey && k.toLowerCase() === 'e') { e.preventDefault(); return run('code'); }
      if (ctrl && e.shiftKey && k.toLowerCase() === 'h') { e.preventDefault(); return run('mark'); }
      if (ctrl && e.shiftKey && k.toLowerCase() === 'x') { e.preventDefault(); return run('strikeThrough'); }
      if (ctrl && e.shiftKey && (k === '8' || k === '*')) { e.preventDefault(); return run('insertUnorderedList'); }
      if (ctrl && e.shiftKey && (k === '7' || k === '&')) { e.preventDefault(); return run('insertOrderedList'); }
      if (ctrl && e.shiftKey && (k === '9' || k === '(')) { e.preventDefault(); return run('checklist'); }
      if (ctrl && e.altKey && /^[0-3]$/.test(k)) { e.preventDefault(); return block(k === '0' ? 'p' : 'h' + k); }
      var cell = closest('TD') || closest('TH');
      if (k === 'Tab' && cell) {
        e.preventDefault();
        var tbl = cell.closest('table'), cells = Array.prototype.slice.call(tbl.querySelectorAll('td,th')), at = cells.indexOf(cell) + (e.shiftKey ? -1 : 1);
        if (at < 0) return;
        if (at >= cells.length) {
          var lastRow = tbl.rows[tbl.rows.length - 1], newRow = document.createElement('tr');
          for (var ci = 0; ci < lastRow.cells.length; ci++) { var nc = document.createElement('td'); nc.innerHTML = '<br>'; newRow.appendChild(nc); }
          lastRow.parentNode.appendChild(newRow);
          cells = Array.prototype.slice.call(tbl.querySelectorAll('td,th'));
          changed();
        }
        return caretStart(cells[at]);
      }
      if (k === 'Tab' && closest('LI')) { e.preventDefault(); return exec(e.shiftKey ? 'outdent' : 'indent'); }
      if (k === 'Tab' && closest('PRE')) { e.preventDefault(); return exec('insertText', '  '); }
      if (k === 'Enter' && !e.shiftKey) {
        var cb = currentBlock();
        var q = closest('BLOCKQUOTE') || closest('PRE');
        if (cb && q && !cb.textContent.trim() && (cb === q || (cb.parentNode === q && cb === q.lastElementChild))) {
          e.preventDefault();
          if (cb === q) return exec('formatBlock', '<p>');
          var np = document.createElement('p'); np.innerHTML = '<br>';
          q.parentNode.insertBefore(np, q.nextSibling); cb.remove();
          if (!q.firstElementChild) q.remove();
          caretStart(np); return changed();
        }
      }
      if (k === ' ' && !ctrl) {
        var s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return;
        var b = currentBlock(); if (!b || b.tagName !== 'P') return;
        var r = document.createRange(); r.setStart(b, 0); r.setEnd(s.anchorNode, s.anchorOffset);
        var pre = r.toString();
        if (!Object.prototype.hasOwnProperty.call(MD, pre)) return;
        e.preventDefault();
        s.removeAllRanges(); s.addRange(r);
        document.execCommand('delete');
        var act = MD[pre];
        if (act[0] === 'block') exec('formatBlock', '<' + act[1] + '>'); else run(act[1]);
      }
    });

    // Click the box of a to-do item to tick it
    el.addEventListener('mousedown', function (e) {
      var li = e.target.closest && e.target.closest('ul.checklist > li');
      if (!li || !el.contains(li) || e.button !== 0) return;
      var rect = li.getBoundingClientRect();
      if (e.clientX - rect.left <= 24) {
        e.preventDefault();
        if (li.getAttribute('data-checked') === 'true') li.removeAttribute('data-checked'); else li.setAttribute('data-checked', 'true');
        onChange();
      }
    });
    // Links open in a new tab with Ctrl+Click
    el.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a'); if (a && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); } });

    el.addEventListener('paste', function (e) {
      var cd = e.clipboardData; if (!cd) return;
      e.preventDefault();
      if (closest('PRE')) { document.execCommand('insertText', false, cd.getData('text/plain')); return changed(); }
      var html = cd.getData('text/html');
      if (html) document.execCommand('insertHTML', false, sanitize(html));
      else document.execCommand('insertText', false, cd.getData('text/plain'));
      changed();
    });
    var dragInside = false;
    el.addEventListener('dragstart', function () { dragInside = true; });
    el.addEventListener('dragend', function () { dragInside = false; });
    el.addEventListener('drop', function (e) { var inside = dragInside; dragInside = false; if (!inside) e.preventDefault(); }); // outside content must go through Paste (cleaner)
    el.addEventListener('input', function (e) {
      // A new to-do item starts unticked
      if (e.inputType === 'insertParagraph') { var li = closest('LI'); if (li) li.removeAttribute('data-checked'); }
      changed();
    });

    return {
      getHTML: function () { return sanitize(el.innerHTML); },
      getText: function () { return el.innerText || ''; },
      words: function () { return countWords(el.innerText); },
      focus: function () { el.focus(); },
      destroy: function () { document.removeEventListener('selectionchange', refresh); }
    };
  }

  window.RichEditor = { create: create, sanitize: sanitize, countWords: countWords };
})();
