// Set this to a published GitHub release APK asset URL when the APK is ready.
// Until then, the page links to Releases with a coming-soon status.
export const APK_URL = 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.0/aktu-notes-v1.0.0.apk';

// Add reviewed contributions only after the contributor agrees to public credit.
// Each entry: { name: 'Public credit name', notes: 2, corrections: 1 }.
// 10 points per accepted original notes set, 5 per accepted correction.
export const CONTRIBUTORS = [];

export const YEAR_LABEL = {
  '1': '1st Year',
  '2': '2nd Year',
  '3': '3rd Year',
  '4': '4th Year',
};

export const YEAR_SEM = {
  '1': 'Sem 1–2',
  '2': 'Sem 3–4',
  '3': 'Sem 5–6',
  '4': 'Sem 7–8',
};

export const DEMO_SOURCES = [
  {
    name: 'Multi Atmos',
    badge: 'M',
    color: '#D97706',
    note: 'Demo placeholder · not affiliated with any educator',
    count: 411,
    years: { '1': 18, '2': 16, '3': 23, '4': 23 },
  },
  {
    name: 'CodeConcept',
    badge: 'C',
    color: '#16A34A',
    note: 'Demo placeholder · not affiliated with any educator',
    count: 80,
    years: { '1': null, '2': null, '3': null, '4': null },
  },
  {
    name: 'Bitvise Learning',
    badge: 'B',
    color: '#0284C7',
    note: 'Demo placeholder · not affiliated with any educator',
    count: 122,
    years: { '1': null, '2': null, '3': null, '4': null },
  },
];

export const DEMO_SUBJECTS = {
  '1': [
    { name: 'Basic Electrical Engineering', notes: 5, abbr: 'BEE', sems: [1, 2] },
    { name: 'Eng. Chemistry', notes: 11, sems: [1, 2] },
    { name: 'Engineering Mathematics-I', notes: 9, sems: [1] },
    { name: 'Programming for Problem Solving', notes: 8, sems: [1, 2] },
  ],
  '2': [
    { name: 'Data Structures', notes: 13, sems: [3] },
    { name: 'Digital Logic Design', notes: 8, sems: [3] },
    { name: 'Discrete Structures', notes: 10, sems: [3, 4] },
    { name: 'Operating Systems', notes: 6, sems: [4] },
  ],
  '3': [
    { name: 'Database Management Systems', notes: 24, code: 'BCS501', verified: true, abbr: 'DBMS', sems: [5] },
    { name: 'Web Technology', notes: 19, code: 'BCS502', verified: true, abbr: 'WT', sems: [5] },
    { name: 'Design & Analysis of Algorithms', notes: 15, sems: [5] },
    { name: 'Computer Networks', notes: 11, sems: [6] },
  ],
  '4': [
    { name: 'Machine Learning', notes: 16, sems: [7] },
    { name: 'Distributed Systems', notes: 10, sems: [7, 8] },
    { name: 'Wireless Communication', notes: 8, sems: [8] },
  ],
};

export const DEMO_PYQS = {
  '1': [
    { name: 'Engineering Mathematics-I', code: 'BAS103', sems: [1], papers: 4 },
    { name: 'Basic Electrical Engineering', code: 'BEE101', sems: [1, 2], papers: 4 },
    { name: 'Programming for Problem Solving', code: 'BCS101', sems: [1, 2], papers: 4 },
  ],
  '2': [
    { name: 'Data Structures', code: 'BCS301', sems: [3], papers: 4 },
    { name: 'Operating Systems', code: 'BCS401', sems: [4], papers: 4 },
    { name: 'Discrete Structures', code: 'BCS402', sems: [3, 4], papers: 4 },
  ],
  '3': [
    { name: 'Database Management Systems', code: 'BCS501', sems: [5], papers: 4 },
    { name: 'Web Technology', code: 'BCS502', sems: [5], papers: 4 },
    { name: 'Computer Networks', code: 'BCS601', sems: [6], papers: 4 },
  ],
  '4': [
    { name: 'Machine Learning', code: 'BCS701', sems: [7], papers: 4 },
    { name: 'Distributed Systems', code: 'BCS702', sems: [7, 8], papers: 4 },
  ],
};

export const READER_SAMPLE_PAGES = [
  {
    n: 1,
    tag: 'Sample page · 01',
    title: 'A small plan for a big syllabus.',
    body: 'Choose one topic, note what you already know, and mark what still feels unclear. A clear starting point beats reading passively.',
    tip: 'Illustrative sample text for this preview.',
  },
  {
    n: 2,
    tag: 'Sample page · 02',
    title: 'Explain it in your own words.',
    body: 'Close the notes and describe the concept simply. When you get stuck, revisit that section and work one short example.',
    extra: 'Short active recall cycles stick much better before exams.',
  },
  {
    n: 3,
    tag: 'Sample page · 03',
    title: 'Bookmark for tomorrow.',
    body: 'Save your spot or download the unit inside the app so you can pick up right here later, even without internet.',
  },
];
