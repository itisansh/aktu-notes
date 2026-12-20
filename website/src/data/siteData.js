// Official GitHub Release asset URL for AKTU Notes Android APK.
export const APK_URL = 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk';

export const RELEASE_INFO = {
  version: 'v1.0.3',
  versionCode: 4,
  packageName: 'xyz.itsansh.aktunotes',
  size: '24.6 MiB',
  sizeBytes: 25742843,
  minAndroid: 'Android 7.0+',
  targetSdk: 36,
  sha256: '80e80aefe768c180cf34ffb43557a024bc0e9a77ed72552b3d4f59f64d97e8b8',
  releaseUrl: 'https://github.com/itisansh/aktu-notes/releases/tag/v1.0.3',
  virusTotalUrl: 'https://www.virustotal.com/gui/file/80e80aefe768c180cf34ffb43557a024bc0e9a77ed72552b3d4f59f64d97e8b8?nocache=1',
};

export const CREATORS = [
  { name: 'Ansh Kumar Vishwakarma', linkedin: 'https://www.linkedin.com/in/anshkumarvishwakarma' },
  { name: 'Aditya Kumar Chaubey', linkedin: 'https://www.linkedin.com/in/adityakchaubey' },
];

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

export const DEMO_ANNOUNCEMENTS = [
  {
    id: 'prac-2026',
    category: 'Exams',
    publishedAt: '2026-12-11',
    department: 'Controller of Exam',
    title: 'Conduct of Practical / Project Examinations Session 2026-27 & online marks upload schedule.',
  },
  {
    id: 'exam-form-2026',
    category: 'Exams',
    publishedAt: '2026-12-10',
    department: 'Examination',
    title: 'Extension of dates for Odd Semester Examination Forms & Fee Submission (2026-27).',
  },
  {
    id: 'result-update-2026',
    category: 'Results',
    publishedAt: '2026-12-08',
    department: 'Evaluation Cell',
    title: 'Declaration of B.Tech Carry-Over & Scrutiny Result updates on AKTU OneView portal.',
  },
  {
    id: 'kts-quiz-2026',
    category: 'General',
    publishedAt: '2026-12-07',
    department: 'Registrar Office',
    title: 'Participation notice for students in Academic & Cultural Quiz initiatives.',
  },
];

export const DEMO_SGPA_SUBJECTS = [
  { code: 'BCS501', name: 'DBMS', credits: 4, grade: 'A+' },
  { code: 'BCS502', name: 'Web Technology', credits: 4, grade: 'A' },
  { code: 'BCS503', name: 'DAA', credits: 4, grade: 'A+' },
  { code: 'BNC501', name: 'Constitution / Soft Skills', credits: 3, grade: 'O' },
];

export const GRADE_POINTS = {
  O: 10,
  'A+': 9,
  A: 8,
  'B+': 7,
  B: 6,
  C: 5,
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
