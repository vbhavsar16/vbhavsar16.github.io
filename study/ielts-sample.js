// Throwaway IELTS content for checking the software. Nothing here is study material.
(function () {
  const k = (a, where, hint) => ({
    a: [].concat(a), where,
    hint: hint || 'This is where a hint appears. It points to the right place without giving the answer.',
    hintGu: 'અહીં સંકેત દેખાશે. તે જવાબ આપ્યા વગર સાચી જગ્યા બતાવે છે.',
    why: 'This is where the full explanation appears.',
    whyGu: 'અહીં સંપૂર્ણ સમજૂતી ગુજરાતીમાં દેખાશે.',
  });
  const map = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 260"><rect width="520" height="260" fill="#fff" stroke="#333"/><path d="M0 130H520M260 0V260" stroke="#bbb" stroke-width="26"/>' +
    '<g fill="#e8e8e8" stroke="#333"><rect x="50" y="30" width="110" height="60"/><rect x="360" y="30" width="110" height="60"/><rect x="50" y="170" width="110" height="60"/></g>' +
    '<g font-family="Arial" font-size="24" font-weight="bold" text-anchor="middle"><text x="105" y="68">A</text><text x="415" y="68">B</text><text x="105" y="208">C</text><text x="420" y="250" font-size="16">Entrance</text></g></svg>');
  const chart = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 240"><rect width="420" height="240" fill="#fff"/><path d="M50 20V200H400" stroke="#333" fill="none"/><g fill="#444"><rect x="80" y="120" width="50" height="80"/><rect x="180" y="80" width="50" height="120"/><rect x="280" y="40" width="50" height="160"/></g>' +
    '<g font-family="Arial" font-size="14" text-anchor="middle"><text x="105" y="220">Red</text><text x="205" y="220">Green</text><text x="305" y="220">Blue</text><text x="35" y="125">20</text><text x="35" y="85">30</text><text x="35" y="45">40</text></g></svg>');

  window.SAMPLE_TESTS.push({
    id: 'sample-ielts', exam: 'ielts', kind: 'sample', title: 'IELTS quick sample',
    note: 'A short version of every module. Placeholder questions only.',
    modules: {
      listening: { check: 120, parts: [
        { script: [['Narrator', 'Part 1. This is a sound check. You will hear a sample caller give a name and a number.'], ['Woman', 'Hello. The sample name is Green. G, R, double E, N.'], ['Man', 'Thank you. And the number?'], ['Woman', 'The number is seven. The box is blue.']],
          groups: [{ range: '1–3', instr: 'Complete the notes. Write **ONE WORD AND/OR A NUMBER** for each answer.', kind: 'gaps', title: 'Sample call', lines: ['Name: [[1]]', 'Number: [[2]]', 'Color of the box: [[3]]'] }],
          key: { 1: k('Green', '"The sample name is Green."'), 2: k(['7', 'seven'], '"The number is seven."'), 3: k('blue', '"The box is blue."') } },
        { script: [['Narrator', 'Part 2. You will hear directions for a sample map.'], ['Man', 'The shop is at the top left. The cafe is at the top right. The office is at the bottom left.']],
          groups: [{ range: '4–6', instr: 'Label the map. Choose the correct letter, **A–C**.', kind: 'match', image: map, bank: [['A', ''], ['B', ''], ['C', '']], items: [{ n: 4, stem: 'Shop' }, { n: 5, stem: 'Cafe' }, { n: 6, stem: 'Office' }] }],
          key: { 4: k('A', '"The shop is at the top left."'), 5: k('B', '"The cafe is at the top right."'), 6: k('C', '"The office is at the bottom left."') } },
        { script: [['Narrator', 'Part 3. You will hear two sample speakers.'], ['Woman', 'I will bring the pens and the paper.'], ['Man', 'Good. We will meet on Tuesday.']],
          groups: [
            { range: '7–8', instr: 'Choose **TWO** correct answers.', kind: 'multi', ns: [7, 8], stem: 'Which TWO things will the woman bring?', options: ['Pens', 'Chairs', 'Paper', 'Lamps', 'Cups'] },
            { range: '9', instr: 'Choose the correct answer.', kind: 'mc', items: [{ n: 9, stem: 'When will they meet?', options: ['Monday', 'Tuesday', 'Friday'] }] }],
          key: { 7: k('A', '"I will bring the pens and the paper."'), 8: k('C', '"I will bring the pens and the paper."'), 9: k('B', '"We will meet on Tuesday."') } },
        { script: [['Narrator', 'Part 4. You will hear a sample talk.'], ['Man', 'This is the end of the sound check. The last word is finish.']],
          groups: [{ range: '10', instr: 'Complete the sentence. Write **ONE WORD ONLY**.', kind: 'gaps', lines: ['The last word is [[10]].'] }],
          key: { 10: k('finish', '"The last word is finish."') } },
      ] },
      reading: { minutes: 60, parts: [
        { passage: { title: 'Sample text one', paras: [['', 'This is sample text for checking the screen. The first box is red and holds four pens. It was opened on a Monday.'], ['', 'Select any words in this text to highlight them. The second box is empty.']] },
          groups: [
            { range: '1–3', instr: 'Choose **TRUE** if the statement agrees with the information given in the text, choose **FALSE** if the statement contradicts the information, or choose **NOT GIVEN** if there is no information on this.', kind: 'tfng', options: ['TRUE', 'FALSE', 'NOT GIVEN'], items: [{ n: 1, stem: 'The first box is red.' }, { n: 2, stem: 'The second box holds four pens.' }, { n: 3, stem: 'The boxes were expensive.' }] },
            { range: '4–5', instr: 'Complete the table. Choose **ONE WORD ONLY** from the text for each answer.', kind: 'gaps', table: [['Box', 'Detail'], ['First', 'holds four [[4]]'], ['Second', 'is [[5]]']] }],
          key: { 1: k('TRUE', '"The first box is red"'), 2: k('FALSE', '"The second box is empty."'), 3: k('NOT GIVEN', 'The text never mentions price.'), 4: k('pens', '"holds four pens"'), 5: k('empty', '"The second box is empty."') } },
        { passage: { title: 'Sample text two', paras: [['A', 'Paragraph A is about apples.'], ['B', 'Paragraph B is about boats.'], ['C', 'Paragraph C is about clocks.']] },
          groups: [
            { range: '6–8', instr: 'Choose the correct heading for each paragraph.', kind: 'match', bankTitle: 'List of headings', bank: [['i', 'Telling the time'], ['ii', 'A fruit'], ['iii', 'Travel on water'], ['iv', 'A cold day']], items: [{ n: 6, stem: 'Paragraph A' }, { n: 7, stem: 'Paragraph B' }, { n: 8, stem: 'Paragraph C' }] },
            { range: '9–10', instr: 'Complete the summary using the list of words, **A–D**.', kind: 'gaps', bank: [['A', 'fruit'], ['B', 'water'], ['C', 'music'], ['D', 'snow']], lines: ['Apples are a kind of [[9]]. Boats travel on [[10]].'] }],
          key: { 6: k('ii', 'Paragraph A'), 7: k('iii', 'Paragraph B'), 8: k('i', 'Paragraph C'), 9: k('A', 'Paragraph A'), 10: k('B', 'Paragraph B') } },
        { passage: { title: 'Sample text three', paras: [['', 'This is the last sample text. The writer says that the screen should be easy to read.']] },
          groups: [{ range: '11', instr: 'Choose the correct answer.', kind: 'mc', items: [{ n: 11, stem: 'What does the writer say about the screen?', options: ['It should be large.', 'It should be easy to read.', 'It should be blue.', 'It should be loud.'] }] }],
          key: { 11: k('B', '"the screen should be easy to read"') } },
      ] },
      writing: { minutes: 60, tasks: [
        { instr: 'You should spend about 20 minutes on this task. Write at least 150 words.', min: 150, prompt: ['The chart below shows sample numbers for three colors.', 'Type anything here to check the writing screen.'], image: chart, model: 'A model answer appears here.' },
        { instr: 'You should spend about 40 minutes on this task. Write at least 250 words.', min: 250, prompt: ['This is a placeholder essay question.', 'Type anything here to check the writing screen.'], model: 'A model answer appears here.' },
      ] },
      speaking: { parts: [
        { title: 'Part 1', questions: ['This is a microphone check. Please say your name.', 'Please count from one to five.'], max: 60 },
        { title: 'Part 2', card: { topic: 'Describe the room you are in.', points: ['how big it is', 'what color it is', 'what is in it'], end: 'and say whether you like it.' }, prep: 60, max: 120 },
        { title: 'Part 3', questions: ['This is the last sample question. Please say goodbye.'], max: 90 },
      ], models: ['A sample answer appears here.', 'A sample answer appears here.', 'A sample answer appears here.', 'A sample answer appears here.'] },
    },
  });
})();
