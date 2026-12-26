// IELTS Academic: listening, reading, writing, speaking, and the report.
(function () {
  const { esc } = window.Report;
  const { dialog, paint, selected } = window.Exam;
  const NAMES = { listening: 'Listening', reading: 'Reading', writing: 'Writing', speaking: 'Speaking' };
  const ORDER = Object.keys(NAMES);
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const img = (src) => (/^(data:image\/|https:\/\/)/.test(src || '') ? `<img class="figure" src="${esc(src)}" alt="Figure for this task" />` : '');
  const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
  const words = (t) => (String(t || '').trim().match(/\S+/g) || []).length;
  let lang = 'en';
  try { lang = localStorage.getItem('study.lang') || 'en'; } catch { /* no storage */ }
  const setLang = (l) => { lang = l; try { localStorage.setItem('study.lang', l); } catch { /* no storage */ } };

  // ---------- Scoring ----------
  // 5, 6, 7 and 8 are the published average cut-offs. The rest are commonly used estimates.
  const CUTS = {
    listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [1, 1], [0, 0]],
    reading: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [1, 1], [0, 0]],
  };
  const band = (module, ok, n) => CUTS[module].find(([min]) => Math.floor((ok / n) * 40 + 1e-9) >= min)[1];
  const half = (x) => Math.floor(x * 2 + 0.5) / 2; // .25 and .75 round up
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[‘’]/g, "'").replace(/[-–]/g, ' ').replace(/[.,;:!?]+$/, '').replace(/\s+/g, ' ').trim();
  const KIND = { gaps: 'Completion', mc: 'Multiple choice', multi: 'Choose two or more', match: 'Matching', tfng: 'True, False, Not Given' };
  const numbersOf = (g) => (g.kind === 'gaps' ? [...JSON.stringify(g.lines || g.table).matchAll(/\[\[(\d+)\]\]/g)].map((m) => +m[1]) : g.kind === 'multi' ? g.ns : g.items.map((i) => i.n));

  function gradeModule(test, a, m) {
    const rows = [];
    test.modules[m].parts.forEach((p, pi) => p.groups.forEach((g) => {
      const ns = numbersOf(g);
      if (g.kind === 'multi') {
        const right = ns.map((n) => p.key[n].a[0]);
        const chosen = (a.answers[`${m}.${ns[0]}`] || {}).v || [];
        const hits = chosen.filter((c) => right.includes(c)), misses = chosen.filter((c) => !right.includes(c));
        ns.forEach((n, i) => rows.push({ m, pi, g, n, given: i < hits.length ? hits[i] : misses[i - hits.length] || '', want: right.join(', '), ok: i < hits.length }));
      } else ns.forEach((n) => {
        const given = (a.answers[`${m}.${n}`] || {}).v || '';
        rows.push({ m, pi, g, n, given, want: p.key[n].a.join(' or '), ok: p.key[n].a.some((x) => norm(x) === norm(given)) });
      });
    }));
    rows.forEach((r) => { r.key = test.modules[m].parts[r.pi].key[r.n]; r.helped = !!(a.answers[`${m}.${r.n}`] || {}).h; });
    return rows;
  }

  const CRIT = {
    w1: ['Task achievement', 'Coherence and cohesion', 'Lexical resource', 'Grammatical range and accuracy'],
    w2: ['Task response', 'Coherence and cohesion', 'Lexical resource', 'Grammatical range and accuracy'],
    sp: ['Fluency and coherence', 'Lexical resource', 'Grammatical range and accuracy', 'Pronunciation'],
  };
  const mean = (list) => (list && list.length === 4 && list.every((x) => x !== null && x !== undefined) ? list.reduce((s, x) => s + x, 0) / 4 : null);
  function score(test, a) {
    const out = {};
    ['listening', 'reading'].forEach((m) => { if (a.modules.includes(m)) { const r = gradeModule(test, a, m); out[m] = band(m, r.filter((x) => x.ok).length, r.length); } });
    const marks = a.marking || {}, w1 = mean(marks.w1), w2 = mean(marks.w2), sp = mean(marks.sp);
    if (w1 !== null && w2 !== null) out.writing = half((w1 + 2 * w2) / 3);
    if (sp !== null) out.speaking = half(sp);
    if (ORDER.every((m) => out[m] !== undefined)) out.overall = half(ORDER.reduce((s, m) => s + out[m], 0) / 4);
    return out;
  }

  // ---------- Speech from the browser's own voices ----------
  // Systems list joke and robotic voices beside the good ones, so the natural ones are named here.
  const WOMEN = /Google UK English Female|Sonia|Libby|Serena|Kate\b|Karen|Samantha|Moira|Tessa|Zira|Jenny|Aria/i;
  const MEN = /Google UK English Male|Ryan|Daniel|Arthur|Oliver|Rishi|David|Guy\b|Mark\b/i;
  const rank = (v, re) => { const i = re.source.split('|').findIndex((x) => new RegExp(x, 'i').test(v.name)); return i < 0 ? 99 : i; };
  // Gives every speaker in a script their own voice. When voices run out, pitch tells them apart.
  function castVoices(en, speakers) {
    const cast = {}, used = [];
    [...new Set(speakers)].sort((x, y) => (x === 'Narrator') - (y === 'Narrator')).forEach((s) => {
      const re = /wom[ae]n|female|girl|mrs|ms\b|examiner/i.test(s) ? WOMEN : MEN, other = re === MEN ? WOMEN : MEN;
      const list = (r) => en.filter((v) => r.test(v.name)).sort((x, y) => rank(x, r) - rank(y, r));
      const own = list(re), all = [...own, ...list(other)];
      const voice = all.find((v) => !used.includes(v)) || own[0] || en.find((v) => v.default) || en[0];
      const again = used.filter((v) => v === voice).length;
      used.push(voice); cast[s] = { voice, pitch: [1, 0.8, 1.2, 0.65][again % 4] };
    });
    return cast;
  }
  let speaking = 0;
  const hush = () => { speaking += 1; try { speechSynthesis.cancel(); } catch { /* unsupported */ } };
  async function say(text, speaker, volume, speakers = [speaker]) {
    if (!('speechSynthesis' in window)) return false;
    const mine = speaking;
    let voices = speechSynthesis.getVoices();
    if (!voices.length) { await new Promise((r) => { speechSynthesis.addEventListener('voiceschanged', r, { once: true }); setTimeout(r, 1500); }); voices = speechSynthesis.getVoices(); }
    const en = voices.filter((v) => /^en/i.test(v.lang));
    if (!en.length) return false;
    const { voice, pitch } = castVoices(en, speakers)[speaker];
    // One sentence at a time, because browsers cut off long passages.
    for (const line of text.match(/[^.?!]+[.?!]*\s*/g) || [text]) {
      if (mine !== speaking) return true;
      const done = await new Promise((r) => {
        const u = new SpeechSynthesisUtterance(line);
        u.voice = voice; u.lang = voice.lang; u.rate = 0.95; u.pitch = pitch; u.volume = volume();
        const guard = setTimeout(() => r(false), 8000 + line.length * 150);
        u.onend = () => { clearTimeout(guard); r(true); };
        u.onerror = () => { clearTimeout(guard); r(mine !== speaking); };
        speechSynthesis.speak(u);
      });
      if (!done) return false;
    }
    return true;
  }

  function create(test, modules, help) {
    const now = new Date().toISOString();
    return {
      id: (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)),
      testId: test.id, title: `${test.title}${modules.length < 4 ? ': ' + modules.map((m) => NAMES[m]).join(', ') : ''}`, exam: 'ielts', help, modules,
      status: 'active', mi: 0, phase: 'intro', part: 0, heard: 0, left: 0, sq: 0, answers: {}, marks: {}, startedAt: now, updatedAt: now,
    };
  }

  // ---------- The test ----------
  function run(root, test, a, name, hooks) {
    let over = false, timer, saveSoon, tickAt = Date.now(), lastSave = Date.now(), cur = null, split = 50, size = 16, contrast = '', volume = 1, audio = null, playing = false, busy = false, warned = {}, live = null;
    const mod = () => a.modules[a.mi];
    const M = () => test.modules[mod()];
    const rec = (n) => { const k = `${mod()}.${n}`; return (a.answers[k] = a.answers[k] || {}); };
    const val = (n) => (a.answers[`${mod()}.${n}`] || {}).v;

    async function save(now) {
      clearTimeout(saveSoon);
      if (!now) { saveSoon = setTimeout(() => save(true), 1200); return; }
      lastSave = Date.now(); a.updatedAt = new Date().toISOString();
      let bad = false;
      try { await hooks.save(a); } catch { bad = true; }
      const el = root.querySelector('#unsaved'); if (el) el.hidden = !bad;
    }
    const quiet = () => { hush(); playing = false; if (audio) { audio.pause(); audio = null; } if (live) { live.stop(); live = null; } };
    const stop = () => { over = true; clearInterval(timer); quiet(); document.removeEventListener('mouseup', pop); };
    const leave = async () => { stop(); await save(true); hooks.exit(); };

    async function nextModule() {
      quiet(); warned = {}; cur = null;
      a.mi += 1; a.phase = 'intro'; a.part = 0; a.heard = 0; a.sq = 0; a.left = 0;
      if (a.mi >= a.modules.length) {
        a.status = 'done'; a.finishedAt = new Date().toISOString(); a.bands = score(test, a);
        stop(); await save(true); hooks.finish(a); return;
      }
      save(true); draw();
    }

    const timeLeft = () => (a.left > 60 ? `${Math.ceil(a.left / 60)} minutes left` : `${Math.max(0, Math.ceil(a.left))} seconds left`);
    async function tick() {
      const now = Date.now(), gap = Math.min(60, (now - tickAt) / 1000);
      tickAt = now;
      if (over || busy || a.phase !== 'run' || mod() === 'speaking' || (mod() === 'listening' && a.heard < M().parts.length)) return;
      a.left -= gap;
      const el = root.querySelector('#clock');
      if (el) el.textContent = timeLeft();
      [600, 300].forEach((w) => { if (a.left <= w && mod() !== 'listening' && !warned[w]) { warned[w] = 1; if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } } });
      if (a.left <= 0) {
        busy = true; document.getElementById('modal').innerHTML = '';
        await dialog('Time is up', `<p>The ${NAMES[mod()]} test has ended. Your answers were saved.</p>`, ['Continue']);
        busy = false; tickAt = Date.now(); if (!over) nextModule(); return;
      }
      if (now - lastSave > 30000) save(true);
    }

    const shell = (body, nav) => `<div class="ie ${contrast}" style="font-size:${size}px"><header><b class="mark">IELTS practice</b><span>Test taker: ${esc(name)}</span><span id="clock" role="timer"></span>
      <span class="right-tools"><span id="unsaved" hidden>Not saved yet</span>${mod() === 'listening' && a.phase === 'run' ? `<label class="vol">Volume <input id="vol" type="range" min="0" max="1" step="0.1" value="${volume}"></label>` : ''}
      ${a.help && a.phase === 'run' && (mod() === 'listening' || mod() === 'reading') ? '<button id="help">Help</button>' : ''}<button id="notes">Notes</button><button id="options">Options</button></span></header>${body}${nav || ''}</div>`;

    function common() {
      root.querySelector('#options').onclick = async () => {
        const pick = await dialog('Options', `<p>Text size</p><div class="seg" data-o="size">${[[16, 'Standard'], [20, 'Large'], [24, 'Extra large']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${size === v}">${l}</button>`).join('')}</div>
          <p>Contrast</p><div class="seg" data-o="contrast">${[['', 'Black on white'], ['dark', 'White on black'], ['yellow', 'Yellow on black']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${contrast === v}">${l}</button>`).join('')}</div><p>${mod() === 'listening' && a.phase === 'run' ? 'Leaving replays the current part when you return.' : 'Leaving saves your answers and the time left.'}</p>`,
          ['Close', 'Save and Exit'], 0, (host) => host.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => {
            const o = b.parentElement.dataset.o; if (o === 'size') size = +b.dataset.v; else contrast = b.dataset.v;
            b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
            const ie = root.querySelector('.ie'); ie.style.fontSize = size + 'px'; ie.className = 'ie ' + contrast;
          }; }));
        if (pick === 1 && !over) leave();
      };
      root.querySelector('#notes').onclick = () => dialog('Notes', `<textarea id="pad" rows="10" aria-label="Notes">${esc(a.answers.notes ? a.answers.notes.v : '')}</textarea>`, ['Close'], 0, (host) => { host.querySelector('#pad').oninput = (e) => { a.answers.notes = { v: e.target.value }; save(); }; });
      const vol = root.querySelector('#vol'); if (vol) vol.oninput = () => { volume = +vol.value; if (audio) audio.volume = volume; };
      const help = root.querySelector('#help'); if (help) help.onclick = () => helpFor(cur);
    }

    function helpFor(n) {
      const key = M().parts[a.part].key[n]; if (!key) return;
      rec(n).h = true; save();
      let full = false;
      const body = () => `${langButtons()}<p><b>Question ${n}</b></p><p lang="${lang}">${esc((lang === 'gu' && key.hintGu) || key.hint)}</p>${full ? `<p><b>Answer:</b> ${esc(key.a.join(' or '))}</p><p lang="${lang}">${esc((lang === 'gu' && key.whyGu) || key.why)}</p><p>${esc(key.where || '')}</p>` : '<button class="btn" id="full">Show answer and explanation</button>'}`;
      const wire = (host) => { const el = host.querySelector('.dbody'); const redo = () => { el.innerHTML = body(); wire(host); }; wireLang(el, redo); const f = el.querySelector('#full'); if (f) f.onclick = () => { full = true; redo(); }; };
      dialog('Help', body(), ['Close'], 0, wire);
    }

    // ----- Start page of each module -----
    const ABOUT = {
      listening: () => ['Listening', 'About 30 minutes', ['Each recording plays once. You cannot pause or rewind it.', 'After the last recording you have 2 minutes to check your answers.', 'Use headphones and set the volume before you start.']],
      reading: () => ['Academic Reading', `${M().minutes} minutes`, ['There are three parts. You can move between them at any time.', 'Select text to highlight it.', 'There is no extra time to transfer answers.']],
      writing: () => ['Academic Writing', `${M().minutes} minutes`, ['There are two tasks. Task 2 counts more than Task 1.', 'The word count is under each answer box.']],
      speaking: () => ['Speaking', '11 to 14 minutes', ['The examiner asks each question aloud and your answer is recorded.', 'In Part 2 you have 1 minute to prepare and up to 2 minutes to talk.', 'On the real test you speak with a person.']],
    };
    function drawIntro() {
      const [title, time, list] = ABOUT[mod()]();
      root.innerHTML = shell(`<div class="ibody"><div class="page"><h1>${title}</h1><p><b>Time:</b> ${time}</p><ul>${list.map((x) => `<li>${x}</li>`).join('')}</ul>
        ${mod() === 'speaking' ? '<div id="mic"><button class="btn" id="check">Check microphone</button><div class="level" hidden><i></i></div><p id="micmsg" role="status"></p></div>' : ''}
        ${mod() === 'listening' ? '<button class="btn" id="sound">Play test sound</button><p id="soundmsg" role="status"></p>' : ''}
        <button class="btn red" id="start" ${mod() === 'speaking' ? 'disabled' : ''}>Start ${NAMES[mod()]}</button></div></div>`);
      common();
      const sound = root.querySelector('#sound');
      if (sound) sound.onclick = async () => { hush(); const ok = await say('This is a test sound. If you can hear this, you are ready.', 'Examiner', () => volume); const m = root.querySelector('#soundmsg'); if (m && !ok) m.textContent = 'This browser has no English voice. Try Chrome, Edge or Safari on a computer.'; };
      const start = root.querySelector('#start');
      start.onclick = () => { hush(); a.phase = 'run'; a.left = mod() === 'listening' ? M().check || 120 : (M().minutes || 0) * 60; tickAt = Date.now(); save(true); draw(); if (mod() === 'listening') play(); };
      const check = root.querySelector('#check');
      if (check) check.onclick = async () => {
        const msg = root.querySelector('#micmsg');
        try {
          live = live || await openMic();
          const lvl = root.querySelector('.level'); if (!lvl) return;
          lvl.hidden = false; live.watch((v) => { lvl.firstChild.style.width = Math.min(100, v * 300) + '%'; });
          msg.textContent = 'Say something. The bar should move.'; start.disabled = false;
        } catch { msg.textContent = 'The microphone is blocked. Allow it in the browser’s address bar, then try again.'; }
      };
    }

    // ----- Listening playback -----
    async function play() {
      const parts = M().parts, mine = a.mi;
      playing = true; draw();
      while (!over && a.mi === mine && a.heard < parts.length) {
        const p = parts[a.heard], el = root.querySelector('#clock');
        if (el) el.textContent = `Recording: part ${a.heard + 1} of ${parts.length}`;
        let ok = true;
        if (p.audio) {
          audio = new Audio(p.audio); audio.volume = volume;
          ok = await new Promise((r) => { audio.onended = () => r(true); audio.onerror = () => r(false); audio.play().catch(() => r(false)); });
        } else {
          for (const [s, line] of p.script) { ok = await say(line, s, () => volume, p.script.map((x) => x[0])); if (!ok || over) break; }
        }
        if (over || a.mi !== mine) return;
        if (!ok) {
          playing = false;
          const i = await dialog('The audio stopped', '<p>This part could not play. Check the sound and try again.</p>', ['Play this part again', 'Skip this part']);
          if (over) return;
          playing = true; if (i === 0) continue;
        }
        a.heard += 1; save(true);
      }
      playing = false; tickAt = Date.now(); // the check time starts now, without redrawing over an answer
    }

    // ----- Questions -----
    const gap = (g, n) => {
      const v = val(n) || '';
      return g.bank ? `<select data-n="${n}" aria-label="Question ${n}"><option value="">${n}</option>${g.bank.map(([k]) => `<option ${v === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>`
        : `<input data-n="${n}" aria-label="Question ${n}" placeholder="${n}" value="${esc(v)}" autocomplete="off" autocapitalize="off" spellcheck="false" />`;
    };
    const fill = (g, s) => rich(s).replace(/\[\[(\d+)\]\]/g, (_, n) => gap(g, +n));
    const bankHtml = (g) => (g.bank && g.bank.some((b) => b[1]) ? `<div class="bank">${g.bankTitle ? `<b>${esc(g.bankTitle)}</b>` : ''}${g.bank.map(([k, t]) => `<p><b>${esc(k)}</b> ${esc(t)}</p>`).join('')}</div>` : '');
    const L = (i) => 'ABCDEFGH'[i];
    function groupHtml(g) {
      let body = '';
      if (g.kind === 'gaps') body = bankHtml(g) + (g.title ? `<h3>${esc(g.title)}</h3>` : '') + (g.table ? `<table>${g.table.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${fill(g, c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</table>` : g.lines.map((l) => `<p class="gapline">${fill(g, l)}</p>`).join(''));
      if (g.kind === 'mc' || g.kind === 'tfng') body = g.items.map((it) => `<fieldset data-q="${it.n}"><legend><b class="qn">${it.n}</b> ${esc(it.stem)}</legend>${(g.options || it.options).map((o, i) => { const v = g.kind === 'tfng' ? o : L(i); return `<label><input type="radio" name="q${it.n}" data-n="${it.n}" value="${esc(v)}" ${val(it.n) === v ? 'checked' : ''}/> ${esc(o)}</label>`; }).join('')}</fieldset>`).join('');
      if (g.kind === 'multi') body = `<fieldset data-q="${g.ns[0]}" data-max="${g.ns.length}"><legend><b class="qn">${g.ns[0]}–${g.ns[g.ns.length - 1]}</b> ${esc(g.stem)}</legend>${g.options.map((o, i) => `<label><input type="checkbox" data-n="${g.ns[0]}" value="${L(i)}" ${(val(g.ns[0]) || []).includes(L(i)) ? 'checked' : ''}/> ${esc(o)}</label>`).join('')}</fieldset>`;
      if (g.kind === 'match') body = img(g.image) + bankHtml(g) + g.items.map((it) => `<p class="gapline"><b class="qn">${it.n}</b> ${esc(it.stem)} ${gap(g, it.n)}</p>`).join('');
      return `<section class="group"><h2>Question${g.range.includes('–') ? 's' : ''} ${esc(g.range)}</h2><p>${rich(g.instr)}</p>${body}</section>`;
    }
    const partNumbers = (p) => p.groups.flatMap(numbersOf);
    const groupOf = (p, n) => p.groups.find((g) => numbersOf(g).includes(n));
    const answered = (p, n) => { const g = groupOf(p, n); if (g.kind !== 'multi') return !!val(n); return (val(g.ns[0]) || []).length > g.ns.indexOf(n); };

    function navHtml() {
      return `<nav class="inav">${M().parts.map((p, i) => { const ns = partNumbers(p); return i === a.part
        ? `<div class="on"><b>Part ${i + 1}</b>${ns.map((n) => `<button data-go="${n}" class="${answered(p, n) ? 'done' : ''} ${n === cur ? 'cur' : ''} ${rec(n).f ? 'flag' : ''}" aria-label="Question ${n}${answered(p, n) ? ', answered' : ''}${rec(n).f ? ', marked for review' : ''}">${n}</button>`).join('')}</div>`
        : `<button data-part="${i}"><b>Part ${i + 1}</b> ${ns.filter((n) => answered(p, n)).length} of ${ns.length}</button>`; }).join('')}
        <label class="rev"><input type="checkbox" id="review" ${rec(cur).f ? 'checked' : ''}/> Review</label><button id="submit" aria-label="Finish this test" title="Finish this test">✓</button></nav>`;
    }
    function wireNav() {
      const nav = root.querySelector('.inav');
      nav.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => focusQ(+b.dataset.go); });
      nav.querySelectorAll('[data-part]').forEach((b) => { b.onclick = () => { a.part = +b.dataset.part; cur = null; save(); draw(); }; });
      nav.querySelector('#review').onchange = (e) => { rec(cur).f = e.target.checked; save(); refreshNav(); };
      nav.querySelector('#submit').onclick = finish;
    }
    const refreshNav = () => { root.querySelector('.inav').outerHTML = navHtml(); wireNav(); };
    function setCur(n) { if (n === cur) return; cur = n; refreshNav(); }
    function focusQ(n) {
      const p = M().parts.findIndex((x) => partNumbers(x).includes(n));
      if (p !== a.part) { a.part = p; cur = n; draw(); }
      const g = groupOf(M().parts[p], n), at = g.kind === 'multi' ? g.ns[0] : n;
      const el = root.querySelector(`[data-n="${at}"]`);
      if (el) { el.closest('fieldset, .gapline, tr').scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); }
      setCur(n);
    }
    function step(d) {
      const all = M().parts.flatMap(partNumbers), i = all.indexOf(cur) + d;
      if (all[i] !== undefined) focusQ(all[i]);
    }
    async function finish() {
      if (mod() === 'listening' && a.heard < M().parts.length) { dialog('The recording is still playing', '<p>You can finish after the last recording.</p>', ['Close']); return; }
      const open = mod() === 'writing' ? 0 : M().parts.reduce((s, p) => s + partNumbers(p).filter((n) => !answered(p, n)).length, 0), at = a.mi;
      const i = await dialog(`Finish ${NAMES[mod()]}?`, `<p>${open ? `<b>${open} question${open > 1 ? 's have' : ' has'} no answer.</b> ` : ''}You cannot come back to this test after you finish it.</p>`, ['Go Back', 'Finish'], 0);
      if (i === 1 && a.mi === at && !over) nextModule();
    }

    function drawParts() {
      const p = M().parts[a.part];
      if (!partNumbers(p).includes(cur)) cur = partNumbers(p)[0];
      const ns = partNumbers(p), range = `${ns[0]}–${ns[ns.length - 1]}`;
      const qs = `<div class="qs">${p.groups.map(groupHtml).join('')}</div>`;
      const wait = mod() === 'listening' && a.heard < M().parts.length;
      root.innerHTML = shell(`<div class="panel"><b>Part ${a.part + 1}</b><br>${p.passage ? `Read the text and answer questions ${range}.` : `Listen and answer questions ${range}.`}</div>
        <div class="ibody ${p.passage ? 'two' : ''}">${p.passage ? `<article class="left" style="flex-basis:${split}%"><h2>${esc(p.passage.title)}</h2>${p.passage.paras.map(([l, t], i) => `<p>${l ? `<b>${esc(l)}</b> ` : ''}<span data-hl="reading:${a.part}:${i}">${esc(t)}</span></p>`).join('')}</article><div class="split" role="separator" aria-label="Resize panes"><span>↔</span></div>` : ''}${qs}</div>
        <div class="arrows"><button id="back" aria-label="Previous question">←</button><button id="fwd" aria-label="Next question">→</button></div>
        ${wait && !playing ? '<div class="cover"><div><p>You will be listening to an audio clip during this test. You will not be permitted to pause or rewind the audio while answering the questions.</p><p>To continue, click Play.</p><button id="play">▶ Play</button></div></div>' : ''}`, navHtml());
      common(); wireNav(); wireSplit(); paintAll();
      root.querySelector('#clock').textContent = wait ? `Recording: part ${Math.min(a.heard + 1, M().parts.length)} of ${M().parts.length}` : timeLeft();
      const go = root.querySelector('#play'); if (go) go.onclick = play;
      root.querySelector('#back').onclick = () => step(-1); root.querySelector('#fwd').onclick = () => step(1);
      root.querySelectorAll('.qs [data-n]').forEach((el) => {
        const n = +el.dataset.n;
        el.onfocus = () => setCur(n);
        el.oninput = () => {
          if (el.type === 'checkbox') {
            const f = el.closest('fieldset'), on = [...f.querySelectorAll('input:checked')];
            if (on.length > +f.dataset.max) { el.checked = false; return; }
            rec(n).v = on.map((x) => x.value);
          } else rec(n).v = el.value;
          cur = n; save(); refreshNav();
        };
      });
    }

    // ----- Highlighting -----
    function paintAll() { root.querySelectorAll('[data-hl]').forEach((el) => paint(el, a.marks[el.dataset.hl] || [])); }
    function pop(e) {
      const old = document.querySelector('.hlpop');
      if (old) { if (old.contains(e.target)) return; old.remove(); }
      const s = over ? null : selected(root); if (!s) return;
      const r = getSelection().getRangeAt(0).getBoundingClientRect(), b = document.createElement('div');
      b.className = 'hlpop'; b.style.left = `${Math.max(8, r.left)}px`; b.style.top = `${r.bottom + 6}px`;
      b.innerHTML = '<button>Highlight</button><button>Clear</button>';
      const redo = (list) => { a.marks[s.key] = list; const el = root.querySelector(`[data-hl="${s.key}"]`); el.textContent = el.textContent; paint(el, list); getSelection().removeAllRanges(); b.remove(); save(); };
      const rest = (a.marks[s.key] || []).filter((m) => m[1] <= s.from || m[0] >= s.to);
      b.children[0].onclick = () => redo([...rest, [s.from, s.to, 'hl']]);
      b.children[1].onclick = () => redo(rest);
      document.body.append(b);
    }
    function wireSplit() {
      const bar = root.querySelector('.split'); if (!bar) return;
      bar.onpointerdown = (e) => {
        bar.setPointerCapture(e.pointerId); const box = root.querySelector('.ibody').getBoundingClientRect();
        bar.onpointermove = (m) => { split = Math.min(75, Math.max(25, ((m.clientX - box.left) / box.width) * 100)); root.querySelector('.left').style.flexBasis = split + '%'; };
        bar.onpointerup = () => { bar.onpointermove = null; };
      };
    }

    // ----- Writing -----
    function drawWriting() {
      const t = M().tasks[a.part], n = a.part + 1, v = val(n) || '';
      root.innerHTML = shell(`<div class="panel"><b>Part ${n}</b><br>${esc(t.instr)}</div><div class="ibody two"><article class="left" style="flex-basis:${split}%">${t.prompt.map((p, i) => `<p><b data-hl="writing:${a.part}:${i}">${esc(p)}</b></p>`).join('')}${img(t.image)}</article>
        <div class="split" role="separator" aria-label="Resize panes"><span>↔</span></div><div class="qs"><textarea id="essay" aria-label="Your answer to part ${n}" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off">${esc(v)}</textarea><p class="wc">Words: <span id="wc">${words(v)}</span></p></div></div>`,
        `<nav class="inav">${M().tasks.map((_, i) => `<button data-part="${i}" class="${i === a.part ? 'on' : ''}"><b>Part ${i + 1}</b> ${words(val(i + 1))} words</button>`).join('')}<button id="submit" aria-label="Finish this test" title="Finish this test">✓</button></nav>`);
      common(); wireSplit(); paintAll();
      root.querySelector('#clock').textContent = timeLeft();
      const box = root.querySelector('#essay');
      box.oninput = () => { rec(n).v = box.value; const w = words(box.value); root.querySelector('#wc').textContent = w; root.querySelector(`[data-part="${a.part}"]`).lastChild.textContent = ` ${w} words`; save(); };
      root.querySelectorAll('[data-part]').forEach((b) => { b.onclick = () => { a.part = +b.dataset.part; draw(); }; });
      root.querySelector('#submit').onclick = finish;
    }

    // ----- Speaking -----
    async function openMic() {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)(), an = ctx.createAnalyser(), buf = new Uint8Array(512);
      an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
      let cb = null;
      const loop = setInterval(() => { if (!cb) return; an.getByteTimeDomainData(buf); cb(Math.sqrt(buf.reduce((s, x) => s + ((x - 128) / 128) ** 2, 0) / buf.length)); }, 100);
      return {
        watch(f) { cb = f; },
        stop() { clearInterval(loop); stream.getTracks().forEach((t) => t.stop()); ctx.close(); },
        record() {
          const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
          const r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 }), bits = [];
          r.ondataavailable = (e) => bits.push(e.data); r.start(1000);
          return () => new Promise((done) => { const give = () => done(new Blob(bits, { type: (type || '').split(';')[0] })); if (r.state === 'inactive') give(); else { r.onstop = give; r.stop(); } });
        },
      };
    }
    const speakingList = () => prompts(test);
    async function drawSpeaking() {
      const mine = a.mi;
      root.innerHTML = shell('<div class="ibody"><div class="page speak"><h1 id="sp-part"></h1><p id="sp-state" role="status"></p><div id="sp-main"></div><div class="level"><i></i></div><p id="sp-time"></p><button class="btn red" id="sp-next" disabled>Next</button></div></div>');
      common();
      const $ = (s) => root.querySelector(s), gone = () => over || a.mi !== mine || !$('#sp-part');
      if (!live) { try { live = await openMic(); } catch { if (!gone()) { a.phase = 'intro'; draw(); root.querySelector('#micmsg').textContent = 'The microphone is blocked. Allow it, then try again.'; } return; } }
      const list = speakingList();
      // Counts down until Next is pressed or time runs out.
      const wait = (secs, label) => new Promise((r) => {
        const end = Date.now() + secs * 1000, btn = $('#sp-next'); btn.disabled = false; btn.textContent = label;
        const t = setInterval(() => { if (gone()) { clearInterval(t); r(); return; } const s = (end - Date.now()) / 1000; $('#sp-time').textContent = clock(s); if (s <= 0) btn.onclick(); }, 200);
        btn.onclick = () => { clearInterval(t); btn.disabled = true; r(); };
      });
      for (; a.sq < list.length; a.sq += 1) {
        const q = list[a.sq];
        $('#sp-part').textContent = q.part; $('#sp-time').textContent = ''; $('#sp-next').disabled = true; $('#sp-next').textContent = 'Next';
        $('.level i').style.width = 0; live.watch(null);
        $('#sp-main').innerHTML = q.card ? cardHtml(q.card) : '<button class="link" id="sp-show">Show the question</button>';
        const show = $('#sp-show'); if (show) show.onclick = () => { $('#sp-main').innerHTML = `<p class="big">${esc(q.text)}</p>`; };
        $('#sp-state').textContent = 'The examiner is speaking';
        const heard = await say(q.card ? `Now I am going to give you a topic. You have one minute to prepare, and then please talk for one to two minutes. ${q.card.topic}` : q.text, 'Examiner', () => 1);
        if (gone()) return;
        if (!heard && show && $('#sp-show')) $('#sp-show').onclick();
        if (q.card) { $('#sp-state').textContent = 'Prepare your answer. You can use Notes.'; await wait(q.prep, 'Start talking'); if (gone()) return; }
        const end = live.record(); live.watch((v) => { const b = $('.level i'); if (b) b.style.width = Math.min(100, v * 300) + '%'; });
        $('#sp-state').textContent = '● Recording your answer';
        await wait(q.max, 'Finish answer');
        const blob = await end();
        if (gone()) return;
        try { await hooks.saveRecording(a.id, `sp${a.sq}`, blob); } catch { const u = $('#unsaved'); if (u) u.hidden = false; }
        if (gone()) return;
        a.answers[`speaking.${a.sq}`] = { v: true }; const at = a.sq; a.sq += 1; await save(true); a.sq = at;
      }
      nextModule();
    }

    function draw() {
      const pops = document.querySelector('.hlpop'); if (pops) pops.remove();
      if (a.phase === 'intro') drawIntro(); else if (mod() === 'speaking') drawSpeaking(); else if (mod() === 'writing') drawWriting(); else drawParts();
    }
    document.addEventListener('mouseup', pop);
    timer = setInterval(tick, 500);
    draw();
  }

  const cardHtml = (c) => `<div class="card"><b>${esc(c.topic)}</b><p>You should say:</p><ul>${c.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul><p>${esc(c.end)}</p></div>`;
  const prompts = (test) => test.modules.speaking.parts.flatMap((p) => (p.card ? [{ part: p.title, card: p.card, prep: p.prep, max: p.max }] : p.questions.map((text) => ({ part: p.title, text, max: p.max }))));
  const langButtons = () => `<div class="seg lang"><button data-l="en" aria-pressed="${lang === 'en'}">English</button><button data-l="gu" aria-pressed="${lang === 'gu'}" lang="gu">ગુજરાતી</button></div>`;
  const wireLang = (el, redo) => el.querySelectorAll('.lang button').forEach((b) => { b.onclick = () => { setLang(b.dataset.l); redo(); }; });

  // ---------- Report ----------
  function report(root, test, a, name, hooks) {
    const has = (m) => a.modules.includes(m);
    const rows = ['listening', 'reading'].filter(has).flatMap((m) => gradeModule(test, a, m));
    let filter = rows.some((r) => !r.ok) ? 'wrong' : 'all';
    const said = (r) => { const it = r.g.kind === 'mc' ? r.g.items.find((i) => i.n === r.n) : null; const opts = it ? it.options : r.g.kind === 'multi' ? r.g.options : null; return (v) => (opts && v ? v.split(', ').map((x) => `${x}. ${opts['ABCDEFGH'.indexOf(x)]}`).join('; ') : v); };
    const stem = (r) => { const it = (r.g.items || []).find((i) => i.n === r.n); if (it) return it.stem; if (r.g.stem) return r.g.stem; const line = (r.g.lines || r.g.table.map((x) => x.join(': '))).find((l) => l.includes(`[[${r.n}]]`)); return line.replace(/\[\[(\d+)\]\]/g, (_, n) => (+n === r.n ? '_____' : '…')); };

    const top = () => {
      a.bands = score(test, a);
      return `<h1>IELTS Academic practice report</h1><dl class="meta"><div><dt>Test taker</dt><dd>${esc(name)}</dd></div><div><dt>Test</dt><dd>${esc(a.title)}</dd></div><div><dt>Completed</dt><dd>${new Date(a.finishedAt).toLocaleDateString(undefined, { dateStyle: 'long' })}</dd></div></dl>
        <div class="bands">${ORDER.map((m) => `<div><small>${NAMES[m]}</small><strong>${a.bands[m] !== undefined ? a.bands[m].toFixed(1) : '–'}</strong><small>${!has(m) ? 'Not taken' : a.bands[m] !== undefined ? (rows.some((r) => r.m === m) ? `${rows.filter((r) => r.m === m && r.ok).length} of ${rows.filter((r) => r.m === m).length} correct` : 'From the marks below') : 'Needs marking below'}</small></div>`).join('')}<div class="all"><small>Overall band</small><strong>${a.bands.overall !== undefined ? a.bands.overall.toFixed(1) : '–'}</strong><small>${a.bands.overall !== undefined ? 'Average of the four' : 'Needs all four scores'}</small></div></div>`;
    };
    const types = () => { const t = {}; rows.forEach((r) => { const k = `${NAMES[r.m]}: ${KIND[r.g.kind]}`; (t[k] = t[k] || []).push(r); }); return Object.entries(t).map(([k, l]) => ({ k, n: l.length, ok: l.filter((r) => r.ok).length })).sort((x, y) => x.ok / x.n - y.ok / y.n); };
    const marker = (id, title) => `<fieldset class="marks"><legend>${title}</legend>${CRIT[id].map((c, i) => `<label>${c}<select data-mark="${id}" data-i="${i}"><option value="">–</option>${Array.from({ length: 10 }, (_, b) => 9 - b).map((b) => `<option ${((a.marking || {})[id] || [])[i] === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label>`).join('')}</fieldset>`;

    root.innerHTML = `<main class="report"><button class="link" id="back">Back to tests</button><div id="top">${top()}</div>
      <p class="fine">Listening and Reading bands are estimates from the published average cut-offs, because the exact ones change with each test. ${rows.length < 40 ? 'Short tests are scaled up to 40 questions, so their bands mean little. ' : ''}Writing Task 2 is counted double here.</p>
      ${rows.length ? `<h2>By question type, weakest first</h2><div class="scroll"><table class="areas"><thead><tr><th>Type</th><th>Questions</th><th>Correct</th></tr></thead><tbody>${types().map((t) => `<tr><td>${t.k}</td><td>${t.n}</td><td>${t.ok}</td></tr>`).join('')}</tbody></table></div>
        <h2>Question breakdown</h2><div class="filters"><button data-f="wrong">Incorrect</button><button data-f="all">All</button><span class="grow"></span><span id="lang"></span></div><div id="items"></div>` : ''}
      ${has('listening') ? `<h2>Listening transcripts</h2>${test.modules.listening.parts.map((p, i) => `<details><summary>Part ${i + 1}</summary><div class="rbody">${(p.script || []).map(([s, t]) => `<p><b>${esc(s)}:</b> ${esc(t)}</p>`).join('') || '<p>No transcript for this recording.</p>'}</div></details>`).join('')}` : ''}
      ${has('writing') ? `<h2>Writing</h2>${test.modules.writing.tasks.map((t, i) => { const v = (a.answers[`writing.${i + 1}`] || {}).v || ''; return `<details><summary>Task ${i + 1}: ${words(v)} words${words(v) < t.min ? `, under the ${t.min} minimum` : ''}</summary><div class="rbody">${t.prompt.map((p) => `<p><b>${esc(p)}</b></p>`).join('')}${img(t.image)}<h3>Your answer</h3><p class="essay">${esc(v) || 'No answer written.'}</p><h3>Model answer</h3><p class="essay">${esc(t.model || '')}</p></div></details>${marker('w' + (i + 1), `Mark Task ${i + 1}`)}`; }).join('')}` : ''}
      ${has('speaking') ? `<h2>Speaking</h2>${prompts(test).map((q, i) => `<div class="answer"><p><b>${esc(q.part)}.</b> ${esc(q.card ? q.card.topic : q.text)}</p><div data-rec="${i}"><button class="btn">Play my answer</button></div><details><summary>Sample answer</summary><div class="rbody">${esc((test.modules.speaking.models || [])[i] || 'None')}</div></details></div>`).join('')}${marker('sp', 'Mark Speaking')}` : ''}
      ${has('writing') || has('speaking') ? '<p class="fine">Mark each part from 0 to 9 with the <a href="https://ielts.org/take-a-test/your-results/ielts-scoring-in-detail" target="_blank" rel="noopener noreferrer">official band descriptions</a>. AI marking can fill these in later.</p>' : ''}</main>`;

    root.querySelector('#back').onclick = hooks.back;
    const list = () => {
      root.querySelectorAll('.filters [data-f]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.f === filter));
      const box = root.querySelector('#lang'); box.innerHTML = langButtons(); wireLang(box, list);
      const open = [...root.querySelectorAll('#items details[open]')].map((d) => d.dataset.k);
      root.querySelector('#items').innerHTML = rows.filter((r) => filter === 'all' || !r.ok).map((r) => { const f = said(r), id = `${r.m}.${r.n}`, gu = lang === 'gu'; return `<details data-k="${id}" ${open.includes(id) ? 'open' : ''}><summary><span class="tag ${r.ok ? 'ok' : 'no'}">${r.ok ? 'Correct' : r.given ? 'Incorrect' : 'Not answered'}</span><span class="where">${NAMES[r.m]} ${r.n}${r.helped ? ', used help' : ''}</span><span class="stem">${esc(stem(r))}</span></summary>
        <div class="rbody"><p><b>Your answer:</b> ${esc(f(r.given) || 'None')}</p><p><b>Correct answer:</b> ${esc(f(r.want))}</p><p lang="${gu && r.key.whyGu ? 'gu' : 'en'}">${esc((gu && r.key.whyGu) || r.key.why)}</p>${r.key.where ? `<p><b>Where to find it:</b> Part ${r.pi + 1}. ${esc(r.key.where)}</p>` : ''}</div></details>`; }).join('') || '<p>No questions in this list.</p>';
    };
    if (rows.length) { list(); root.querySelectorAll('.filters [data-f]').forEach((b) => { b.onclick = () => { filter = b.dataset.f; list(); }; }); }
    root.querySelectorAll('[data-mark]').forEach((s) => { s.onchange = () => { const m = (a.marking = a.marking || {}); m[s.dataset.mark] = m[s.dataset.mark] || [null, null, null, null]; m[s.dataset.mark][+s.dataset.i] = s.value === '' ? null : +s.value; root.querySelector('#top').innerHTML = top(); hooks.save(a); }; });
    root.querySelectorAll('[data-rec] button').forEach((b) => { b.onclick = async () => {
      const box = b.parentElement; b.disabled = true;
      let blob = null, failed = false; try { blob = await hooks.recording(a.id, `sp${box.dataset.rec}`); } catch { failed = true; }
      if (failed) { b.disabled = false; b.textContent = 'Could not load. Try again'; return; }
      if (!blob) { box.textContent = 'No recording for this question.'; return; }
      const au = document.createElement('audio'); au.controls = true; au.src = URL.createObjectURL(blob); box.replaceChildren(au); au.play().catch(() => {});
    }; });
  }

  function valid(t) {
    try {
      return Object.keys(t.modules).length > 0 && Object.entries(t.modules).every(([m, x]) => {
        if (m === 'writing') return x.minutes > 0 && x.tasks.length === 2 && x.tasks.every((k) => k.instr && Array.isArray(k.prompt));
        if (m === 'speaking') return x.parts.every((p) => p.title && p.max > 0 && (p.card ? p.prep > 0 : p.questions.length));
        const ns = x.parts.flatMap((p) => p.groups.flatMap(numbersOf).filter((n) => p.key[n].a.length && p.key[n].why));
        const total = x.parts.reduce((s, p) => s + p.groups.flatMap(numbersOf).length, 0);
        return !!CUTS[m] && total > 0 && ns.length === total && new Set(ns).size === total && (m === 'reading' ? x.minutes > 0 && x.parts.every((p) => p.passage) : x.parts.every((p) => p.audio || p.script));
      });
    } catch { return false; }
  }
  window.Ielts = { run, create, report, valid, score, gradeModule, half, band, NAMES, ORDER, castVoices };
})();
