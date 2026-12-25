// Access code, home screen, and routing between exam and report.
(function () {
  const root = document.getElementById('app');
  const { esc } = window.Report;
  const { dialog } = window.Exam;
  let me = null, side = 'inbde';

  const messages = {
    wrong_pin: 'That code is not right.', weak_pin: 'Choose a less predictable code.', bad_pin: 'Use exactly 4 digits.',
    bad_key: 'That setup key is not right.', already_set: 'The code is already set. Reload and sign in.',
    offline: 'Could not reach the server. Check the connection and try again.', server: 'The server had a problem. Try again in a minute.',
    needs_backend: 'Adding tests needs the private backend.', bad_test: 'That file is not a valid test.',
    test_in_use: 'That test has already been started, so it cannot be replaced. Add the corrected copy under a new ID.',
  };
  const say = (e) => (e.code === 'locked' ? `Too many wrong codes. Try again in ${Math.max(1, Math.ceil((e.wait || 60) / 60))} minutes.` : messages[e.code] || 'Something went wrong. Try again.');
  const expired = (e) => { if (e.code === 'signed_out') { me = null; gate('Please enter the code again.'); return true; } return false; };

  async function gate(note) {
    let ready;
    try { ready = await window.Store.status(); } catch (e) { root.innerHTML = `<main class="gate"><p>${say(e)}</p><button class="btn" onclick="location.reload()">Retry</button></main>`; return; }
    const pin = (id, label) => `<label>${label}<input id="${id}" class="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required /></label>`;
    root.innerHTML = `<main class="gate"><form>${ready ? `<h1>Enter code</h1>${pin('pin', '4-digit code')}` : `<h1>Set up access</h1><p>Choose the 4-digit code that opens this page.</p>
      ${window.Store.live ? '<label>Setup key<input id="key" autocomplete="off" required /></label>' : ''}<label>Candidate name<input id="name" maxlength="60" autocomplete="off" required /></label>${pin('pin', 'New code')}${pin('pin2', 'Repeat code')}`}
      <p class="err" role="alert">${esc(note || '')}</p><button class="btn primary">${ready ? 'Open' : 'Save code'}</button></form></main>`;
    const $ = (s) => root.querySelector(s), err = $('.err');
    $('input').focus();
    $('form').onsubmit = async (ev) => {
      ev.preventDefault();
      const code = $('#pin').value, btn = $('.btn');
      if (!ready && code !== $('#pin2').value) { err.textContent = 'The two codes do not match.'; return; }
      btn.disabled = true; err.textContent = '';
      try {
        me = ready ? await window.Store.login(code) : await window.Store.setup(code, $('#name').value.trim(), $('#key') ? $('#key').value.trim() : '');
        choose();
      } catch (e) { err.textContent = say(e); $('#pin').value = ''; $('#pin').focus(); } finally { btn.disabled = false; }
    };
  }

  function choose() {
    root.innerHTML = `<main class="choose"><h1>Which test today?</h1><div class="squares"><button data-side="inbde">INBDE</button><button data-side="ielts">IELTS</button></div><button class="link" id="lock">Lock</button></main>`;
    root.querySelectorAll('[data-side]').forEach((b) => { b.onclick = () => { side = b.dataset.side; home(); }; });
    root.querySelector('#lock').onclick = lock;
  }
  const lock = async () => { try { await window.Store.logout(); } catch { /* signed out here anyway */ } finally { me = null; gate(); } };

  async function home() {
    root.innerHTML = '<main class="home"><p>Loading…</p></main>';
    let tests, attempts;
    try { [tests, attempts] = await Promise.all([window.Store.tests(), window.Store.attempts()]); } catch (e) { if (!expired(e)) root.innerHTML = `<main class="home"><p>${say(e)}</p><button class="btn" id="again">Try again</button></main>`; const b = root.querySelector('#again'); if (b) b.onclick = home; return; }
    attempts = attempts.filter((a) => a.exam === side); tests = tests.filter((t) => t.exam === side);
    attempts.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    const active = attempts.filter((a) => a.status === 'active'), done = attempts.filter((a) => a.status === 'done');
    const day = (d) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const group = (title, list) => (list.length ? `<h2>${title}</h2><ul class="cards">${list.map((t) => `<li><div><strong>${esc(t.title)}</strong><span>${esc(t.note || '')}</span>${t.exam === 'ielts' ? '' : `<span>${t.items} questions over two days</span>`}</div><button class="btn primary" data-start="${esc(t.id)}">Start</button></li>`).join('')}</ul>` : '');
    root.innerHTML = `<main class="home"><header><h1>${side === 'ielts' ? 'IELTS Academic' : 'INBDE'} practice tests</h1><div><button class="link" id="swap">Switch test</button><button class="link" id="code">Change code</button>${window.Store.live ? '<button class="link" id="add">Add test file</button><input type="file" id="file" accept=".json" hidden />' : ''}<button class="link" id="lock">Lock</button></div></header>
      ${window.Store.live ? '' : '<p class="banner">Preview. Progress is saved in this browser only, and the code is not secure yet.</p>'}
      ${active.length ? `<h2>In progress</h2><ul class="cards">${active.map((a) => `<li><div><strong>${esc(a.title)}</strong><span>Last opened ${day(a.updatedAt)}</span></div><button class="btn primary" data-resume="${esc(a.id)}">Resume</button></li>`).join('')}</ul>` : ''}
      ${group('Full tests', tests.filter((t) => t.kind !== 'sample'))}
      ${group('Samples for trying the screen', tests.filter((t) => t.kind === 'sample'))}
      ${done.length ? `<h2>Results</h2><ul class="cards">${done.map((a) => `<li><div><strong>${esc(a.title)}</strong><span>${day(a.finishedAt)}</span><span>${outcome(a)}</span></div><button class="btn" data-view="${esc(a.id)}">View report</button></li>`).join('')}</ul>` : ''}
      <p class="fine">Independent practice tool. Not affiliated with ${side === 'ielts' ? 'the IELTS partners' : 'the JCNDE, the ADA, or Pearson VUE'}.</p></main>`;
    const on = (sel, f) => root.querySelectorAll(sel).forEach((b) => { b.onclick = async () => { try { await f(b); } catch (e) { if (!expired(e)) dialog('Problem', `<p>${esc(say(e))}</p>`, ['Close']); } }; });
    on('[data-start]', async (b) => {
      const test = await window.Store.test(b.dataset.start);
      if (test.exam === 'ielts') { startIelts(test); return; }
      const i = await dialog(test.title, '<p><b>Exam conditions</b> has no help, like the test center.</p><p><b>With help</b> adds Hint and Explain buttons. The report shows which questions used them.</p>', ['Exam conditions', 'With help', 'Cancel']);
      if (i < 2) exam(test, window.Exam.create(test, i === 1));
    });
    on('[data-resume]', async (b) => { const a = await window.Store.attempt(b.dataset.resume); const t = await window.Store.test(a.testId); open(t, a); });
    on('[data-view]', async (b) => { const a = await window.Store.attempt(b.dataset.view); open(await window.Store.test(a.testId), a); });
    on('#lock', lock);
    on('#swap', choose);
    on('#code', changeCode);
    on('#add', () => root.querySelector('#file').click());
    const file = root.querySelector('#file');
    if (file) file.onchange = async () => {
      try { let t; try { t = JSON.parse(await file.files[0].text()); } catch { t = null; } if (!valid(t)) throw { code: 'bad_test' }; await window.Store.importTest(t); home(); } catch (e) { if (!expired(e)) dialog('Problem', `<p>${esc(say(e))}</p>`, ['Close']); }
    };
  }

  function valid(t) {
    if (t && t.exam === 'ielts') return !!(t.id && t.title && window.Ielts.valid(t));
    const ids = new Set();
    return !!(t && t.id && t.title && t.exam && Array.isArray(t.sections) && t.sections.length && t.sections.every((s) => s.n && s.day && s.minutes && Array.isArray(s.items) && s.items.length && s.items.every((i) => {
      const ok = i.id && !ids.has(i.id) && i.stem && Array.isArray(i.options) && i.options.length > 1 && i.options.length < 6 && Number.isInteger(i.answer) && i.options[i.answer] !== undefined && (!i.caseId || (t.cases && t.cases[i.caseId]));
      ids.add(i.id); return ok;
    })));
  }

  function changeCode() {
    root.innerHTML = `<main class="gate"><form><h1>Change code</h1>${[['old', 'Current code'], ['pin', 'New code'], ['pin2', 'Repeat new code']].map(([i, l]) => `<label>${l}<input id="${i}" class="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required /></label>`).join('')}<p class="err" role="alert"></p><button class="btn primary">Save</button> <button class="btn" type="button" id="cancel">Cancel</button></form></main>`;
    const $ = (s) => root.querySelector(s);
    $('#cancel').onclick = home;
    $('form').onsubmit = async (e) => {
      e.preventDefault();
      if ($('#pin').value !== $('#pin2').value) { $('.err').textContent = 'The two codes do not match.'; return; }
      try { await window.Store.changePin($('#old').value, $('#pin').value); home(); } catch (x) { if (!expired(x)) $('.err').textContent = say(x); }
    };
  }

  const outcome = (a) => (a.exam === 'ielts' ? [...window.Ielts.ORDER, 'overall'].filter((m) => (a.bands || {})[m] !== undefined).map((m) => `${window.Ielts.NAMES[m] || 'Overall'} ${a.bands[m].toFixed(1)}`).join(', ') || 'Ready for marking' : `${a.pass ? 'Pass' : 'Fail'}, estimated ${a.score}`);

  async function startIelts(test) {
    const I = window.Ielts, has = I.ORDER.filter((m) => test.modules[m]);
    let pick = null;
    const i = await dialog(test.title, `<p>Choose what to take.</p><div class="seg mods">${has.length > 1 ? '<button data-m="all" aria-pressed="true">Full test</button>' : ''}${has.map((m) => `<button data-m="${m}" aria-pressed="${has.length === 1}">${I.NAMES[m]}</button>`).join('')}</div><p><b>With help</b> adds hints and explanations in English and Gujarati.</p>`, ['Exam conditions', 'With help', 'Cancel'], 2, (host) => {
      host.querySelectorAll('.mods button').forEach((b) => { b.onclick = () => { pick = b.dataset.m === 'all' ? null : [b.dataset.m]; host.querySelectorAll('.mods button').forEach((x) => x.setAttribute('aria-pressed', x === b)); }; });
    });
    if (i < 2) open(test, I.create(test, pick || has, i === 1));
  }

  const keepMarks = (x) => { x.updatedAt = new Date().toISOString(); return window.Store.saveAttempt(x).catch((e) => { if (!expired(e)) dialog('Problem', `<p>${esc(say(e))}</p>`, ['Close']); }); };
  function open(test, a) {
    if (a.exam !== 'ielts') { if (a.status === 'done') report(test, a); else exam(test, a); return; }
    scrollTo(0, 0);
    const audio = { saveRecording: (...x) => window.Store.saveRecording(...x), recording: (...x) => window.Store.recording(...x) };
    if (a.status === 'done') window.Ielts.report(root, test, a, me.name, { back: home, save: keepMarks, ...audio });
    else window.Ielts.run(root, test, a, me.name, { save: (x) => window.Store.saveAttempt(x), exit: home, finish: (x) => open(test, x), ...audio });
  }

  const exam = (test, a) => window.Exam.run(root, test, a, me.name, { save: window.Store.saveAttempt, exit: home, finish: (x) => report(test, x) });
  const report = (test, a) => { scrollTo(0, 0); window.Report.render(root, test, a, me.name, { back: home, save: keepMarks }); };

  (async () => { try { me = await window.Store.resume(); } catch { me = null; } if (me) choose(); else gate(); })();
})();
