// Throwaway content for checking the software. Nothing here is study material.
(function () {
  const FK = 10;
  const CC = ['dtp', 'ohm', 'pp'];
  let seq = 0;
  const q = (stem, options, answer, extra) => {
    const i = seq++;
    return Object.assign({
      id: 's' + i, stem, options, answer,
      fk: [(i % FK) + 1], cc: CC[i % 3], topic: 'Software check',
      hint: 'This is where a hint appears. It nudges without giving the answer.',
      explain: 'This is where the full explanation appears, including why each other option is wrong.',
      why: options.map((o, k) => (k === answer ? 'Correct.' : 'Placeholder reason this option is wrong.')),
      refs: [{ label: 'Your study notes: file and page go here' }],
      links: [{ label: 'Video link goes here', url: 'https://www.youtube.com/@MentalDental' }],
    }, extra || {});
  };

  const picture = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#1b1b1b"/>' +
    '<g fill="#8d8d8d"><rect x="90" y="90" width="110" height="180" rx="30"/><circle cx="330" cy="180" r="78"/><path d="M470 270 L540 95 L610 270 Z"/></g>' +
    '<g fill="#fff" font-family="Arial" font-size="26" text-anchor="middle"><text x="145" y="320">A</text><text x="330" y="320">B</text><text x="540" y="320">C</text></g></svg>');

  const cases = {
    c1: {
      box: [
        ['Patient', 'Male, 40 years old'],
        ['Chief Complaint', '"This is a sample patient. I am here to test the screen."'],
        ['Background and/or Patient History', ['Sample condition', 'Takes sample tablet, one per day', 'Owns a red bicycle']],
        ['Current Findings', ['Blood pressure 120/80 mmHg', 'Tooth 3 is missing in the sample chart', 'Tooth 14 has a crown in the sample chart']],
      ],
      tabs: [
        { label: 'Dental Chart', chart: { 3: { s: 'missing' }, 14: { s: 'crown' }, 19: { s: 'caries' }, 30: { s: 'restored' }, 8: { pd: [3, 2, 3] }, 9: { pd: [3, 2, 4] } } },
        { label: 'Image', image: picture },
      ],
    },
    c2: {
      box: [
        ['Patient', 'Female, 25 years old'],
        ['Chief Complaint', '"My screen should show a patient box."'],
        ['Background and/or Patient History', 'No conditions listed'],
        ['Current Findings', ['Temperature 98.6 °F', 'Carries a blue umbrella']],
      ],
      tabs: [],
    },
  };

  const c1 = () => [
    q('How old is the patient in the patient box?', ['25', '40', '55', '70'], 1, { caseId: 'c1' }),
    q('What color is the patient\'s bicycle?', ['Blue', 'Green', 'Red', 'Yellow'], 2, { caseId: 'c1' }),
    q('In the dental chart, which tooth is marked missing?', ['3', '14', '19', '30'], 0, { caseId: 'c1' }),
    q('In the image, which label is under the circle?', ['A', 'B', 'C'], 1, { caseId: 'c1' }),
  ];
  const c2 = () => [
    q('What does the patient carry?', ['A red hat', 'A blue umbrella', 'A green bag', 'A yellow coat'], 1, { caseId: 'c2' }),
    q('Each of the following appears in the patient box EXCEPT one. Which one is the EXCEPTION?', ['Age', 'Temperature', 'Shoe size', 'Chief complaint'], 2, { caseId: 'c2' }),
  ];

  const quick = {
    id: 'sample-quick', exam: 'inbde', kind: 'sample', title: 'Quick sample',
    note: 'Six short sections, 10 minutes each. Placeholder questions only.',
    cases,
    sections: [
      { n: 1, day: 1, minutes: 10, items: [
        q('How many days are in one week?', ['5', '6', '7', '8'], 2),
        q('Which shape in the image has three sides?', ['Shape A', 'Shape B', 'Shape C'], 2, { image: picture }),
        q('Which of these is NOT a color?', ['Red', 'Blue', 'Table', 'Green', 'Yellow'], 2),
        q('Highlight this sentence with the mouse to try the Highlight tool. What is 2 + 2?', ['3', '4', '5', '6'], 1),
        q('Right-click an option to cross it out. Which number is the largest?', ['10', '20', '30', '40'], 3),
      ] },
      { n: 2, day: 1, minutes: 10, items: [
        q('Which month comes after March?', ['April', 'May', 'June'], 0),
        q('How many minutes are in one hour?', ['30', '45', '60', '90'], 2),
        q('Ice is frozen', ['milk.', 'water.', 'sand.', 'oil.'], 1),
      ] },
      { n: 3, day: 1, minutes: 10, items: [
        q('Which animal barks?', ['Cat', 'Dog', 'Fish', 'Cow'], 1),
        q('Which is used to tell time?', ['Clock', 'Spoon', 'Pillow'], 0),
        q('What is 10 minus 3?', ['5', '6', '7', '8'], 2),
      ] },
      { n: 4, day: 1, minutes: 10, items: c1() },
      { n: 5, day: 2, minutes: 10, items: c2() },
      { n: 6, day: 2, minutes: 10, items: c1().slice(0, 3) },
    ],
  };

  const filler = (n, day, count, caseBased) => ({
    n, day, minutes: 105,
    items: Array.from({ length: count }, (_, i) => {
      const a = (i * 7 + n) % 4;
      return q(`Placeholder item ${i + 1}. Choose option ${'ABCD'[a]}.`,
        ['Option one', 'Option two', 'Option three', 'Option four'], a,
        caseBased ? { caseId: i % 10 < 5 ? 'c1' : 'c2' } : {});
    }),
  });
  const full = {
    id: 'sample-full', exam: 'inbde', kind: 'sample', title: 'Full-length rehearsal',
    note: '500 placeholder items with the real section lengths and breaks.',
    cases,
    sections: [filler(1, 1, 100), filler(2, 1, 100), filler(3, 1, 100), filler(4, 1, 60, true), filler(5, 2, 70, true), filler(6, 2, 70, true)],
  };
  window.SAMPLE_TESTS = [quick, full];
})();
