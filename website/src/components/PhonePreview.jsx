import { useMemo, useRef, useState } from 'react';
import BrandLogo from './BrandLogo.jsx';
import {
  DEMO_ANNOUNCEMENTS,
  DEMO_PYQS,
  DEMO_SGPA_SUBJECTS,
  DEMO_SOURCES,
  DEMO_SUBJECTS,
  GRADE_POINTS,
  READER_SAMPLE_PAGES,
  YEAR_LABEL,
  YEAR_SEM,
} from '../data/siteData.js';

const UNIT_STEPS = [
  ['U1', 'Foundations', 'Regular'],
  ['U2', 'Core Concepts', 'One Shot'],
  ['U3', 'Problem Solving', 'Handwritten'],
  ['U4', 'Applications', 'One Shot'],
  ['U5', 'Revision', 'Handwritten'],
];

const YEAR_KEYS = ['1', '2', '3', '4'];
const PAPER_YEARS = ['2024–25', '2023–24', '2022–23', '2021–22'];
const GRADE_OPTIONS = Object.keys(GRADE_POINTS);
const SCROLL_WRAP = 'no-scrollbar absolute inset-0 overflow-y-auto px-3.5 pt-2.5 pb-20 sm:px-[18px] sm:pt-3 sm:pb-24';

const yearSems = (year) => {
  const a = (parseInt(year, 10) - 1) * 2 + 1;
  return [a, a + 1];
};

const semText = (sems) => sems.map((s) => `Sem ${s}`).join(' · ');

const formatNoticeDate = (isoDate) => {
  const parts = String(isoDate).split('-');
  return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : isoDate;
};

const getTheme = (dark) => ({
  surface: dark ? 'bg-[#1B1C20] text-[#F4F5F7] border-white/10' : 'bg-white text-[#0F1115] border-black/[0.07]',
  muted: dark ? 'text-[#A1A6B0]' : 'text-[#5B6470]',
  faint: dark ? 'text-[#7E8591]' : 'text-[#8A919E]',
  thumbBg: dark ? 'border-white/10 bg-[#26272C] text-[#A1A6B0]' : 'border-black/10 bg-[#EDEFF1] text-[#5B6470]',
  chipOff: dark ? 'bg-[#1B1C20] border-white/12 text-[#A1A6B0]' : 'bg-white border-black/10 text-[#5B6470]',
  chipOn: dark ? 'bg-[#34363D] border-[#34363D] text-white' : 'bg-[#0F1115] border-[#0F1115] text-white',
  iconBtn: `grid h-[38px] w-[38px] shrink-0 cursor-pointer place-items-center rounded-xl border shadow-sm ${
    dark ? 'bg-[#1B1C20] border-white/12 text-[#F4F5F7]' : 'bg-white border-black/10 text-[#0F1115]'
  }`,
});

const Chevron = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className={className} aria-hidden="true">
    <path d="m9 5 7 7-7 7" />
  </svg>
);

const BackIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="h-[18px] w-[18px]" aria-hidden="true">
    <path d="m15 5-7 7 7 7" />
  </svg>
);

const LockIcon = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="4" y="10" width="16" height="11" rx="2.5" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
);

function ScreenHeader({ title, subtitle, onBack, smallTitle, theme }) {
  return (
    <div className="mt-0.5 mb-3 flex items-center gap-2.5">
      <button type="button" onClick={onBack} className={theme.iconBtn} aria-label="Back">
        <BackIcon />
      </button>
      <div className="min-w-0">
        <h3 className={`m-0 truncate font-extrabold ${smallTitle ? 'text-[17px]' : 'text-lg'}`}>{title}</h3>
        <small className={`block truncate text-[11.5px] font-semibold ${theme.muted}`}>{subtitle}</small>
      </div>
    </div>
  );
}

function Crumb({ parts, theme }) {
  return (
    <div className={`mb-3 flex flex-wrap items-center gap-1.5 rounded-[10px] border px-2.5 py-1.5 text-[11px] font-bold shadow-sm ${theme.surface}`}>
      {parts.map((part, i) => (
        <span key={`${part}-${i}`} className="contents">
          {i > 0 && <span className={theme.faint}>›</span>}
          <span className={i === parts.length - 1 ? 'text-[#B45309]' : ''}>{part}</span>
        </span>
      ))}
    </div>
  );
}

function FilterChips({ label, options, value, onChange, theme }) {
  return (
    <div className="mb-2.5 flex flex-wrap gap-1.5">
      <span className={`w-full text-[10.5px] font-extrabold tracking-wider uppercase ${theme.faint}`}>{label}</span>
      {options.map((opt) => (
        <button
          key={String(opt.value)}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-bold shadow-sm ${
            value === opt.value ? theme.chipOn : theme.chipOff
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function YearSemFilters({ year, sem, onYearChange, onSemChange, theme }) {
  return (
    <>
      <FilterChips
        label="Year"
        value={year}
        onChange={onYearChange}
        options={YEAR_KEYS.map((y) => ({ value: y, label: YEAR_LABEL[y] }))}
        theme={theme}
      />
      <FilterChips
        label={`Semester · ${YEAR_LABEL[year]}`}
        value={sem}
        onChange={onSemChange}
        options={[{ value: 'All', label: 'All' }, ...yearSems(year).map((sm) => ({ value: sm, label: `Sem ${sm}` }))]}
        theme={theme}
      />
    </>
  );
}

function RowCard({ thumb, thumbAmber, title, badge, meta, locked, onClick, theme }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-left shadow-sm transition-transform active:scale-[0.99] sm:gap-3 sm:rounded-2xl sm:p-3 ${theme.surface}`}>
      <div
        className={`grid h-[52px] w-[44px] shrink-0 place-items-center rounded-lg border text-center text-[10.5px] font-bold leading-tight ${
          thumbAmber ? 'border-amber-700/30 bg-amber-400/15 text-[#B45309]' : theme.thumbBg
        }`}
      >
        {thumb}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <h4 className="m-0 text-[14.5px] font-bold leading-snug">{title}</h4>
          {badge && (
            <span className="rounded border border-emerald-600/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-700">
              {badge}
            </span>
          )}
        </div>
        <p className={`m-0 mt-0.5 text-[12.5px] font-semibold ${theme.muted}`}>{meta}</p>
      </div>
      {locked ? (
        <span className="shrink-0 text-[#B45309]">
          <LockIcon />
        </span>
      ) : (
        <Chevron className={`h-4 w-4 shrink-0 ${theme.faint}`} />
      )}
    </button>
  );
}

export default function PhonePreview() {
  const [screen, setScreen] = useState('home');
  const [profileName, setProfileName] = useState('Ansh');
  const [profileYear, setProfileYear] = useState('3');
  const [darkTheme, setDarkTheme] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  const [notifSeen, setNotifSeen] = useState(false);
  const [notifCat, setNotifCat] = useState('All');

  const [searchQuery, setSearchQuery] = useState('');
  const [currentSource, setCurrentSource] = useState('Multi Atmos');
  const [notesYear, setNotesYear] = useState('3');
  const [notesSem, setNotesSem] = useState('All');
  const [noteStyle, setNoteStyle] = useState('All');
  const [currentSubject, setCurrentSubject] = useState({ full: 'Database Management Systems', abbr: 'DBMS', notes: 24 });

  const [pyqYear, setPyqYear] = useState('3');
  const [pyqSem, setPyqSem] = useState('All');
  const [pyqSubject, setPyqSubject] = useState(DEMO_PYQS['3'][0]);
  const [pyqPaperSem, setPyqPaperSem] = useState('All');

  const [sgpaRows, setSgpaRows] = useState(DEMO_SGPA_SUBJECTS);
  const [resultModalOpen, setResultModalOpen] = useState(false);

  const [readerTitle, setReaderTitle] = useState('DBMS — Unit 3: Normalization');
  const [readerSource, setReaderSource] = useState('Multi Atmos');
  const [readerBack, setReaderBack] = useState('notes');
  const [readerDark, setReaderDark] = useState(true);
  const [readerZoom, setReaderZoom] = useState(1);
  const [readerPage, setReaderPage] = useState(1);

  const [savedItems, setSavedItems] = useState([]);
  const [downloadedItems, setDownloadedItems] = useState([]);
  const [libTab, setLibTab] = useState('saved');
  const [lockOpen, setLockOpen] = useState(false);

  const readerScrollRef = useRef(null);
  const tiltRef = useRef(null);
  const firstName = (profileName || 'Student').trim().split(' ')[0] || 'Student';
  const activeSourceObj = DEMO_SOURCES.find((s) => s.name === currentSource) || DEMO_SOURCES[0];
  const theme = useMemo(() => getTheme(darkTheme), [darkTheme]);

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const hits = [];
    YEAR_KEYS.forEach((y) => {
      DEMO_SUBJECTS[y].forEach((s) => s.name.toLowerCase().includes(q) && hits.push({ kind: 'Notes', year: y, item: s }));
      DEMO_PYQS[y].forEach((s) => s.name.toLowerCase().includes(q) && hits.push({ kind: 'PYQ', year: y, item: s }));
    });
    return hits.slice(0, 5);
  }, [searchQuery]);

  const subjectList = useMemo(
    () => (DEMO_SUBJECTS[notesYear] || []).filter((it) => notesSem === 'All' || it.sems.includes(notesSem)),
    [notesYear, notesSem]
  );

  const filteredUnits = useMemo(
    () => UNIT_STEPS.filter(([, , style]) => noteStyle === 'All' || style === noteStyle),
    [noteStyle]
  );

  const filteredNotices = useMemo(
    () => DEMO_ANNOUNCEMENTS.filter((item) => notifCat === 'All' || item.category === notifCat),
    [notifCat]
  );

  const sgpaValue = useMemo(() => {
    const totals = sgpaRows.reduce(
      (acc, row) => {
        const gp = GRADE_POINTS[row.grade] ?? 0;
        return { credits: acc.credits + row.credits, points: acc.points + row.credits * gp };
      },
      { credits: 0, points: 0 }
    );
    return totals.credits ? (totals.points / totals.credits).toFixed(2) : '0.00';
  }, [sgpaRows]);

  const pyqSubjectList = useMemo(
    () => (DEMO_PYQS[pyqYear] || []).filter((it) => pyqSem === 'All' || it.sems.includes(pyqSem)),
    [pyqYear, pyqSem]
  );

  const pyqPaperList = useMemo(
    () =>
      PAPER_YEARS.slice(0, pyqSubject.papers)
        .map((yr, i) => ({ yr, sem: pyqSubject.sems[i % pyqSubject.sems.length] }))
        .filter((p) => pyqPaperSem === 'All' || p.sem === pyqPaperSem),
    [pyqSubject, pyqPaperSem]
  );

  const openReader = (title, source, backTo) => {
    setReaderTitle(title);
    setReaderSource(source);
    setReaderBack(backTo);
    setReaderZoom(1);
    setReaderPage(1);
    setScreen('reader');
    if (readerScrollRef.current) readerScrollRef.current.scrollTop = 0;
  };

  const openNotifications = () => {
    setNotifSeen(true);
    setScreen('notifications');
  };

  const toggleItem = (setter) =>
    setter((prev) => (prev.includes(readerTitle) ? prev.filter((x) => x !== readerTitle) : [...prev, readerTitle]));

  const cycleGrade = (code) => {
    setSgpaRows((prev) =>
      prev.map((row) => {
        if (row.code !== code) return row;
        const nextIdx = (GRADE_OPTIONS.indexOf(row.grade) + 1) % GRADE_OPTIONS.length;
        return { ...row, grade: GRADE_OPTIONS[nextIdx] };
      })
    );
  };

  const handleReaderScroll = () => {
    const box = readerScrollRef.current;
    if (!box) return;
    const top = box.getBoundingClientRect().top;
    let cur = 1;
    box.querySelectorAll('[data-page-n]').forEach((pg) => {
      if (pg.getBoundingClientRect().top - top <= 14) cur = parseInt(pg.getAttribute('data-page-n'), 10);
    });
    setReaderPage(cur);
  };

  const activeTabIndex =
    screen === 'home' || screen === 'pyqsubjects' || screen === 'pyqpapers' || screen === 'notifications' || screen === 'calculator'
      ? 0
      : screen === 'library'
      ? 2
      : screen === 'profile'
      ? 3
      : 1;

  const isSaved = savedItems.includes(readerTitle);
  const isDownloaded = downloadedItems.includes(readerTitle);
  const libItems = libTab === 'saved' ? savedItems : downloadedItems;

  const quickJumps = [
    { key: 'home', label: 'Home' },
    { key: 'notifications', label: 'Circulars' },
    { key: 'sources', label: 'Notes' },
    { key: 'reader', label: 'Reader' },
    { key: 'calculator', label: 'SGPA' },
    { key: 'profile', label: 'Profile' },
  ];

  const handleStagePointerMove = (e) => {
    const el = tiltRef.current;
    if (!el || e.pointerType !== 'mouse') return;
    if (window.matchMedia?.('(pointer: coarse)').matches) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    const rotateY = (px * 7).toFixed(2);
    const rotateX = (-py * 7).toFixed(2);
    el.style.transform = `perspective(1200px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
  };

  const handleStagePointerLeave = () => {
    const el = tiltRef.current;
    if (el) el.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)';
  };

  return (
    <div className="mx-auto w-full max-w-[392px] font-sans select-none">
      <div
        ref={tiltRef}
        onPointerMove={handleStagePointerMove}
        onPointerLeave={handleStagePointerLeave}
        className={`phone-stage-3d rounded-[44px] border p-2.5 transition-colors ${
          darkTheme
            ? 'border-[#26272C] bg-[#121316] shadow-[0_18px_42px_rgba(0,0,0,0.5),0_0_0_5px_#1A1B1F]'
            : 'border-[#D6DAE1] bg-white shadow-[0_14px_30px_rgba(15,17,21,0.10),0_0_0_5px_#eaecf0]'
        }`}
      >
        <div
          className={`relative isolate flex h-[590px] flex-col overflow-hidden rounded-[34px] sm:h-[650px] ${
            darkTheme ? 'bg-[#0B0B0D] text-[#F4F5F7]' : 'bg-[#F4F5F7] text-[#0F1115]'
          }`}
        >
          <div aria-hidden="true" className="absolute top-2.5 left-1/2 z-40 h-[22px] w-[100px] -translate-x-1/2 rounded-full bg-[#0F1115]" />

          <div className="relative z-10 flex flex-none items-center justify-between px-5 pt-3 pb-1 text-xs font-bold">
            <span className="tabular-nums">9:41</span>
            <span className={`flex items-center gap-1.5 ${theme.muted}`}>
              <svg width="15" height="11" viewBox="0 0 16 12" fill="currentColor" aria-hidden="true">
                <rect x="0" y="7" width="3" height="5" rx="1" />
                <rect x="4.5" y="5" width="3" height="7" rx="1" />
                <rect x="9" y="2.5" width="3" height="9.5" rx="1" />
                <rect x="13" y="0" width="3" height="12" rx="1" opacity=".35" />
              </svg>
              <svg width="22" height="11" viewBox="0 0 25 12" fill="none" aria-hidden="true">
                <rect x=".5" y=".5" width="20" height="11" rx="3" stroke="currentColor" opacity=".5" />
                <rect x="2.5" y="2.5" width="13" height="7" rx="1.5" fill="currentColor" />
                <path d="M23 4v4a2.2 2.2 0 0 0 0-4Z" fill="currentColor" opacity=".5" />
              </svg>
            </span>
          </div>

          <div className="relative isolate flex-1 overflow-hidden">
            {screen === 'home' && (
              <div className={SCROLL_WRAP}>
                <div className="mb-3 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <BrandLogo className="h-[34px] w-[34px] shrink-0" />
                    <p className={`m-0 text-[11px] leading-[1.45] ${theme.muted}`}>
                      Education should be free.
                      <br />
                      Interactive sample preview.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openNotifications}
                    aria-label={notifSeen ? 'Notifications' : 'Notifications, unread circulars'}
                    className={`relative grid h-[38px] w-[38px] shrink-0 cursor-pointer place-items-center rounded-[13px] border shadow-sm transition-transform active:scale-95 ${theme.surface}`}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-[19px] w-[19px]">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
                    </svg>
                    {!notifSeen && (
                      <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#D97706] ring-2 ring-white" />
                    )}
                  </button>
                </div>

                <div className="my-1.5">
                  <h3 className="m-0 mb-1 text-2xl font-extrabold leading-tight tracking-[-0.02em]">
                    Namaste, {firstName}
                  </h3>
                  <p className={`m-0 text-[13.5px] font-semibold leading-[1.45] ${theme.muted}`}>
                    Notes, one-shots, PYQs &amp; AKTU circulars in one place.
                  </p>
                </div>

                <div className="mb-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = String((Number(profileYear) % 4) + 1);
                      setProfileYear(next);
                      setNotesYear(next);
                      setPyqYear(next);
                    }}
                    className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold ${darkTheme ? 'bg-[#34363D]' : 'bg-[#0F1115]'} text-white`}
                  >
                    {YEAR_LABEL[profileYear]} ↻
                  </button>
                  <span className={`rounded-full border px-3 py-1.5 text-xs font-bold shadow-sm ${theme.surface}`}>
                    {YEAR_SEM[profileYear]}
                  </span>
                </div>

                <div className={`mb-2 flex h-[44px] w-full items-center gap-2.5 rounded-[14px] border px-3.5 shadow-sm ${theme.surface}`}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={`h-[17px] w-[17px] shrink-0 ${theme.faint}`}>
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search subjects, notes, one-shot, PYQs…"
                    aria-label="Search subjects, notes and PYQs"
                    className="min-w-0 flex-1 border-0 bg-transparent text-[13px] font-semibold outline-none placeholder:text-[#8A919E]"
                  />
                </div>

                {searchQuery.trim() !== '' && (
                  <div className="mb-3 space-y-2">
                    {searchHits.length === 0 ? (
                      <div className={`rounded-[14px] border border-dashed p-3.5 text-center text-xs ${theme.surface}`}>
                        <b>No matches</b> — try “DBMS”, “Web”, or “Data”.
                      </div>
                    ) : (
                      searchHits.map((m, idx) => (
                        <RowCard
                          key={`${m.kind}-${m.item.name}-${idx}`}
                          thumb={m.kind === 'Notes' ? 'NOTE' : 'PYQ'}
                          title={m.item.name}
                          badge={m.kind}
                          meta={`${YEAR_LABEL[m.year]} · ${semText(m.item.sems)}`}
                          theme={theme}
                          onClick={() => {
                            if (m.kind === 'Notes') {
                              setNotesYear(m.year);
                              setNotesSem('All');
                              setNoteStyle('All');
                              setCurrentSubject({ full: m.item.name, abbr: m.item.abbr || 'UNIT', notes: m.item.notes });
                              setScreen('notes');
                            } else {
                              setPyqYear(m.year);
                              setPyqSubject(m.item);
                              setPyqPaperSem('All');
                              setScreen('pyqpapers');
                            }
                          }}
                        />
                      ))
                    )}
                  </div>
                )}

                <div className="mt-4 mb-2.5 flex items-center justify-between">
                  <h4 className="m-0 text-[15px] font-extrabold">Browse Library</h4>
                  <span className={`text-xs font-bold ${theme.muted}`}>{YEAR_LABEL[profileYear]}</span>
                </div>
                <div className="grid auto-rows-fr grid-cols-2 gap-2.5">
                  {[
                    {
                      title: 'Notes',
                      desc: 'Unit & one-shot notes.',
                      iconBg: 'bg-[#D97706]',
                      tagColor: 'text-[#B45309]',
                      icon: (
                        <>
                          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z" />
                          <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
                        </>
                      ),
                      onClick: () => {
                        setNoteStyle('All');
                        setScreen('sources');
                      },
                    },
                    {
                      title: 'AKTU PYQs',
                      desc: 'Previous year papers.',
                      iconBg: 'bg-[#16A34A]',
                      tagColor: 'text-[#15803D]',
                      icon: (
                        <>
                          <circle cx="12" cy="12" r="9" />
                          <path d="M9.5 9.3A2.6 2.6 0 1 1 12 12.4V14" />
                          <path d="M12 17.2h.01" />
                        </>
                      ),
                      onClick: () => {
                        setPyqYear(profileYear);
                        setPyqSem('All');
                        setScreen('pyqsubjects');
                      },
                    },
                    {
                      title: 'Handwritten',
                      desc: 'Student revision sets.',
                      iconBg: 'bg-[#0284C7]',
                      tagColor: 'text-[#0369A1]',
                      icon: (
                        <>
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </>
                      ),
                      onClick: () => {
                        setNotesYear(profileYear);
                        setNoteStyle('Handwritten');
                        setScreen('notes');
                      },
                    },
                    {
                      title: 'Syllabus',
                      desc: 'Subject-wise PDFs.',
                      iconBg: 'bg-[#7C3AED]',
                      tagColor: 'text-[#6D28D9]',
                      icon: (
                        <>
                          <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                        </>
                      ),
                      onClick: () => {
                        setNotesYear(profileYear);
                        setNotesSem('All');
                        setScreen('subjects');
                      },
                    },
                  ].map((card) => (
                    <button
                      key={card.title}
                      type="button"
                      onClick={card.onClick}
                      className={`flex h-full cursor-pointer flex-col rounded-2xl border p-3 text-left shadow-sm transition-transform active:scale-[0.98] ${theme.surface}`}
                    >
                      <span className={`mb-1.5 grid h-8 w-8 place-items-center rounded-xl text-white ${card.iconBg}`}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">
                          {card.icon}
                        </svg>
                      </span>
                      <h4 className="m-0 mb-0.5 text-[15px] font-extrabold">{card.title}</h4>
                      <p className={`m-0 text-[12px] font-semibold leading-[1.35] ${theme.muted}`}>{card.desc}</p>
                    </button>
                  ))}
                </div>

                <h4 className="mt-4.5 mb-2.5 text-[15px] font-extrabold">AKTU Tools</h4>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setResultModalOpen(true)}
                    className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left shadow-sm transition-transform active:scale-[0.99] ${theme.surface}`}
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-sm font-extrabold text-[#B45309]">
                      R
                    </span>
                    <div className="min-w-0 flex-1">
                      <h4 className="m-0 text-[13.5px] font-extrabold">Check AKTU Result</h4>
                      <p className={`m-0 text-[11.5px] font-semibold ${theme.muted}`}>Official OneView portal inside app</p>
                    </div>
                    <Chevron className={`h-4 w-4 shrink-0 ${theme.faint}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen('calculator')}
                    className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left shadow-sm transition-transform active:scale-[0.99] ${theme.surface}`}
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-xs font-extrabold text-emerald-700">
                      SGPA
                    </span>
                    <div className="min-w-0 flex-1">
                      <h4 className="m-0 text-[13.5px] font-extrabold">SGPA &amp; CGPA Calculator</h4>
                      <p className={`m-0 text-[11.5px] font-semibold ${theme.muted}`}>Try live grade calculation ({sgpaValue})</p>
                    </div>
                    <Chevron className={`h-4 w-4 shrink-0 ${theme.faint}`} />
                  </button>
                </div>

                <h4 className="mt-4.5 mb-2.5 text-[15px] font-extrabold">Continue Reading</h4>
                <div className="no-scrollbar -mx-[18px] flex gap-3 overflow-x-auto px-[18px] pb-2">
                  {[
                    {
                      title: 'DBMS',
                      sub: 'Normalization — 1NF to BCNF',
                      unit: 'UNIT 3',
                      badge: '24 pages left',
                      pct: '43%',
                      bg: 'from-[#3B2F14] to-[#171204]',
                      onClick: () => (!signedIn ? setLockOpen(true) : openReader('DBMS — Unit 3: Normalization', 'Multi Atmos', 'home')),
                    },
                    {
                      title: 'Web Technology',
                      sub: 'HTML, CSS & the DOM',
                      unit: 'UNIT 1',
                      badge: '36 pages left',
                      pct: '18%',
                      bg: 'from-[#123B2A] to-[#06170F]',
                      onClick: () => openReader('Web Technology — Unit 1: HTML & DOM', 'Multi Atmos', 'home'),
                    },
                  ].map((c) => (
                    <button
                      key={c.title}
                      type="button"
                      onClick={c.onClick}
                      className={`relative h-[142px] w-[228px] shrink-0 cursor-pointer overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br ${c.bg} p-0 text-left text-white`}
                    >
                      <span className="absolute top-2.5 right-2.5 z-10 rounded-md border border-white/15 bg-black/70 px-2 py-0.5 text-[11px] font-bold">
                        {c.badge}
                      </span>
                      <span className="absolute inset-0 bg-gradient-to-b from-black/5 via-black/40 to-black/85" />
                      <span className="absolute inset-x-3.5 bottom-3 z-10">
                        <small className="mb-0.5 block text-[11px] font-bold tracking-wider text-white/80">{c.unit}</small>
                        <h4 className="m-0 text-[16.5px] font-extrabold leading-tight">{c.title}</h4>
                        <p className="m-0 mt-0.5 text-[12.5px] font-semibold text-white/85">{c.sub}</p>
                      </span>
                      <span className="absolute inset-x-3.5 bottom-0 z-10 h-1 overflow-hidden rounded-full bg-white/20">
                        <i className="block h-full rounded-full bg-white" style={{ width: c.pct }} />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {screen === 'notifications' && (
              <div className={SCROLL_WRAP}>
                <ScreenHeader title="Notifications" subtitle="AKTU official circulars feed" onBack={() => setScreen('home')} theme={theme} />
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {['All', 'Exams', 'Results', 'General'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setNotifCat(cat)}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-bold ${
                        notifCat === cat ? theme.chipOn : theme.chipOff
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="space-y-2.5">
                  {filteredNotices.map((notice) => (
                    <div key={notice.id} className={`rounded-2xl border p-3.5 shadow-sm ${theme.surface}`}>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#B45309]">
                          {formatNoticeDate(notice.publishedAt)} · {notice.department}
                        </span>
                        <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-bold text-[#B45309]">
                          {notice.category}
                        </span>
                      </div>
                      <p className="m-0 text-[13px] font-bold leading-snug">{notice.title}</p>
                      <span className={`mt-1.5 block text-[11px] font-semibold ${theme.muted}`}>Official AKTU PDF ↗</span>
                    </div>
                  ))}
                </div>
                <p className={`mt-3 text-[11px] leading-relaxed ${theme.muted}`}>
                  Sample preview · In the Android app, notices sync automatically from aktu.ac.in every 30 minutes and cache offline.
                </p>
              </div>
            )}

            {screen === 'calculator' && (
              <div className={SCROLL_WRAP}>
                <ScreenHeader title="SGPA Calculator" subtitle="Tap any grade to recalculate" onBack={() => setScreen('home')} theme={theme} />
                <div className={`mb-3 flex items-center justify-between rounded-xl border p-3 shadow-sm sm:rounded-2xl sm:p-3.5 ${theme.surface}`}>
                  <div>
                    <span className={`block text-[10.5px] font-extrabold tracking-wider uppercase ${theme.faint}`}>Estimated SGPA</span>
                    <strong className="text-[28px] font-extrabold tracking-tight text-[#B45309] tabular-nums">{sgpaValue}</strong>
                  </div>
                  <span className="rounded-xl bg-emerald-500/12 px-3 py-1.5 text-xs font-extrabold text-emerald-700">
                    {sgpaRows.reduce((a, b) => a + b.credits, 0)} Credits
                  </span>
                </div>
                <div className="space-y-2">
                  {sgpaRows.map((row) => (
                    <div key={row.code} className={`flex items-center justify-between gap-2 rounded-2xl border p-3 shadow-sm ${theme.surface}`}>
                      <div className="min-w-0">
                        <h4 className="m-0 truncate text-[13.5px] font-bold">{row.name}</h4>
                        <small className={`text-[11px] font-semibold ${theme.muted}`}>{row.code} · {row.credits} credits</small>
                      </div>
                      <button
                        type="button"
                        onClick={() => cycleGrade(row.code)}
                        className={`min-w-[54px] cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold ${theme.chipOn}`}
                      >
                        {row.grade}
                      </button>
                    </div>
                  ))}
                </div>
                <p className={`mt-3 text-[11px] leading-relaxed ${theme.muted}`}>
                  Uses AKTU 10-point grading scale (O=10, A+=9, A=8, B+=7, B=6, C=5).
                </p>
              </div>
            )}

            {screen === 'sources' && (
              <div className={SCROLL_WRAP}>
                <p className={`m-0 mb-3 text-[11px] leading-[1.45] ${theme.muted}`}>
                  Placeholder demo names only — not affiliated with any similarly named educators or channels.
                </p>
                <ScreenHeader title="Browse Library" subtitle="3 placeholder sample collections" onBack={() => setScreen('home')} theme={theme} />
                <Crumb parts={['Choose a source']} theme={theme} />
                <div className="space-y-2.5">
                  {DEMO_SOURCES.map((src) => (
                    <button
                      key={src.name}
                      type="button"
                      onClick={() => {
                        setCurrentSource(src.name);
                        setNotesYear(profileYear);
                        setNotesSem('All');
                        setScreen('subjects');
                      }}
                      className={`flex w-full cursor-pointer items-center gap-2.5 rounded-2xl border p-3 text-left shadow-sm sm:gap-3 sm:p-3.5 ${theme.surface}`}
                    >
                      <span
                        className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-xl text-[15px] font-extrabold text-white"
                        style={{ backgroundColor: src.color }}
                      >
                        {src.badge}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h4 className="m-0 mb-0.5 text-[15.5px] font-extrabold">{src.name}</h4>
                        <p className={`m-0 text-[12.5px] font-semibold leading-snug ${theme.muted}`}>{src.note}</p>
                      </div>
                      <span className="shrink-0 text-right">
                        <b className="block text-lg leading-none">{src.count}</b>
                        <small className={`text-[10.5px] font-extrabold tracking-wider ${theme.faint}`}>NOTES</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {screen === 'subjects' && (
              <div className={SCROLL_WRAP}>
                <ScreenHeader title="Browse" subtitle={`${currentSource} · ${YEAR_LABEL[notesYear]}`} onBack={() => setScreen('sources')} theme={theme} />
                <Crumb
                  parts={[
                    currentSource,
                    YEAR_LABEL[notesYear],
                    activeSourceObj.years[notesYear] != null ? `${activeSourceObj.years[notesYear]} subjects` : 'sample subjects',
                  ]}
                  theme={theme}
                />
                <YearSemFilters
                  year={notesYear}
                  sem={notesSem}
                  onYearChange={(y) => {
                    setNotesYear(y);
                    setNotesSem('All');
                  }}
                  onSemChange={setNotesSem}
                  theme={theme}
                />
                <div className="space-y-2.5">
                  {subjectList.map((it) => {
                    const abbr =
                      it.abbr ||
                      it.name
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 4)
                        .toUpperCase();
                    return (
                      <RowCard
                        key={it.name}
                        thumb={
                          <span>
                            {it.notes}
                            <br />
                            NOTES
                          </span>
                        }
                        thumbAmber={it.verified}
                        title={it.name}
                        badge={it.verified ? `AKTU · ${it.code}` : null}
                        meta={`${it.notes} notes · ${semText(it.sems)}`}
                        theme={theme}
                        onClick={() => {
                          setCurrentSubject({ full: it.name, abbr, notes: it.notes });
                          setNoteStyle('All');
                          setScreen('notes');
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {screen === 'notes' && (
              <div className={SCROLL_WRAP}>
                <ScreenHeader title="Notes" subtitle={`${filteredUnits.length} unit files · ${currentSource}`} onBack={() => setScreen('subjects')} smallTitle theme={theme} />
                <Crumb parts={[currentSource, YEAR_LABEL[notesYear], currentSubject.full]} theme={theme} />
                <FilterChips
                  label="Note style"
                  value={noteStyle}
                  onChange={setNoteStyle}
                  options={[
                    { value: 'All', label: 'All' },
                    { value: 'One Shot', label: 'One Shot' },
                    { value: 'Handwritten', label: 'Handwritten' },
                  ]}
                  theme={theme}
                />
                <div className="space-y-2.5">
                  {filteredUnits.map(([unit, topic, style]) => {
                    const title = `${currentSubject.abbr} ${unit} — ${topic}`;
                    const locked = !signedIn && unit !== 'U1' && unit !== 'U2';
                    return (
                      <RowCard
                        key={unit}
                        thumb={unit}
                        title={title}
                        badge={style !== 'Regular' ? style : null}
                        meta={locked ? 'Locked · tap to preview sign-in' : 'Free unit · tap to read'}
                        locked={locked}
                        theme={theme}
                        onClick={() => (locked ? setLockOpen(true) : openReader(title, currentSource, 'notes'))}
                      />
                    );
                  })}
                </div>
                <p className={`mt-2.5 text-[11px] leading-[1.45] ${theme.muted}`}>
                  All notes &amp; PYQs are free · Guests can read Units 1 and 2. Sign in for all units.
                </p>
              </div>
            )}

            {screen === 'pyqsubjects' && (
              <div className={SCROLL_WRAP}>
                <ScreenHeader title="AKTU PYQs" subtitle={`${YEAR_LABEL[pyqYear]} · AKTU papers`} onBack={() => setScreen('home')} theme={theme} />
                <Crumb parts={['AKTU PYQs', YEAR_LABEL[pyqYear]]} theme={theme} />
                <YearSemFilters
                  year={pyqYear}
                  sem={pyqSem}
                  onYearChange={(y) => {
                    setPyqYear(y);
                    setPyqSem('All');
                  }}
                  onSemChange={setPyqSem}
                  theme={theme}
                />
                <div className="space-y-2.5">
                  {pyqSubjectList.map((x) => (
                    <RowCard
                      key={x.code}
                      thumb={
                        <span>
                          {x.papers}
                          <br />
                          PAPERS
                        </span>
                      }
                      title={x.name}
                      badge={x.code}
                      meta={`${x.papers} papers · ${semText(x.sems)}`}
                      theme={theme}
                      onClick={() => {
                        setPyqSubject(x);
                        setPyqPaperSem('All');
                        setScreen('pyqpapers');
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {screen === 'pyqpapers' && (
              <div className={SCROLL_WRAP}>
                <ScreenHeader title={pyqSubject.name} subtitle={`${pyqSubject.code} · ${semText(pyqSubject.sems)}`} onBack={() => setScreen('pyqsubjects')} smallTitle theme={theme} />
                <Crumb parts={['AKTU PYQs', YEAR_LABEL[pyqYear], pyqSubject.name]} theme={theme} />
                <FilterChips
                  label="Filter by semester"
                  value={pyqPaperSem}
                  onChange={setPyqPaperSem}
                  options={[{ value: 'All', label: 'All' }, ...yearSems(pyqYear).map((sm) => ({ value: sm, label: `Sem ${sm}` }))]}
                  theme={theme}
                />
                {pyqPaperList.length === 0 ? (
                  <div className={`rounded-[14px] border border-dashed p-4 text-center text-xs ${theme.surface}`}>
                    <b>No papers in Sem {pyqPaperSem}</b>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {pyqPaperList.map((p) => {
                      const title = `${p.yr} Paper — ${pyqSubject.name}`;
                      return (
                        <RowCard
                          key={title}
                          thumb={
                            <span>
                              SEM
                              <br />
                              {p.sem}
                            </span>
                          }
                          title={title}
                          meta={`Sem ${p.sem} · ${pyqSubject.code} · Tap to read`}
                          theme={theme}
                          onClick={() => openReader(title, 'AKTU PYQ', 'pyqpapers')}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {screen === 'library' && (
              <div className={SCROLL_WRAP}>
                <h3 className="mt-2 mb-3.5 text-[30px] font-extrabold tracking-[-0.02em]">Library</h3>
                <div className="mb-3.5 flex gap-2">
                  {['saved', 'downloaded'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setLibTab(t)}
                      className={`cursor-pointer rounded-full border px-4 py-1.5 text-[13px] font-bold capitalize ${libTab === t ? theme.chipOn : theme.chipOff}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {libItems.length === 0 ? (
                  <div className={`rounded-[14px] border border-dashed p-4 text-center text-[13px] leading-relaxed ${theme.surface}`}>
                    <b className="mb-1 block">{libTab === 'saved' ? 'No bookmarks yet' : 'No offline downloads yet'}</b>
                    <span className={theme.muted}>Tap Save or Bookmark inside the reader to see items here.</span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {libItems.map((title) => (
                      <RowCard
                        key={title}
                        thumb={libTab === 'saved' ? 'SAVED' : 'DL'}
                        title={title}
                        meta="Tap to open in reader"
                        theme={theme}
                        onClick={() => openReader(title, 'Library', 'library')}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {screen === 'reader' && (
              <div className="absolute inset-0 flex flex-col px-[18px] pt-3 pb-[84px]">
                <div className="mt-1 mb-3 flex flex-none items-center gap-2.5">
                  <button type="button" onClick={() => setScreen(readerBack)} className={theme.iconBtn} aria-label="Back">
                    <BackIcon />
                  </button>
                  <div className="min-w-0 flex-1">
                    <h3 className="m-0 truncate text-[14.5px] font-extrabold leading-snug">{readerTitle}</h3>
                    <small className={`block text-[11px] font-semibold ${theme.muted}`}>{readerSource} · in-app reader</small>
                  </div>
                  <button type="button" onClick={() => setReaderDark((v) => !v)} className={theme.iconBtn} aria-label="Toggle reader page theme">
                    {readerDark ? (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-[18px] w-[18px]">
                        <circle cx="12" cy="12" r="4" />
                        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-[18px] w-[18px]">
                        <path d="M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5Z" />
                      </svg>
                    )}
                  </button>
                </div>

                <div ref={readerScrollRef} onScroll={handleReaderScroll} className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto">
                  {READER_SAMPLE_PAGES.map((p) => (
                    <div
                      key={p.n}
                      data-page-n={p.n}
                      style={{ fontSize: `${(13.5 * readerZoom).toFixed(1)}px` }}
                      className={`min-h-[300px] rounded-[14px] border p-4 leading-[1.65] shadow-sm ${
                        readerDark ? 'border-[#26272e] bg-[#17181d] text-[#e8e6df]' : 'border-[#E7E2D2] bg-[#FFFEF9] text-[#23211b]'
                      }`}
                    >
                      <span className="text-[10.5px] font-bold tracking-wider uppercase opacity-65">{p.tag}</span>
                      <h5 className="mt-1 mb-2 text-base font-extrabold">{p.title}</h5>
                      <p className="my-2">{p.body}</p>
                      {p.extra && (
                        <>
                          <div className="my-3 h-px bg-current opacity-15" />
                          <p className="my-2">{p.extra}</p>
                        </>
                      )}
                      {p.tip && <div className={`mt-3 rounded-[10px] p-2.5 text-xs ${readerDark ? 'bg-amber-400/12' : 'bg-amber-700/10'}`}>{p.tip}</div>}
                    </div>
                  ))}
                </div>

                <div className="mt-2.5 h-[5px] flex-none overflow-hidden rounded-full bg-black/10">
                  <div className="h-full rounded-full bg-[#D97706] transition-all duration-200" style={{ width: `${Math.round((readerPage / READER_SAMPLE_PAGES.length) * 100)}%` }} />
                </div>

                <div className={`mt-2.5 flex flex-none items-center gap-1.5 rounded-[15px] border p-1.5 shadow-sm ${theme.surface}`}>
                  <button type="button" onClick={() => setReaderZoom((z) => Math.max(0.8, +(z - 0.1).toFixed(2)))} aria-label="Zoom out" className={`cursor-pointer rounded-[10px] border px-2.5 py-1.5 text-xs font-bold ${theme.thumbBg}`}>
                    −
                  </button>
                  <span className="min-w-[34px] text-center text-[11.5px] font-bold tabular-nums">{Math.round(readerZoom * 100)}%</span>
                  <button type="button" onClick={() => setReaderZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))} aria-label="Zoom in" className={`cursor-pointer rounded-[10px] border px-2.5 py-1.5 text-xs font-bold ${theme.thumbBg}`}>
                    +
                  </button>
                  <div className="flex-1 text-center text-xs font-bold">
                    <span>Page {readerPage} / {READER_SAMPLE_PAGES.length}</span>
                    <small className={`block text-[9.5px] font-bold tracking-wider uppercase ${theme.faint}`}>{readerDark ? 'Dark page' : 'Light page'}</small>
                  </div>
                  <button type="button" onClick={() => toggleItem(setDownloadedItems)} aria-label="Save offline" className={`cursor-pointer rounded-[10px] border p-2 ${isDownloaded ? 'border-[#0F1115] bg-[#0F1115] text-white' : theme.thumbBg}`}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                      <path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5" />
                      <path d="M4 19h16" />
                    </svg>
                  </button>
                  <button type="button" onClick={() => toggleItem(setSavedItems)} aria-label="Bookmark" className={`cursor-pointer rounded-[10px] border p-2 ${isSaved ? 'border-[#0F1115] bg-[#0F1115] text-white' : theme.thumbBg}`}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                      <path d="M6 3h12v18l-6-4.5L6 21V3Z" />
                    </svg>
                  </button>
                </div>
              </div>
            )}

            {screen === 'profile' && (
              <div className={SCROLL_WRAP}>
                <h3 className="mt-1.5 mb-3 text-[26px] font-extrabold tracking-[-0.02em] sm:text-[28px]">Profile</h3>
                <div className={`mb-3 rounded-[18px] border p-3.5 shadow-sm sm:rounded-[20px] sm:p-4 ${theme.surface}`}>
                  <div className="mb-3.5">
                    <label htmlFor="demo-pf-name" className={`mb-1.5 block text-[11px] font-extrabold tracking-wider uppercase ${theme.faint}`}>
                      Your name
                    </label>
                    <input
                      id="demo-pf-name"
                      type="text"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className={`min-h-[44px] w-full rounded-[13px] border px-3 py-2.5 text-sm font-semibold outline-none ${
                        darkTheme ? 'border-white/12 bg-[#26272C] text-white' : 'border-black/12 bg-white text-[#0F1115]'
                      }`}
                    />
                  </div>
                  <div className="mb-3.5">
                    <span className={`mb-1.5 block text-[11px] font-extrabold tracking-wider uppercase ${theme.faint}`}>Academic year — updates Home</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[['1', '1st'], ['2', '2nd'], ['3', '3rd'], ['4', '4th']].map(([y, lbl]) => (
                        <button
                          key={y}
                          type="button"
                          onClick={() => {
                            setProfileYear(y);
                            setNotesYear(y);
                            setPyqYear(y);
                          }}
                          className={`cursor-pointer rounded-[11px] border py-2 text-[12.5px] font-bold ${profileYear === y ? theme.chipOn : theme.chipOff}`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className={`mb-1.5 block text-[11px] font-extrabold tracking-wider uppercase ${theme.faint}`}>Appearance</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        [false, 'Light'],
                        [true, 'Dark'],
                      ].map(([isDark, lbl]) => (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() => {
                            setDarkTheme(isDark);
                            setReaderDark(isDark);
                          }}
                          className={`cursor-pointer rounded-[11px] border py-2 text-[12.5px] font-bold ${darkTheme === isDark ? theme.chipOn : theme.chipOff}`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className={`overflow-hidden rounded-[18px] border shadow-sm sm:rounded-[20px] ${theme.surface}`}>
                  <div className="flex items-center gap-3 p-3.5">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${darkTheme ? 'bg-[#26272C] text-[#F4F5F7]' : 'bg-[#EDEFF1] text-[#1F2937]'}`}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-[19px] w-[19px]">
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
                      </svg>
                    </span>
                    <div className="min-w-0 flex-1">
                      <h4 className="m-0 text-[15px] font-bold">{signedIn ? 'Signed in' : 'Guest mode'}</h4>
                      <p className={`m-0 text-[13px] font-medium ${theme.muted}`}>{signedIn ? 'All units unlocked in preview.' : 'Units 1 and 2 are free to read as a guest.'}</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => setSignedIn((s) => !s)} className={`flex w-full cursor-pointer items-center gap-3 border-t p-3.5 text-left ${darkTheme ? 'border-white/10' : 'border-black/[0.07]'}`}>
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${darkTheme ? 'bg-[#26272C] text-[#F4F5F7]' : 'bg-[#EDEFF1] text-[#1F2937]'}`}>
                      <LockIcon className="h-[19px] w-[19px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h4 className="m-0 text-[15px] font-bold">{signedIn ? 'Signed in (demo)' : 'Sign in (demo)'}</h4>
                      <p className={`m-0 text-[13px] font-medium ${theme.muted}`}>{signedIn ? 'Units 3–5 unlocked. Tap to sign out.' : 'Tap to unlock Units 3–5 in preview.'}</p>
                    </div>
                    <Chevron className={`h-4 w-4 shrink-0 ${theme.faint}`} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {lockOpen && (
            <>
              <div onClick={() => setLockOpen(false)} className="absolute inset-0 z-40 bg-black/40" />
              <div role="dialog" aria-label="Sign in prompt" className={`absolute inset-x-3 bottom-[84px] z-50 rounded-[22px] border p-4 shadow-2xl ${theme.surface}`}>
                <div className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-black/15" />
                <div className="mb-2 grid place-items-center text-[#B45309]"><LockIcon className="h-6 w-6" /></div>
                <h3 className="m-0 mb-1.5 text-center text-base font-extrabold">Sign in (free) for full access</h3>
                <p className={`m-0 mb-3 text-center text-[13px] leading-snug ${theme.muted}`}>Demo preview: all notes &amp; PYQs are free — tap to simulate signing in for Units 3–5.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSignedIn(true);
                    setLockOpen(false);
                  }}
                  className={`mb-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-extrabold shadow-sm ${theme.surface}`}
                >
                  Continue with Google (Demo)
                </button>
                <button type="button" onClick={() => setLockOpen(false)} className={`block w-full cursor-pointer border-0 bg-transparent py-1.5 text-[13px] font-bold ${theme.muted}`}>
                  Close
                </button>
              </div>
            </>
          )}

          {resultModalOpen && (
            <>
              <div onClick={() => setResultModalOpen(false)} className="absolute inset-0 z-40 bg-black/40" />
              <div role="dialog" aria-label="AKTU Result portal info" className={`absolute inset-x-3 bottom-[84px] z-50 rounded-[22px] border p-4 shadow-2xl ${theme.surface}`}>
                <div className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-black/15" />
                <h3 className="m-0 mb-1.5 text-center text-base font-extrabold">AKTU OneView Result</h3>
                <p className={`m-0 mb-3 text-center text-[12.5px] leading-snug ${theme.muted}`}>
                  In the Android app, Check AKTU Result opens the official AKTU OneView portal directly in an in-app browser so you can enter your Roll No. &amp; CAPTCHA safely.
                </p>
                <button type="button" onClick={() => setResultModalOpen(false)} className={`w-full cursor-pointer rounded-xl border py-2 text-xs font-extrabold ${theme.chipOn}`}>
                  Got it
                </button>
              </div>
            </>
          )}

          <nav
            aria-label="App tabs"
            className={`absolute bottom-2.5 left-1/2 z-30 grid h-[62px] w-[calc(100%-32px)] -translate-x-1/2 transform-gpu grid-cols-4 items-stretch rounded-full border p-1 backdrop-blur-xl transition-colors ${
              darkTheme
                ? 'border-white/15 bg-[#1c1e24]/65 shadow-[0_14px_32px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.14)]'
                : 'border-white/80 bg-white/58 shadow-[0_12px_28px_rgba(15,17,21,0.14),0_2px_6px_rgba(15,17,21,0.06),inset_0_1px_0_rgba(255,255,255,0.85)]'
            }`}
          >
            <div
              aria-hidden="true"
              style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/4)] rounded-full border transition-transform duration-300 ease-out ${
                darkTheme ? 'border-white/20 bg-white/15' : 'border-white/90 bg-black/[0.07]'
              }`}
            />
            {[
              {
                key: 'home',
                label: 'Home',
                icon: (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                    <path d="M12 3.2 2.8 11.4c-.4.4-.1 1 .5 1H5v7.3c0 .6.4 1 1 1h4.2v-6.2h3.6v6.2H18c.6 0 1-.4 1-1v-7.3h1.7c.6 0 .9-.6.5-1L12 3.2Z" />
                  </svg>
                ),
              },
              {
                key: 'sources',
                label: 'Browse',
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20.5 20.5-4.6-4.6" />
                  </svg>
                ),
              },
              {
                key: 'library',
                label: 'Library',
                icon: (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                    <path d="M5.2 8.2A2.8 2.8 0 0 1 8 5.4h8a2.8 2.8 0 0 1 2.8 2.8v.3H5.2v-.3ZM4 10.5h16V18a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-7.5Zm5.5 4.7a1.3 1.3 0 1 0 0 2.6h5a1.3 1.3 0 1 0 0-2.6h-5ZM8.6 3.4A1.6 1.6 0 0 1 10.2 2h3.6a1.6 1.6 0 0 1 1.6 1.4l.1.6H8.5l.1-.6Z" />
                  </svg>
                ),
              },
              {
                key: 'profile',
                label: 'Profile',
                icon: (
                  <span aria-hidden="true" className="grid h-[21px] w-[21px] place-items-center rounded-full bg-gradient-to-br from-[#FDE68A] to-[#D97706] text-[10px] font-extrabold text-[#231303]">
                    {firstName[0]?.toUpperCase() || 'A'}
                  </span>
                ),
              },
            ].map((tab, idx) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setScreen(tab.key)}
                className={`relative z-10 flex cursor-pointer flex-col items-center justify-center gap-[3px] rounded-full border-0 bg-transparent py-0.5 text-[10.5px] transition-colors ${
                  activeTabIndex === idx
                    ? darkTheme ? 'font-extrabold text-white' : 'font-extrabold text-[#0F1115]'
                    : darkTheme ? 'font-semibold text-white/65' : 'font-semibold text-black/60'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Jump to preview screen">
        {quickJumps.map((item) => {
          const active =
            screen === item.key ||
            (item.key === 'sources' && (screen === 'subjects' || screen === 'notes'));
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                if (item.key === 'notifications') setNotifSeen(true);
                setScreen(item.key);
              }}
              className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-bold transition-colors ${
                active
                  ? 'border-[#0f1115] bg-[#0f1115] text-white'
                  : 'border-black/10 bg-white/80 text-[#525965] hover:border-black/25 hover:text-[#0f1115]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            const next = !darkTheme;
            setDarkTheme(next);
            setReaderDark(next);
          }}
          aria-pressed={darkTheme}
          aria-label={darkTheme ? 'Switch preview to light mode' : 'Switch preview to AMOLED dark mode'}
          className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-bold transition-colors ${
            darkTheme
              ? 'border-[#0f1115] bg-[#0f1115] text-amber-300'
              : 'border-amber-600/30 bg-amber-50/90 text-[#92400e] hover:border-amber-600/60 hover:bg-amber-100/80'
          }`}
        >
          {darkTheme ? 'AMOLED Dark' : 'Light'}
        </button>
      </div>
    </div>
  );
}
