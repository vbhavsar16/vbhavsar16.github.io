// Scoring and the result report.
(function () {
  const FK = {
    1: 'Molecular, biochemical, cellular, and systems-level development, structure and function',
    2: 'Physics and chemistry to explain normal biology and pathobiology',
    3: 'Physics and chemistry to explain the characteristics and use of technologies and materials',
    4: 'Principles of genetic, congenital and developmental diseases and conditions',
    5: 'Cellular and molecular bases of immune and non-immune host defense mechanisms',
    6: 'General and disease-specific pathology to assess patient risk',
    7: 'Biology of microorganisms in physiology and pathology',
    8: 'Pharmacology',
    9: 'Behavioral sciences, ethics, and jurisprudence',
    10: 'Research methodology and analysis, and informatics tools',
  };
  const CC = { dtp: 'Diagnosis and Treatment Planning', ohm: 'Oral Health Management', pp: 'Practice and Profession' };
  // The board does not publish how raw scores become scale scores. This line is our own
  // assumption: 65% correct sits at the passing score of 75.
  const PASS_RAW = 0.65;
  const scale = (raw) => Math.round(raw < PASS_RAW ? 49 + (raw / PASS_RAW) * 26 : 75 + ((raw - PASS_RAW) / (1 - PASS_RAW)) * 24);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^https:\/\//i.test(u || '') ? u : '#');
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

  function grade(test, attempt) {
    const rows = [];
    test.sections.forEach((sec) => sec.items.forEach((it, i) => {
      const r = attempt.answers[it.id] || {};
      rows.push({ it, sec: sec.n, no: i + 1, a: r.a ?? null, ok: r.a === it.answer, flag: !!r.f, helped: !!r.h, t: r.t || 0, note: r.n || '' });
    }));
    const tally = (keys, pick) => keys.map((k) => {
      const set = rows.filter((r) => pick(r, k));
      return { k, n: set.length, ok: set.filter((r) => r.ok).length, t: set.reduce((s, r) => s + r.t, 0) };
    }).filter((x) => x.n);
    const ok = rows.filter((r) => r.ok).length;
    const raw = rows.length ? ok / rows.length : 0;
    const score = scale(raw);
    return {
      rows, ok, n: rows.length, raw, score, pass: raw >= PASS_RAW,
      blank: rows.filter((r) => r.a === null).length,
      helped: rows.filter((r) => r.helped).length,
      cc: tally(Object.keys(CC), (r, k) => r.it.cc === k),
      fk: tally(Object.keys(FK), (r, k) => (r.it.fk || []).includes(+k)),
      sec: tally(test.sections.map((s) => s.n), (r, k) => r.sec === k),
      topic: tally([...new Set(rows.map((r) => r.it.topic || 'Other'))], (r, k) => (r.it.topic || 'Other') === k)
        .sort((a, b) => a.ok / a.n - b.ok / b.n),
    };
  }

  const level = (x) => { const p = x.ok / x.n; return p >= PASS_RAW + 0.1 ? 'Above' : p >= PASS_RAW - 0.05 ? 'Near' : 'Below'; };
  const table = (title, list, name) => `
    <h2>${title}</h2>
    <div class="scroll"><table class="areas"><thead><tr><th>Area</th><th>Items</th><th>Correct</th><th class="barcol">Percent correct</th><th>Passing standard</th></tr></thead><tbody>
    ${list.map((x) => { const p = Math.round((x.ok / x.n) * 100); return `<tr><td>${esc(name(x.k))}</td><td>${x.n}</td><td>${x.ok}</td>
      <td><div class="bar"><i style="width:${p}%"></i><b style="left:${PASS_RAW * 100}%"></b></div><span>${p}%</span></td><td class="lv ${level(x)}">${level(x)}</td></tr>`; }).join('')}
    </tbody></table></div>`;

  function explainHtml(it, chosen) {
    return `
      <ol class="ropts" type="A">${it.options.map((o, i) => `<li class="${i === it.answer ? 'right' : i === chosen ? 'wrong' : ''}">
        <span>${esc(o)}</span>${i === it.answer ? ' <em>Correct answer</em>' : i === chosen ? ' <em>Your answer</em>' : ''}
        ${it.why && it.why[i] ? `<small>${esc(it.why[i])}</small>` : ''}</li>`).join('')}</ol>
      <p>${esc(it.explain)}</p>
      ${(it.refs || []).length ? `<p><strong>In your notes:</strong> ${it.refs.map((r) => esc(r.label)).join('; ')}</p>` : ''}
      ${(it.links || []).length ? `<p><strong>Learn more:</strong> ${it.links.map((l) => `<a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join(', ')}</p>` : ''}`;
  }

  function render(root, test, attempt, name, hooks) {
    const g = grade(test, attempt);
    let filter = g.rows.some((r) => !r.ok) ? 'wrong' : 'all';
    let shown = 25;
    const pick = () => g.rows.filter((r) => filter === 'all' || (filter === 'wrong' ? !r.ok : filter === 'flag' ? r.flag : r.helped));
    const list = () => {
      const rows = pick();
      root.querySelector('#items').innerHTML = rows.slice(0, shown).map((r) => `
        <details data-id="${esc(r.it.id)}"><summary><span class="tag ${r.ok ? 'ok' : 'no'}">${r.a === null ? 'Not answered' : r.ok ? 'Correct' : 'Incorrect'}</span>
          <span class="where">Section ${r.sec}, item ${r.no}</span><span class="stem">${esc(r.it.stem)}</span><span class="where">${clock(r.t)}</span></summary>
          <div class="rbody">${window.Exam.contextHtml(test, r.it)}${explainHtml(r.it, r.a)}
          <label class="note">My note, or a problem with this question<textarea rows="2">${esc(r.note)}</textarea></label></div></details>`).join('')
        + (rows.length > shown ? `<button class="btn" id="more">Show ${Math.min(25, rows.length - shown)} more of ${rows.length}</button>` : '')
        || '<p>No questions in this list.</p>';
      root.querySelectorAll('.filters button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.f === filter));
      const more = root.querySelector('#more');
      if (more) more.onclick = () => { shown += 25; list(); };
      root.querySelectorAll('textarea').forEach((t) => {
        t.onchange = () => { const id = t.closest('details').dataset.id; (attempt.answers[id] = attempt.answers[id] || {}).n = t.value; g.rows.find((r) => r.it.id === id).note = t.value; hooks.save(attempt); };
      });
    };
    const count = (f) => { const keep = filter; filter = f; const n = pick().length; filter = keep; return n; };
    root.innerHTML = `
      <main class="report"><button class="link" id="back">Back to tests</button>
      <h1>Examination results</h1>
      <dl class="meta"><div><dt>Candidate</dt><dd>${esc(name)}</dd></div><div><dt>Examination</dt><dd>INBDE practice: ${esc(test.title)}</dd></div>
        <div><dt>Completed</dt><dd>${new Date(attempt.finishedAt).toLocaleDateString(undefined, { dateStyle: 'long' })}</dd></div></dl>
      <section class="verdict ${g.pass ? 'pass' : 'fail'}"><div><small>Result</small><strong>${g.pass ? 'Pass' : 'Fail'}</strong></div>
        <div><small>Estimated scale score</small><strong>${g.score}</strong><small>Range 49 to 99, passing is 75</small></div>
        <div><small>Correct</small><strong>${g.ok} of ${g.n}</strong><small>${g.blank} not answered${g.helped ? `, ${g.helped} with help` : ''}</small></div></section>
      <p class="fine">The board does not publish how it converts correct answers into a scale score. This estimate assumes ${PASS_RAW * 100}% correct is a passing 75, so treat it as a guide. On the real exam, people who pass see only "Pass". The tables below follow the breakdown the board gives to people who do not pass.</p>
      ${table('Clinical component areas', g.cc, (k) => CC[k])}
      ${table('Foundation knowledge areas', g.fk, (k) => `FK ${k}. ${FK[k]}`)}
      <h2>Pacing</h2><div class="scroll"><table class="areas"><thead><tr><th>Section</th><th>Items</th><th>Correct</th><th>Time used</th><th>Average per item</th></tr></thead><tbody>
      ${g.sec.map((x) => `<tr><td>Section ${x.k}</td><td>${x.n}</td><td>${x.ok}</td><td>${clock(x.t)}</td><td>${clock(x.t / x.n)}</td></tr>`).join('')}</tbody></table></div>
      ${table('Topics to study, weakest first', g.topic.slice(0, 12), (k) => k)}
      <h2>Question breakdown</h2><div class="filters">${[['wrong', 'Incorrect'], ['flag', 'Flagged'], ['help', 'Used help'], ['all', 'All']].map(([f, l]) => `<button data-f="${f}">${l} (${count(f)})</button>`).join('')}</div>
      <div id="items"></div></main>`;
    root.querySelector('#back').onclick = hooks.back;
    root.querySelectorAll('.filters button').forEach((b) => { b.onclick = () => { filter = b.dataset.f; shown = 25; list(); }; });
    list();
  }
  window.Report = { grade, render, explainHtml, esc, scale };
})();
