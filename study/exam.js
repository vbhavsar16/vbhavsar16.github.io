// The timed exam screen.
(function () {
  const { esc } = window.Report;
  const BREAK_AFTER = { 1: 15, 2: 30, 3: 15, 5: 15 };
  const TUTORIAL_MIN = 15;
  const WARN = 300;

  function buildSteps(test) {
    const steps = [];
    test.sections.forEach((s, i) => {
      if (i === 0 || test.sections[i - 1].day !== s.day) steps.push({ t: 'tutorial', day: s.day, min: TUTORIAL_MIN });
      steps.push({ t: 'section', day: s.day, i, min: s.minutes });
      const next = test.sections[i + 1];
      if (!next) steps.push({ t: 'done' });
      else if (next.day !== s.day) steps.push({ t: 'dayend', day: s.day });
      else steps.push({ t: 'break', day: s.day, min: BREAK_AFTER[s.n] || 15 });
    });
    return steps;
  }

  const fmt = (s) => {
    s = Math.max(0, Math.ceil(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  function chartHtml(chart) {
    const W = 40;
    const row = (nums, y, up) => nums.map((n, i) => {
      const d = chart[n] || {}, x = 10 + i * W;
      let mark = '';
      if (d.s === 'missing') mark = `<path d="M${x + 4} ${y + 4}L${x + 32} ${y + 40}M${x + 32} ${y + 4}L${x + 4} ${y + 40}" stroke="#b00020" stroke-width="3"/>`;
      if (d.s === 'crown') mark = `<rect x="${x + 6}" y="${y + 6}" width="24" height="32" rx="6" fill="#d9a514"/>`;
      if (d.s === 'caries') mark = `<circle cx="${x + 18}" cy="${y + 22}" r="8" fill="#b00020"/>`;
      if (d.s === 'restored') mark = `<circle cx="${x + 18}" cy="${y + 22}" r="8" fill="#1f5fa8"/>`;
      if (d.s === 'rct') mark = `<path d="M${x + 18} ${y + 4}V${y + 40}" stroke="#1f5fa8" stroke-width="4"/>`;
      return `<rect x="${x}" y="${y}" width="36" height="44" rx="9" fill="#fff" stroke="#555"/>${mark}
        <text x="${x + 18}" y="${up ? y - 8 : y + 60}">${n}</text>${d.pd ? `<text x="${x + 18}" y="${up ? y - 26 : y + 78}" class="pd">${d.pd.map(Number).join(' ')}</text>` : ''}`;
    }).join('');
    const up = Array.from({ length: 16 }, (_, i) => i + 1), low = Array.from({ length: 16 }, (_, i) => 32 - i);
    return `<svg class="chart" viewBox="0 0 660 230" role="img" aria-label="Dental chart">${row(up, 44, true)}${row(low, 112, false)}</svg>
      <p class="legend"><span>X missing</span><span class="k gold">Crown</span><span class="k red">Caries</span><span class="k blue">Restoration</span><span>Vertical line: root canal</span><span>Small numbers: probing depths (mm)</span></p>`;
  }
  const img = (src) => (/^(data:image\/|https:\/\/)/.test(src) ? `<img class="figure" src="${esc(src)}" alt="Exhibit. Select to enlarge." tabindex="0" />` : '');
  const boxHtml = (box) => `<table class="pbox"><caption>Patient Box</caption><tbody>${box.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${Array.isArray(v) ? `<ul>${v.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : esc(v)}</td></tr>`).join('')}</tbody></table>`;

  // Case material and images, stacked, for the report.
  function contextHtml(test, it) {
    const c = it.caseId && test.cases[it.caseId];
    return (c ? boxHtml(c.box) + (c.tabs || []).map((t) => (t.chart ? chartHtml(t.chart) : img(t.image))).join('') : '') + (it.image ? img(it.image) : '');
  }

  // Marks are [start, end, kind] offsets into an element's text, so they survive re-rendering.
  function paint(el, marks) {
    for (const [from, to, kind] of marks) {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), hits = [];
      let at = 0, n;
      while ((n = walk.nextNode())) {
        const a = Math.max(from, at), b = Math.min(to, at + n.length);
        if (a < b) hits.push([n, a - at, b - at]);
        at += n.length;
      }
      hits.forEach(([node, a, b]) => {
        const r = document.createRange(); r.setStart(node, a); r.setEnd(node, b);
        const w = document.createElement('span'); w.className = kind; r.surroundContents(w);
      });
    }
  }
  function selected(root) {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    const start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const el = start.closest('[data-hl]');
    if (!el || !root.contains(el)) return null;
    const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(range.startContainer, range.startOffset);
    const from = pre.toString().length;
    const to = Math.min(el.textContent.length, from + range.toString().length);
    return to > from ? { key: el.dataset.hl, from, to } : null;
  }

  // Escape picks the button at `cancel`: the last one unless told otherwise.
  function dialog(title, body, buttons, cancel = buttons.length - 1, wire) {
    const host = document.getElementById('modal');
    const before = document.activeElement;
    return new Promise((done) => {
      host.innerHTML = `<div class="veil"><div class="dlg" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2><div class="dbody">${body}</div>
        <div class="dbtns">${buttons.map((b, i) => `<button class="btn ${i === 0 ? 'primary' : ''}" data-i="${i}">${esc(b)}</button>`).join('')}</div></div></div>`;
      const close = (i) => { host.innerHTML = ''; if (before && before.focus) before.focus(); done(i); };
      host.querySelectorAll('.dbtns button').forEach((b) => { b.onclick = () => close(+b.dataset.i); });
      host.querySelector('.dlg').onkeydown = (e) => {
        if (e.key === 'Escape') close(cancel);
        if (e.key === 'Tab') {
          const f = [...host.querySelectorAll('button, a[href], textarea')], i = f.indexOf(document.activeElement);
          e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
        }
      };
      if (wire) wire(host);
      host.querySelector('.dbtns button').focus();
    });
  }

  function run(root, test, attempt, name, hooks) {
    const steps = buildSteps(test);
    let tickAt = Date.now(), timer, hidden = false, lastSave = Date.now(), saveSoon, tab = 0, split = 50, over = false, busy = false, review = null;
    const step = () => steps[attempt.step];
    const section = () => test.sections[step().i];
    const items = () => section().items;
    const rec = (it) => (attempt.answers[it.id] = attempt.answers[it.id] || {});

    const save = async (now) => {
      clearTimeout(saveSoon);
      if (!now) { saveSoon = setTimeout(() => save(true), 1500); return; }
      lastSave = Date.now(); attempt.updatedAt = new Date().toISOString();
      const bad = root.querySelector('#unsaved');
      try { await hooks.save(attempt); if (bad) bad.hidden = true; } catch { const b = root.querySelector('#unsaved'); if (b) b.hidden = false; }
    };
    const stop = () => { over = true; clearInterval(timer); document.removeEventListener('keydown', keys); };
    const leave = async () => { stop(); await save(true); hooks.exit(); };

    async function advance() {
      review = null; tab = 0;
      attempt.step += 1; attempt.pos = 0; attempt.review = false;
      attempt.left = (step().min || 0) * 60; tickAt = Date.now();
      if (step().t === 'done') {
        attempt.status = 'done'; attempt.finishedAt = new Date().toISOString();
        const g = window.Report.grade(test, attempt);
        attempt.score = g.score; attempt.pass = g.pass;
        stop(); await save(true); hooks.finish(attempt); return;
      }
      if (step().t === 'dayend') attempt.dayEndedAt = new Date().toISOString();
      save(true); draw();
    }

    async function tick() {
      const now = Date.now(), gap = Math.min(60, (now - tickAt) / 1000); // a sleeping laptop loses at most a minute
      tickAt = now;
      if (over || busy || !step().min) return;
      attempt.left -= gap;
      if (step().t === 'section' && !attempt.review) { const r = rec(items()[attempt.pos]); r.t = (r.t || 0) + gap; }
      const el = root.querySelector('#clock');
      if (el) { el.textContent = fmt(attempt.left); el.parentElement.classList.toggle('low', attempt.left <= WARN); if (attempt.left <= WARN) el.hidden = false; }
      if (attempt.left <= 0) {
        busy = true;
        const s = step();
        await dialog(s.t === 'section' ? 'Time has expired' : 'Your time is up', s.t === 'section' ? '<p>The time for this section has ended. Your answers were saved.</p>' : '<p>The next part starts now.</p>', ['OK']);
        busy = false; tickAt = Date.now(); advance(); return;
      }
      if (now - lastSave > 30000) save(true);
    }

    function go(pos) { attempt.pos = pos; attempt.review = false; save(); draw(); }
    function next() {
      if (review) { const i = review.indexOf(attempt.pos); if (i >= 0 && i < review.length - 1) return go(review[i + 1]); return openReview(); }
      if (attempt.pos < items().length - 1) go(attempt.pos + 1); else openReview();
    }
    function prev() {
      if (review) { const i = review.indexOf(attempt.pos); if (i > 0) go(review[i - 1]); return; }
      if (attempt.pos > 0) go(attempt.pos - 1);
    }
    function openReview() { review = null; attempt.review = true; save(); draw(); }
    function flag() { const r = rec(items()[attempt.pos]); r.f = !r.f; save(); draw(); }

    function keys(e) {
      if (!e.altKey || step().t !== 'section' || attempt.review || document.querySelector('.dlg')) return;
      const f = { KeyN: next, KeyP: prev, KeyF: flag, KeyR: openReview }[e.code];
      if (f) { e.preventDefault(); f(); }
    }

    const shell = (body, foot, sub, right) => `
      <div class="exam"><header><div class="ttl">INBDE Practice Examination<small>${esc(test.title)} · ${esc(name)}</small></div>
        <div class="hud">${step().min ? `<button class="time ${attempt.left <= WARN ? 'low' : ''}" id="time" title="Show or hide the time">${step().t === 'section' ? 'Time Remaining' : 'Optional time left'} <b id="clock" ${hidden && attempt.left > WARN ? 'hidden' : ''}>${fmt(attempt.left)}</b></button>` : ''}
        ${right || ''}</div></header>
        <div class="sub">${sub || ''}<span id="unsaved" hidden>Not saved yet. Check the internet connection.</span></div>
        <div class="stage">${body}</div><footer>${foot}</footer></div>`;

    function drawInfo() {
      const s = step();
      let body, label;
      if (s.t === 'tutorial') {
        label = 'Begin Section';
        body = `<div class="page"><h1>Day ${s.day} tutorial</h1><p>This tutorial is optional and does not use exam time.</p>
          <h2>Moving around</h2><p>Use <b>Next</b> and <b>Previous</b> at the bottom of the screen, or Alt+N and Alt+P. <b>Review Screen</b> lists every item in the section. You can change answers until you end the section. After that you cannot go back.</p>
          <h2>Marking the screen</h2><p>Select text, then choose <b>Highlight</b> or <b>Strikethrough</b> at the top left. Right-click an answer option to cross it out. Use <b>Flag for Review</b> to come back to an item later.</p>
          <h2>Time</h2><p>The time remaining is at the top right. Select it to hide it. It always shows in the last five minutes.</p>
          <h2>Cases</h2><p>Case items show a patient box on the left. Anything it does not mention should be treated as unknown. Drag the center bar to resize.</p>
          <p>${attempt.help ? 'Help is on for this test. <b>Hint</b> and <b>Explain</b> are in the top bar.' : 'Help is off for this test, as on exam day.'}</p></div>`;
      } else if (s.t === 'break') {
        label = 'End Break';
        body = `<div class="page center"><h1>Scheduled break</h1><p>You may take up to ${s.min} minutes. The next section starts when the time ends.</p><p>On exam day you may not study during breaks.</p></div>`;
      } else {
        label = 'Start Day 2';
        body = `<div class="page center"><h1>Day 1 is complete</h1><p>Your answers are saved. Leave now and come back for Day 2. On the real exam, Day 2 must be within 7 days.</p></div>`;
      }
      root.innerHTML = shell(body, `<button id="exit">Save and Exit</button><span></span><button id="adv">${label}</button>`);
      root.querySelector('#adv').onclick = advance;
      root.querySelector('#exit').onclick = leave;
    }

    function drawReview() {
      const list = items(), un = [], fl = [];
      list.forEach((it, i) => { const r = attempt.answers[it.id] || {}; if (r.a == null) un.push(i); if (r.f) fl.push(i); });
      root.innerHTML = shell(`<div class="page wide"><h1>Section ${section().n} review</h1><p>${un.length} unanswered, ${fl.length} flagged. Select an item to return to it.</p>
        <div class="grid">${list.map((it, i) => { const r = attempt.answers[it.id] || {}; return `<button data-i="${i}" class="${r.a == null ? 'un' : ''}"><span class="fl ${r.f ? 'on' : ''}" aria-label="${r.f ? 'Flagged' : ''}">⚑</span>Item ${i + 1}<em>${r.a == null ? 'Incomplete' : ''}</em></button>`; }).join('')}</div></div>`,
        `<span class="grp"><button data-r="all">Review All</button><button data-r="un" ${un.length ? '' : 'disabled'}>Review Incomplete</button><button data-r="fl" ${fl.length ? '' : 'disabled'}>Review Flagged</button></span><button id="end">End Section</button>`,
        '<span>Item Review Screen</span>');
      root.querySelectorAll('.grid button').forEach((b) => { b.onclick = () => go(+b.dataset.i); });
      const sets = { all: list.map((_, i) => i), un, fl };
      root.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { review = sets[b.dataset.r]; go(review[0]); }; });
      root.querySelector('#end').onclick = async () => {
        const at = attempt.step;
        const i = await dialog('End this section?', `<p>${un.length ? `<b>${un.length} item${un.length > 1 ? 's are' : ' is'} unanswered.</b> ` : ''}You cannot return to this section after you end it.</p>`, ['Go Back', 'End Section'], 0);
        if (i === 1 && attempt.step === at && !over) advance();
      };
    }

    function drawItem() {
      const it = items()[attempt.pos], r = attempt.answers[it.id] || {}, c = it.caseId && test.cases[it.caseId];
      const tabs = c ? [{ label: 'Patient Box', box: c.box }, ...(c.tabs || [])] : [];
      if (tab >= tabs.length) tab = 0;
      const t = tabs[tab];
      const left = c ? `<section class="left" style="flex-basis:${split}%">${tabs.length > 1 ? `<div class="tabs" role="tablist">${tabs.map((x, i) => `<button role="tab" aria-selected="${i === tab}" data-tab="${i}">${esc(x.label)}</button>`).join('')}</div>` : ''}
        <div class="pad" ${t.box ? `data-hl="case:${esc(it.caseId)}"` : ''}>${t.box ? boxHtml(t.box) : t.chart ? chartHtml(t.chart) : img(t.image)}</div></section><div class="split" role="separator" aria-label="Resize panes"></div>` : '';
      const old = root.querySelector('.right');
      const keepScroll = old && old.dataset.id === it.id ? old.scrollTop : 0;
      root.innerHTML = shell(`${left}<section class="right" data-id="${esc(it.id)}"><div class="pad">${it.image ? img(it.image) : ''}<p class="stem" id="stem" data-hl="stem">${esc(it.stem)}</p>
        <div class="opts" role="radiogroup" aria-labelledby="stem">${it.options.map((o, i) => `<label class="${(r.x || []).includes(i) ? 'cut' : ''}"><input type="radio" name="opt" value="${i}" ${r.a === i ? 'checked' : ''}/><b>${'ABCDE'[i]}.</b><span>${esc(o)}</span></label>`).join('')}</div></div></section>`,
        `<button id="rev">Review Screen</button><span class="grp"><button id="prev" ${review ? (review.indexOf(attempt.pos) <= 0 ? 'disabled' : '') : attempt.pos ? '' : 'disabled'}>Previous</button><button id="next">Next</button></span>`,
        `<span class="grp"><button id="hl">Highlight</button><button id="st">Strikethrough</button>${attempt.help ? '<button id="hint">Hint</button><button id="expl">Explain</button>' : ''}</span><button id="flag" aria-pressed="${!!r.f}"><span class="fl ${r.f ? 'on' : ''}">⚑</span> Flag for Review</button>`,
        `<span class="count">${attempt.pos + 1} of ${items().length}</span>`);
      const right = root.querySelector('.right'); right.scrollTop = keepScroll;
      const marksFor = (key) => (key === 'stem' ? r.m : (attempt.marks || {})[key]) || [];
      root.querySelectorAll('[data-hl]').forEach((el) => paint(el, marksFor(el.dataset.hl)));

      root.querySelectorAll('input[name=opt]').forEach((inp) => { inp.onchange = () => { rec(it).a = +inp.value; save(); }; });
      root.querySelectorAll('.opts label').forEach((l, i) => {
        l.oncontextmenu = (e) => { e.preventDefault(); const q = rec(it); q.x = (q.x || []).includes(i) ? q.x.filter((k) => k !== i) : [...(q.x || []), i]; l.classList.toggle('cut'); save(); };
      });
      root.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { tab = +b.dataset.tab; draw(); }; });
      const mark = (kind) => (e) => {
        e.preventDefault(); // keeps the text selection alive
        const s = selected(root); if (!s) return;
        const add = (list) => (list.some((m) => m[0] === s.from && m[1] === s.to && m[2] === kind) ? list.filter((m) => !(m[0] === s.from && m[1] === s.to && m[2] === kind)) : [...list, [s.from, s.to, kind]]);
        if (s.key === 'stem') rec(it).m = add(marksFor('stem')); else (attempt.marks = attempt.marks || {})[s.key] = add(marksFor(s.key));
        getSelection().removeAllRanges(); save(); draw();
      };
      root.querySelector('#hl').onmousedown = mark('hl');
      root.querySelector('#st').onmousedown = mark('st');
      root.querySelector('#flag').onclick = flag;
      root.querySelector('#rev').onclick = openReview;
      root.querySelector('#prev').onclick = prev;
      root.querySelector('#next').onclick = next;
      if (attempt.help) {
        root.querySelector('#hint').onclick = () => { rec(it).h = true; save(); dialog('Hint', `<p>${esc(it.hint)}</p>`, ['Close']); };
        root.querySelector('#expl').onclick = () => { rec(it).h = true; save(); dialog('Explanation', window.Report.explainHtml(it, rec(it).a), ['Close']); };
      }
      const bar = root.querySelector('.split');
      if (bar) bar.onpointerdown = (e) => {
        bar.setPointerCapture(e.pointerId);
        const stage = root.querySelector('.stage').getBoundingClientRect();
        bar.onpointermove = (m) => { split = Math.min(75, Math.max(25, ((m.clientX - stage.left) / stage.width) * 100)); root.querySelector('.left').style.flexBasis = split + '%'; };
        bar.onpointerup = () => { bar.onpointermove = null; };
      };
      root.querySelectorAll('.figure').forEach((f) => {
        f.onclick = () => dialog('Image', `<div class="zoom"><img src="${esc(f.getAttribute('src'))}" alt="Enlarged exhibit" /></div>`, ['Close']);
        f.onkeydown = (e) => { if (e.key === 'Enter') f.onclick(); };
      });
    }

    function draw() {
      if (step().t !== 'section') drawInfo(); else if (attempt.review) drawReview(); else drawItem();
      const t = root.querySelector('#time');
      if (t) t.onclick = () => { if (attempt.left <= WARN) return; hidden = !hidden; root.querySelector('#clock').hidden = hidden; };
      const ttl = root.querySelector('.exam header');
      if (step().t === 'section') {
        const b = document.createElement('button'); b.className = 'quit'; b.textContent = 'Exit';
        b.onclick = async () => { const i = await dialog('Leave the test?', '<p>Your answers and the time left are saved. The real exam has no pause.</p>', ['Stay', 'Save and Exit'], 0); if (i === 1 && !over) leave(); };
        ttl.querySelector('.hud').append(b);
      }
    }

    document.addEventListener('keydown', keys);
    timer = setInterval(tick, 500);
    draw();
  }

  function create(test, help) {
    return {
      id: (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)),
      testId: test.id, title: test.title, exam: test.exam, help, status: 'active', step: 0, pos: 0, review: false,
      left: TUTORIAL_MIN * 60, answers: {}, marks: {}, startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
  }
  window.Exam = { run, create, buildSteps, contextHtml, dialog, paint, selected };
})();
