import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import BrandLogo from './components/BrandLogo.jsx';
import Footer from './components/Footer.jsx';
import Header from './components/Header.jsx';
import PhonePreview from './components/PhonePreview.jsx';
import { useMagnetic } from './hooks/useMagnetic.js';
import { APK_URL, CONTRIBUTORS, CREATORS, RELEASE_INFO } from './data/siteData.js';

gsap.registerPlugin(ScrollTrigger);

const PrivacyPage = lazy(() => import('./components/PrivacyPage.jsx'));

const eyebrowClass = 'inline-flex items-center gap-2 text-[12px] sm:text-[13px] font-extrabold tracking-[0.1em] uppercase text-[#b45309]';
const sectionClass = 'mx-auto w-full max-w-[1080px] px-4 pt-10 sm:px-7 md:pt-14';
const sectionTitleClass =
  'mt-2.5 font-serif text-[clamp(1.75rem,6.5vw,2.2rem)] font-bold leading-[1.13] tracking-[-0.02em] sm:text-[clamp(2rem,3.3vw,2.65rem)]';
const featureCardClass =
  'bento-card group flex h-full flex-col rounded-[18px] border border-black/10 bg-white p-4 shadow-[0_1px_2px_rgba(15,17,21,0.04),0_4px_12px_rgba(15,17,21,0.04)] hover:-translate-y-1 hover:border-black/15 hover:shadow-[0_4px_10px_rgba(15,17,21,0.04),0_18px_38px_rgba(15,17,21,0.07)] sm:rounded-[22px] sm:p-6';
const inlineLinkClass =
  'font-semibold text-[#0f1115] underline decoration-black/30 underline-offset-4 transition-colors hover:text-[#b45309] hover:decoration-[#b45309]';
const primaryBtnClass =
  'btn-tactile group inline-flex items-center justify-center gap-2 rounded-[12px] border border-white/10 bg-[#0f1115] px-5 py-2.5 text-[15px] font-bold tracking-[-0.01em] text-white hover:bg-[#1e222b] sm:rounded-[14px] sm:px-6 sm:py-3 sm:text-base';

const FOLDER_ROWS = [
  { label: 'Notes & One-Shot', tag: 'Unit PDFs', offset: '', shift: 'group-hover:translate-x-1' },
  { label: 'Handwritten & PYQs', tag: 'Exams', offset: 'ml-2.5', shift: 'group-hover:translate-x-[7px]' },
  { label: 'Subject Syllabus', tag: 'AKTU', offset: 'ml-5', shift: 'group-hover:translate-x-2.5' },
];

const TRUST_ITEMS = [
  {
    title: 'Zero personal device permissions',
    desc: 'Asks for no permissions to access your files, photos, camera, mic, contacts, or location — external storage and overlay permissions are explicitly blocked.',
    icon: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
  },
  {
    title: 'Free account with Google or email',
    desc: 'All notes, PYQs (including paid ones), and syllabus PDFs are 100% free. Preview Syllabus, notes for Units 1 and 2, and 2 older PYQs as a guest, or sign in at ₹0 for full access.',
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c1.8-3.5 5-5 8-5s6.2 1.5 8 5" />
      </>
    ),
  },
  {
    title: 'Private local downloads',
    desc: 'Offline PDFs stay in app-private storage tied to your session. No personal phone data is collected, and signing out clears local files.',
    icon: (
      <>
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </>
    ),
  },
  {
    title: 'Open to a closer look',
    desc: 'Explore the mobile and server code on GitHub, verify zero trackers or ads, or inspect the manifest permissions yourself.',
    icon: (
      <>
        <path d="m8 17-5-5 5-5" />
        <path d="m16 7 5 5-5 5" />
        <path d="m14 4-4 16" />
      </>
    ),
  },
];

const SECTION_IDS = new Set(['demo', 'features', 'trust', 'contribute', 'download']);

const parseRoute = () => {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (path === '/privacy' || hash === 'privacy') return { page: 'privacy', section: null };
  const seg = path.slice(1);
  if (SECTION_IDS.has(seg)) return { page: 'home', section: seg };
  if (SECTION_IDS.has(hash)) return { page: 'home', section: hash };
  return { page: 'home', section: null };
};

export default function App() {
  const [route, setRoute] = useState(parseRoute);
  const [shaCopied, setShaCopied] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const mainRef = useRef(null);
  const copyTimerRef = useRef(null);
  const heroCtaRef = useMagnetic(0.22, 5);
  const downloadCtaRef = useMagnetic(0.22, 5);
  const shareCtaRef = useMagnetic(0.18, 4);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (route.page !== 'home') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      // 1. Crisp editorial hero entrance
      const heroTl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      heroTl
        .from('[data-hero="stagger"]', {
          y: 22,
          opacity: 0,
          duration: 0.7,
          stagger: 0.075,
          clearProps: 'transform,opacity',
        })
        .from(
          '[data-hero="phone"]',
          {
            y: 28,
            scale: 0.985,
            opacity: 0,
            duration: 0.85,
            clearProps: 'transform,opacity',
          },
          '-=0.52'
        );

      // 2. Metrics strip reveal + 1,269+ count-up
      gsap.from('[data-stat-cell]', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '[data-stats-strip]', start: 'top 88%', once: true },
      });

      const countEl = mainRef.current?.querySelector('[data-count-target]');
      if (countEl) {
        const counter = { val: 0 };
        gsap.to(counter, {
          val: 1269,
          duration: 1.35,
          ease: 'power2.out',
          scrollTrigger: { trigger: '[data-stats-strip]', start: 'top 88%', once: true },
          onUpdate: () => {
            countEl.textContent = `${Math.round(counter.val).toLocaleString('en-US')}+`;
          },
        });
      }

      // 3. Bento cards stagger + reading progress fill
      gsap.from('[data-bento-card]', {
        y: 24,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '[data-bento-grid]', start: 'top 84%', once: true },
      });

      gsap.fromTo(
        '[data-reading-bar]',
        { scaleX: 0.15 },
        {
          scaleX: 1,
          duration: 1.0,
          ease: 'power3.out',
          scrollTrigger: { trigger: '[data-bento-grid]', start: 'top 78%', once: true },
        }
      );

      // 4. Section reveals (Trust, Community, FAQ, Download)
      gsap.utils.toArray('[data-reveal]').forEach((el) => {
        gsap.from(el, {
          y: 22,
          opacity: 0,
          duration: 0.65,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: el, start: 'top 86%', once: true },
        });
      });

      // 5. Subtle scrubbed parallax on Download CTA BrandLogo
      const parallaxLogo = mainRef.current?.querySelector('[data-parallax-logo]');
      if (parallaxLogo) {
        gsap.fromTo(
          parallaxLogo,
          { y: 12, rotation: -12 },
          {
            y: -12,
            rotation: -4,
            ease: 'none',
            scrollTrigger: {
              trigger: '#download',
              start: 'top bottom',
              end: 'bottom top',
              scrub: 1.2,
            },
          }
        );
      }
    }, mainRef);

    return () => ctx.revert();
  }, [route.page]);

  const handleCopySha = () => {
    if (!RELEASE_INFO.sha256 || !navigator.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(RELEASE_INFO.sha256)
      .then(() => {
        setShaCopied(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setShaCopied(false), 2000);
      })
      .catch(() => {});
  };

  const handleBentoPointer = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  useEffect(() => {
    const onPopState = () => setRoute(parseRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (route.page === 'home' && route.section) {
      requestAnimationFrame(() => {
        document.getElementById(route.section)?.scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [route]);

  const navigate = (to, e) => {
    if (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
    }
    if (window.location.pathname !== to || window.location.hash) {
      window.history.pushState({}, '', to);
    }
    setRoute(parseRoute());
  };

  const contributorRows = useMemo(
    () =>
      CONTRIBUTORS.filter(
        (p) =>
          p?.name?.trim() &&
          Number.isInteger(p.notes) &&
          p.notes >= 0 &&
          Number.isInteger(p.corrections) &&
          p.corrections >= 0 &&
          p.notes + p.corrections > 0
      )
        .map((p) => ({ ...p, points: p.notes * 10 + p.corrections * 5 }))
        .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
        .slice(0, 3),
    []
  );

  const features = [
    {
      num: '01 / FIND',
      span: 'md:col-span-7',
      title: 'Find what you need in two taps.',
      desc: 'Filter notes, one-shots, handwritten sets, previous year papers, and syllabuses by year, semester, and educator.',
      icon: (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </>
      ),
      visual: (
        <div aria-hidden="true" className="mt-auto grid gap-2 pt-4">
          {FOLDER_ROWS.map((row) => (
            <div
              key={row.label}
              className={`flex items-center gap-2.5 rounded-xl border border-black/10 bg-[#f5f5f2] px-3 py-2 text-[13.5px] font-bold transition-all duration-200 group-hover:border-amber-600/35 group-hover:bg-[#fffcf7] sm:text-[14.5px] ${row.offset} ${row.shift}`}
            >
              <span className="text-sm text-[#d97706]">▣</span>
              <span>{row.label}</span>
              <span className="ml-auto text-[11.5px] font-extrabold tracking-wide uppercase text-[#6e7582]">{row.tag}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      num: '02 / READ',
      span: 'md:col-span-5',
      title: 'Pick up where you left off.',
      desc: 'AMOLED dark PDF mode, LRU instant reopen, bookmarks, saved positions, and one-tap PYQ sharing directly to ChatGPT.',
      icon: (
        <>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z" />
          <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
        </>
      ),
      visual: (
        <div aria-hidden="true" className="mt-auto pt-4">
          <div className="rounded-xl border border-[#eadbc5] bg-gradient-to-br from-[#fdf6eb] to-[#faf8f4] p-3.5 sm:p-4">
            <span className="block text-[11px] font-extrabold tracking-[0.08em] text-[#b45309]">CONTINUE READING</span>
            <strong className="mt-1 mb-2 block text-[15.5px] font-extrabold tracking-[-0.02em]">DBMS — Unit 3</strong>
            <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-[#e9decd]">
              <div
                data-reading-bar
                style={{ width: '68%', transformOrigin: 'left' }}
                className="h-full rounded-full bg-[#d97706] will-change-transform"
              />
            </div>
            <small className="block text-[12.5px] font-semibold text-[#525965]">Page 18 of 26 · Remembered</small>
          </div>
        </div>
      ),
    },
    {
      num: '03 / KEEP',
      span: 'md:col-span-5',
      title: 'Offline-first Library, always ready.',
      desc: 'Download verified PDFs with live progress inside the app. When offline, the app opens straight to your Library and SGPA Calculator.',
      icon: (
        <>
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M5 21h14" />
        </>
      ),
      visual: (
        <div aria-hidden="true" className="mt-auto pt-4">
          <div className="flex items-center gap-3 rounded-xl border border-[#d4e7d8] bg-[#f3f8f4] p-3.5 sm:p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e7f4eb] text-sm font-extrabold text-[#15803d] transition-transform duration-200 group-hover:scale-105 group-hover:bg-[#d5eedc]">
              ✓
            </span>
            <div>
              <strong className="block text-[15px] font-bold">Saved offline</strong>
              <small className="mt-0.5 block text-[12.5px] text-[#525965]">SHA-256 verified · Ready without Wi-Fi</small>
            </div>
          </div>
        </div>
      ),
    },
    {
      num: '04 / TOOLS & ALERTS',
      span: 'md:col-span-7',
      title: 'Circulars & AKTU tools built in.',
      desc: 'Automatic AKTU circular alerts, an offline SGPA/CGPA calculator, and direct access to official Result, ERP & Admit Card portals.',
      icon: (
        <>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </>
      ),
      visual: (
        <div aria-hidden="true" className="mt-auto grid gap-2 pt-4">
          <div className="flex items-center justify-between gap-2.5 rounded-xl border border-black/10 bg-[#f8f8f6] px-3.5 py-2.5 transition-colors group-hover:border-amber-600/35 group-hover:bg-[#fffcf7]">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#d97706]" />
              <div className="min-w-0">
                <strong className="block truncate text-[13.5px] font-bold">AKTU Circulars</strong>
                <small className="block truncate text-[12px] text-[#525965]">Practical dates, exams &amp; results</small>
              </div>
            </div>
            <span className="shrink-0 rounded-lg bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-extrabold text-[#b45309]">AUTO</span>
          </div>
          <div className="flex items-center justify-between gap-2.5 rounded-xl border border-black/10 bg-[#f8f8f6] px-3.5 py-2.5">
            <div>
              <strong className="block text-[13.5px] font-bold">SGPA Calculator &amp; OneView</strong>
              <small className="block text-[12px] text-[#525965]">Instant grade points · Official portal</small>
            </div>
            <span className="shrink-0 font-mono text-[13.5px] font-extrabold text-[#15803d]">8.73</span>
          </div>
        </div>
      ),
    },
  ];

  const faqs = [
    {
      q: 'Is AKTU Notes really 100% free?',
      a: 'Yes — completely free. Every note (including paid/premium notes), every PYQ, and every syllabus PDF costs ₹0 with zero ads or paywalls. Syllabus, notes for Units 1 and 2, and two older PYQs per subject are open without signing in; creating a free account with Google or email unlocks all files and offline downloads.',
    },
    {
      q: 'Is the APK safe? How can I verify it?',
      a: APK_URL ? (
        <>
          From GitHub Releases,{' '}
          <a className={inlineLinkClass} href={APK_URL}>
            download {RELEASE_INFO.version} ({RELEASE_INFO.size})
          </a>
          {RELEASE_INFO.virusTotalUrl && (
            <>
              , inspect the{' '}
              <a className={inlineLinkClass} href={RELEASE_INFO.virusTotalUrl} target="_blank" rel="noreferrer">
                VirusTotal scan report
              </a>
            </>
          )}
          , and compare its SHA-256 checksum with the one on{' '}
          <a className={inlineLinkClass} href={RELEASE_INFO.releaseUrl} target="_blank" rel="noreferrer">
            GitHub Releases
          </a>
          . The app requests zero storage, camera, mic, location, or contacts permissions.
        </>
      ) : (
        <>
          The Android APK is coming soon via{' '}
          <a className={inlineLinkClass} href="https://github.com/itisansh/aktu-notes/releases">
            GitHub Releases
          </a>
          . The phone above is an interactive sample preview.
        </>
      ),
    },
    {
      q: 'How do AKTU circulars and tools work?',
      a: 'The notification center syncs official notices published on AKTU’s circulars portal and caches them offline on your device. Official Result, Admit Card, ERP, and Fee links open AKTU’s own websites directly inside the app.',
    },
    {
      q: 'What data does the app store?',
      a: (
        <>
          Only account info (name, email, session records) needed for sign-in and PDF access. No ads and no data selling.{' '}
          <a className={inlineLinkClass} href="/privacy" onClick={(e) => navigate('/privacy', e)}>
            Read the privacy policy
          </a>
          .
        </>
      ),
    },
    {
      q: 'Is this an official AKTU app?',
      a: (
        <>
          No — it’s an independent student project. Materials belong to their respective owners. For takedowns or questions, email{' '}
          <a className={inlineLinkClass} href="mailto:hnkhbno@gmail.com">
            hnkhbno@gmail.com
          </a>
          .
        </>
      ),
    },
  ];

  return (
    <div className="min-h-screen text-[#0f1115]">
      <div aria-hidden="true" className="editorial-grain" />
      <a href="#main" className="fixed -top-20 left-5 z-50 rounded-xl bg-[#0f1115] px-4 py-3 text-sm font-bold text-white focus:top-4">
        Skip to content
      </a>

      <Header isPrivacy={route.page === 'privacy'} onNavigate={navigate} />

      {route.page === 'privacy' ? (
        <Suspense fallback={<div className="mx-auto max-w-[780px] px-7 py-20 text-base text-[#525965]">Loading…</div>}>
          <PrivacyPage />
        </Suspense>
      ) : (
        <main id="main" ref={mainRef}>
          {/* Hero */}
          <section
            aria-labelledby="hero-title"
            className="mx-auto grid w-full max-w-[1080px] grid-cols-1 items-start gap-8 px-4 pt-3 pb-8 sm:px-7 lg:grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)] lg:items-center lg:gap-10 lg:pt-5 lg:pb-12"
          >
            <div className="min-w-0 pb-1 lg:pb-4">
              <div
                data-hero="stagger"
                className="inline-flex flex-wrap items-center gap-2 rounded-full border border-black/10 bg-white/85 px-3 py-1 text-[11px] font-extrabold tracking-[0.07em] uppercase text-[#b45309] shadow-xs sm:px-3.5 sm:py-1.5 sm:text-[12px]"
              >
                <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#15803d] shadow-[0_0_0_4px_rgba(21,128,61,0.14)]" />
                {APK_URL ? `${RELEASE_INFO.version} LIVE · ANDROID APK` : 'FREE & OPEN-SOURCE PROJECT'}
              </div>

              <h1
                id="hero-title"
                data-hero="stagger"
                className="mt-3.5 mb-4 font-serif text-[clamp(2.4rem,10.5vw,3.1rem)] font-bold leading-[1.06] tracking-[-0.025em] text-[#0f1115] sm:mt-4.5 sm:mb-5 sm:text-[clamp(2.9rem,4.6vw,4.1rem)]"
              >
                Less searching.
                <br />
                More{' '}
                <span className="relative inline-block pb-1 text-[#b45309]">
                  studying.
                  <svg className="pointer-events-none absolute -bottom-1.5 -left-[2%] h-4 w-[104%] overflow-visible" viewBox="0 0 260 22" preserveAspectRatio="none" aria-hidden="true">
                    <path className="underline-line-main" fill="none" stroke="#d97706" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" d="M4 14 C 68 4, 178 4, 256 13" />
                    <path className="underline-line-echo" fill="none" stroke="rgba(217, 119, 6, 0.45)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" d="M22 19 C 95 12, 182 11, 240 16" />
                  </svg>
                </span>
              </h1>

              <p data-hero="stagger" className="mb-5 max-w-[46ch] text-[15.5px] leading-[1.62] text-[#525965] sm:mb-6 sm:text-[17.5px]">
                Find CSE notes and previous year papers for all four years, calculate your SGPA, and follow official AKTU circulars.
              </p>

              <div data-hero="stagger" className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
                <a
                  ref={heroCtaRef}
                  href={APK_URL || '/download'}
                  download={APK_URL ? `aktu-notes-${RELEASE_INFO.version}.apk` : undefined}
                  onClick={APK_URL ? undefined : (e) => navigate('/download', e)}
                  className={`${primaryBtnClass} min-h-[44px] sm:min-h-[48px]`}
                >
                  {APK_URL ? `Download APK (${RELEASE_INFO.version})` : 'Android APK coming soon'}
                  <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-y-0.5">↓</span>
                </a>
                <a
                  href="/demo"
                  onClick={(e) => navigate('/demo', e)}
                  className="group inline-flex items-center gap-2 border-b-[1.5px] border-black/25 pb-0.5 text-[14.5px] font-bold text-[#0f1115] transition-colors hover:border-[#b45309] hover:text-[#b45309] sm:text-[15.5px]"
                >
                  Try the live preview
                  <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-x-0.5">→</span>
                </a>
              </div>

              {RELEASE_INFO.virusTotalUrl && (
                <a
                  data-hero="stagger"
                  href={RELEASE_INFO.virusTotalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-block text-sm font-semibold text-[#525965] underline decoration-black/25 underline-offset-4 transition-colors hover:text-[#b45309] hover:decoration-[#b45309]"
                >
                  View VirusTotal report for {RELEASE_INFO.version} ↗
                </a>
              )}

              <ul data-hero="stagger" aria-label="Highlights" className="mt-5 mb-1 flex list-none flex-wrap gap-x-3.5 gap-y-2 p-0 sm:gap-x-5">
                {['100% free PDFs', 'Offline library', 'AMOLED dark mode', 'Open source'].map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#525965] sm:text-[14.5px]">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#15803d] sm:h-4 sm:w-4">
                      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>

              <div data-hero="stagger" className="mt-4.5 inline-flex max-w-full items-center gap-2 rounded-xl border border-black/10 bg-white/85 px-3.5 py-2 shadow-sm sm:mt-6 sm:rounded-full sm:px-4">
                <span aria-hidden="true" className="shrink-0 text-[14px] leading-none text-[#d97706]">✦</span>
                <p className="m-0 text-[13px] leading-snug text-[#525965] sm:text-[14.5px]">
                  Made by{' '}
                  <a href={CREATORS[0].linkedin} target="_blank" rel="noreferrer" className={inlineLinkClass}>
                    {CREATORS[0].name}
                  </a>
                  {' and '}
                  <a href={CREATORS[1].linkedin} target="_blank" rel="noreferrer" className={inlineLinkClass}>
                    {CREATORS[1].name}
                  </a>
                  {' · You can visit us on LinkedIn'}
                </p>
              </div>
            </div>

            <div id="demo" data-hero="phone" className="relative flex w-full min-w-0 scroll-mt-24 flex-col items-center">
              <div className="mb-3.5">
                <span className={eyebrowClass}>
                  <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#d97706] shadow-[0_0_0_4px_rgba(217,119,6,0.15)]" />
                  INTERACTIVE PREVIEW
                </span>
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-7 -z-10 h-[580px] w-full max-w-[460px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(217,119,6,0.15)_0%,rgba(255,255,255,0.65)_48%,transparent_72%)]"
              />
              <PhonePreview />
              <p className="mt-3 mb-0 text-center text-sm font-semibold text-[#525965]">
                <span aria-hidden="true" className="mr-1 text-[#b45309]">↕</span>
                Tap the bell, SGPA tool, or tabs — placeholder sample data only.
              </p>
            </div>
          </section>

          {/* Live Proof / Metrics Strip */}
          <div data-stats-strip className="mx-auto w-full max-w-[1080px] px-4 sm:px-7">
            <div className="grid grid-cols-2 divide-y divide-black/10 border-y border-black/10 md:grid-cols-4 md:divide-x md:divide-y-0">
              {[
                { value: '1,269+', label: 'Verified PDFs', countUp: true },
                { value: 'Y1 – Y4', label: 'All B.Tech Years' },
                { value: '0', label: 'Device Permissions' },
                { value: '₹0', label: 'Free & Open Source' },
              ].map((stat, idx) => (
                <div
                  key={stat.label}
                  data-stat-cell
                  className={`flex flex-col items-start justify-center py-4 md:py-5 ${
                    idx % 2 === 1 ? 'border-l border-black/10 pl-4 sm:pl-6 md:border-l-0' : 'pr-4 sm:pr-6'
                  } ${idx === 0 ? 'md:pl-0' : 'md:pl-6'}`}
                >
                  <span
                    data-count-target={stat.countUp ? 'true' : undefined}
                    className="font-serif text-[clamp(1.45rem,4vw,2rem)] font-bold leading-none tracking-[-0.025em] text-[#0f1115] tabular-nums"
                  >
                    {stat.value}
                  </span>
                  <span className="mt-1.5 text-[11.5px] font-extrabold tracking-[0.07em] uppercase text-[#6e7582]">
                    {stat.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Features */}
          <section id="features" aria-labelledby="features-title" className={sectionClass}>
            <div data-reveal className="mb-5 md:mb-7 md:flex md:items-end md:justify-between md:gap-8">
              <div>
                <span className={eyebrowClass}>THE APP</span>
                <h2 id="features-title" className={sectionTitleClass}>
                  Your study material.<br />Finally in one place.
                </h2>
              </div>
              <p className="mt-2.5 max-w-[40ch] text-[15px] leading-[1.6] text-[#525965] sm:text-[16.5px] md:mt-0">
                From Unit 1 lectures and handwritten revision sets to night-before-exam PYQs and official AKTU notices.
              </p>
            </div>

            <div data-bento-grid className="grid grid-cols-1 gap-3.5 sm:gap-4.5 md:grid-cols-12">
              {features.map((f) => (
                <article
                  key={f.num}
                  data-bento-card
                  onMouseMove={handleBentoPointer}
                  className={`${featureCardClass} ${f.span}`}
                >
                  <div className="mb-3.5 flex items-center justify-between sm:mb-4.5">
                    <span className="text-[12px] font-extrabold tracking-[0.08em] text-[#6e7582] sm:text-[13px]">{f.num}</span>
                    <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-xl border border-black/10 bg-[#f5f5f2] text-[#0f1115] transition-colors duration-200 group-hover:border-[#0f1115] group-hover:bg-[#0f1115] group-hover:text-white">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                        {f.icon}
                      </svg>
                    </span>
                  </div>
                  <h3 className="m-0 mb-2 font-serif text-[20px] font-bold leading-[1.24] tracking-[-0.015em] sm:text-[23px]">{f.title}</h3>
                  <p className="m-0 text-[14.5px] leading-[1.6] text-[#525965] sm:text-[15.5px]">{f.desc}</p>
                  {f.visual}
                </article>
              ))}
            </div>
          </section>

          {/* Trust */}
          <section id="trust" aria-labelledby="trust-title" className={sectionClass}>
            <div data-reveal className="grid grid-cols-1 gap-5 rounded-[18px] border border-black/10 bg-[#eceee9] p-4 sm:gap-8 sm:rounded-[24px] sm:p-7 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)] lg:gap-10 lg:p-9">
              <div>
                <span className={eyebrowClass}>PRIVACY &amp; OPEN CODE</span>
                <h2 id="trust-title" className={sectionTitleClass}>Education should be free.</h2>
                <p className="mt-3 mb-4.5 max-w-[38ch] text-[15px] leading-[1.62] text-[#525965] sm:text-[16.5px]">
                  All notes, PYQs, and syllabi are free — no ads, no trackers, no paid locks. Check the APK checksum or inspect the source code on GitHub.
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <a href="https://github.com/itisansh/aktu-notes" target="_blank" rel="noreferrer" className="group inline-flex items-center gap-2 border-b-[1.5px] border-black/25 pb-0.5 text-[14.5px] font-bold text-[#0f1115] transition-colors hover:border-[#b45309] hover:text-[#b45309] sm:text-[15.5px]">
                    View source on GitHub
                    <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
                  </a>
                  <a href={RELEASE_INFO.releaseUrl} target="_blank" rel="noreferrer" className="group inline-flex items-center gap-2 border-b-[1.5px] border-black/25 pb-0.5 text-[14.5px] font-bold text-[#0f1115] transition-colors hover:border-[#b45309] hover:text-[#b45309] sm:text-[15.5px]">
                    Release {RELEASE_INFO.version}
                    <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
                  </a>
                  {RELEASE_INFO.virusTotalUrl && (
                    <a href={RELEASE_INFO.virusTotalUrl} target="_blank" rel="noreferrer" className="group inline-flex items-center gap-2 border-b-[1.5px] border-black/25 pb-0.5 text-[14.5px] font-bold text-[#0f1115] transition-colors hover:border-[#b45309] hover:text-[#b45309] sm:text-[15.5px]">
                      VirusTotal scan
                      <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
                    </a>
                  )}
                </div>
                <div className="mt-5 flex items-center gap-2.5 text-[12px] font-extrabold tracking-[0.08em] text-[#525965] sm:text-[13px]">
                  <span aria-hidden="true" className="rounded-lg border border-black/10 bg-white px-2 py-0.5 text-[13px] font-extrabold text-[#0f1115]">&lt;/&gt;</span>
                  PUBLIC APP &amp; BACKEND CODE
                </div>
              </div>

              <div className="grid auto-rows-fr gap-2.5 sm:gap-3.5">
                {TRUST_ITEMS.map((item) => (
                  <article key={item.title} className="flex h-full items-start gap-3 rounded-[14px] border border-black/[0.06] bg-white/80 p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-black/10 hover:bg-white sm:rounded-[16px] sm:p-4.5">
                    <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-black/10 bg-white text-[#0f1115] sm:h-10 sm:w-10">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5 sm:h-5 sm:w-5">
                        {item.icon}
                      </svg>
                    </span>
                    <div>
                      <h3 className="m-0 mb-1 text-[16px] font-extrabold tracking-[-0.015em] sm:text-[17px]">{item.title}</h3>
                      <p className="m-0 text-[14px] leading-[1.55] text-[#525965] sm:text-[15px]">{item.desc}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Community */}
          <section id="contribute" aria-labelledby="community-title" className={`${sectionClass} grid grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-10`}>
            <div data-reveal>
              <span className={eyebrowClass}>PASS IT ON</span>
              <h2 id="community-title" className={sectionTitleClass}>Your notes could save someone’s semester.</h2>
              <p className="mt-3 mb-3 max-w-[44ch] text-[15px] leading-[1.62] text-[#525965] sm:text-[17px]">
                Share original notes you created — or material you have permission to share — and earn public credit.
              </p>
              <p className="mt-0 mb-4.5 text-[14px] leading-[1.6] text-[#6e7582] sm:text-[15px]">
                Original or authorized material only. Buying someone else’s notes does not grant redistribution rights.
              </p>
              <a
                ref={shareCtaRef}
                href="mailto:hnkhbno@gmail.com?subject=AKTU%20Notes%20contribution&body=Name%3A%0ASubject%20and%20semester%3A%0AMaterial%20link%3A%0AAuthor%20and%20sharing%20permission%20or%20licence%3A%0APreferred%20public%20credit%20name%20(optional)%3A%0A"
                className="group inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] border border-black/20 bg-white px-5 py-2.5 text-[15px] font-bold tracking-[-0.01em] text-[#0f1115] shadow-[0_1px_2px_rgba(15,17,21,0.04),0_4px_12px_rgba(15,17,21,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0f1115] hover:shadow-[0_4px_10px_rgba(15,17,21,0.04),0_18px_38px_rgba(15,17,21,0.07)] active:scale-[0.98] sm:min-h-[48px] sm:rounded-[14px] sm:px-6 sm:py-3 sm:text-base"
              >
                Share your notes
                <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
              </a>
            </div>

            <div data-reveal>
              <aside aria-labelledby="contributors-title" className="rounded-[18px] border border-black/10 bg-white p-4 shadow-[0_1px_2px_rgba(15,17,21,0.04),0_4px_12px_rgba(15,17,21,0.04)] sm:rounded-[20px] sm:p-6">
                <div className="mb-3.5 flex items-center gap-3">
                  <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#fbf3e6] text-lg text-[#b45309] sm:h-10 sm:w-10">✳</span>
                  <div>
                    <h3 id="contributors-title" className="m-0 mb-0.5 text-[18px] font-extrabold tracking-[-0.02em] sm:text-[19px]">Contributors</h3>
                    <p className="m-0 text-[13.5px] text-[#525965]">Reviewed student helpers</p>
                  </div>
                </div>

                <div aria-hidden="true" className="flex justify-between border-b border-black/10 pb-2 text-[11.5px] font-extrabold tracking-[0.08em] text-[#6e7582]">
                  <span>CONTRIBUTOR</span>
                  <span>POINTS</span>
                </div>

                <ol className="m-0 list-none p-0">
                  {contributorRows.length === 0 ? (
                    <li className="flex items-center gap-3 border-b border-black/10 py-2.5 sm:py-3">
                      <span className="text-[13px] font-extrabold tabular-nums text-[#6e7582]">01</span>
                      <div>
                        <strong className="block text-[14.5px] font-bold sm:text-[15.5px]">Your name could be first.</strong>
                        <small className="mt-0.5 block text-[13px] text-[#525965] sm:text-[13.5px]">Scores start once contributions are reviewed.</small>
                      </div>
                      <span className="ml-auto text-[14.5px] font-extrabold tabular-nums text-[#0f1115] sm:text-[15.5px]">—</span>
                    </li>
                  ) : (
                    contributorRows.map((person, index) => (
                      <li key={person.name} className="flex items-center gap-3 border-b border-black/10 py-2.5 sm:py-3">
                        <span className="text-[13px] font-extrabold tabular-nums text-[#6e7582]">{String(index + 1).padStart(2, '0')}</span>
                        <div>
                          <strong className="block text-[14.5px] font-bold sm:text-[15.5px]">{person.name}</strong>
                          <small className="mt-0.5 block text-[13px] text-[#525965] sm:text-[13.5px]">
                            {person.notes} notes sets · {person.corrections} corrections
                          </small>
                        </div>
                        <span className="ml-auto whitespace-nowrap text-[14.5px] font-extrabold tabular-nums text-[#0f1115] sm:text-[15.5px]">{person.points} pts</span>
                      </li>
                    ))
                  )}
                </ol>

                <p className="mt-2.5 mb-0 text-[13.5px] text-[#525965]">
                  {contributorRows.length ? 'Thank you for helping fellow students. Updated after review.' : 'No scores published yet.'}
                </p>

                <details className="group mt-2">
                  <summary className="relative cursor-pointer list-none py-1.5 pr-6 text-[14.5px] font-bold text-[#0f1115] marker:hidden sm:text-[15px]">
                    How points work
                    <span aria-hidden="true" className="absolute top-1 right-0 text-lg font-medium text-[#525965] group-open:hidden">+</span>
                    <span aria-hidden="true" className="absolute top-1 right-0 hidden text-lg font-medium text-[#0f1115] group-open:inline">−</span>
                  </summary>
                  <p className="mt-1 mb-0.5 text-[13.5px] leading-[1.55] text-[#525965] sm:text-[14px]">
                    10 points per accepted original notes set; 5 per accepted correction. No points for duplicates or unauthorized material.
                  </p>
                </details>
              </aside>
            </div>
          </section>

          {/* FAQ */}
          <section aria-labelledby="faq-title" className={`${sectionClass} grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-10`}>
            <div data-reveal>
              <span className={eyebrowClass}>GOOD TO KNOW</span>
              <h2 id="faq-title" className={sectionTitleClass}>Quick answers.</h2>
              <p className="mt-3 max-w-[38ch] text-[15px] leading-[1.6] text-[#525965] sm:text-base">
                Made by{' '}
                <a href={CREATORS[0].linkedin} target="_blank" rel="noreferrer" className={inlineLinkClass}>
                  {CREATORS[0].name}
                </a>
                {' and '}
                <a href={CREATORS[1].linkedin} target="_blank" rel="noreferrer" className={inlineLinkClass}>
                  {CREATORS[1].name}
                </a>
                {' — you can visit us on LinkedIn.'}
              </p>
            </div>

            <div data-reveal className="border-t border-black/10">
              {faqs.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.q} className="border-b border-black/10">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                      className="group relative flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left text-[16.5px] font-bold tracking-[-0.015em] text-[#0f1115] transition-colors hover:text-[#b45309] sm:py-4 sm:text-[18px]"
                    >
                      <span>{item.q}</span>
                      <span
                        aria-hidden="true"
                        className={`shrink-0 text-[20px] font-medium leading-none transition-transform duration-200 ${
                          isOpen ? 'rotate-45 text-[#b45309]' : 'text-[#525965] group-hover:text-[#0f1115]'
                        }`}
                      >
                        +
                      </span>
                    </button>
                    <div className="faq-panel" data-open={isOpen}>
                      <div className="faq-panel-inner">
                        <p className="mt-0 mr-5 mb-4 text-[15px] leading-[1.62] text-[#525965] sm:text-[16px]">{item.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Download CTA */}
          <section id="download" aria-labelledby="download-title" className={`${sectionClass} pb-10 md:pb-14`}>
            <div data-reveal className="group relative flex flex-col items-start justify-between gap-5 overflow-hidden rounded-[18px] border border-[#e2d5be] bg-gradient-to-br from-[#f3e9d8] to-[#efe9df] p-4.5 shadow-[0_1px_2px_rgba(15,17,21,0.04),0_4px_12px_rgba(15,17,21,0.04)] sm:gap-8 sm:rounded-[24px] sm:p-8 md:flex-row md:items-center lg:p-10">
              <div className="max-w-[600px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={eyebrowClass}>ANDROID RELEASE · {RELEASE_INFO.version}</span>
                  <span className="rounded-full border border-[#d97706]/30 bg-white/70 px-2.5 py-0.5 text-[11px] font-extrabold text-[#574e42]">
                    {RELEASE_INFO.size} · {RELEASE_INFO.minAndroid}
                  </span>
                </div>
                <h2 id="download-title" className="mt-2 font-serif text-[clamp(1.85rem,3.4vw,2.65rem)] font-bold leading-[1.12] tracking-[-0.02em]">
                  Next semester,<br />come prepared.
                </h2>
                <p className="mt-3 mb-5 max-w-[48ch] text-[15px] leading-[1.6] text-[#574e42] sm:text-[17px]">
                  {APK_URL
                    ? 'AKTU Notes for Android is ready. Download the signed APK from our official GitHub release.'
                    : 'AKTU Notes for Android is almost ready. Grab the APK from GitHub Releases when it drops.'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5">
                  <a
                    ref={downloadCtaRef}
                    id="apk-link"
                    href={APK_URL || 'https://github.com/itisansh/aktu-notes/releases'}
                    download={APK_URL ? `aktu-notes-${RELEASE_INFO.version}.apk` : undefined}
                    className={`${primaryBtnClass} min-h-[44px] sm:min-h-[48px]`}
                  >
                    {APK_URL ? 'Download Android APK ↓' : 'Check GitHub Releases'}
                    {!APK_URL && (
                      <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
                    )}
                  </a>
                  <a
                    href={RELEASE_INFO.releaseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-black/15 bg-white/75 px-4 py-2 text-[14px] font-bold text-[#0f1115] transition-all duration-200 hover:-translate-y-0.5 hover:border-black/35 hover:bg-white active:scale-[0.98] sm:min-h-[48px] sm:rounded-[14px] sm:px-4.5 sm:text-[14.5px]"
                  >
                    Release notes ↗
                  </a>
                  {RELEASE_INFO.virusTotalUrl && (
                    <a
                      href={RELEASE_INFO.virusTotalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-black/15 bg-white/75 px-4 py-2 text-[14px] font-bold text-[#0f1115] transition-all duration-200 hover:-translate-y-0.5 hover:border-black/35 hover:bg-white active:scale-[0.98] sm:min-h-[48px] sm:rounded-[14px] sm:px-4.5 sm:text-[14.5px]"
                    >
                      VirusTotal scan ↗
                    </a>
                  )}
                </div>
                <ol aria-label="Install steps" className="mt-4.5 mb-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-3 sm:gap-2.5">
                  {[
                    { step: '1', title: 'Download APK', desc: `${RELEASE_INFO.size} signed release` },
                    { step: '2', title: 'More details → Install anyway', desc: 'Play Protect prompt for direct APKs' },
                    { step: '3', title: 'Verify 0 permissions', desc: 'Open source, zero trackers' },
                  ].map((item) => (
                    <li key={item.step} className="flex items-start gap-2.5 rounded-xl border border-[#e2d5be] bg-white/75 px-3 py-2.5">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#0f1115] text-[11.5px] font-extrabold text-white tabular-nums">
                        {item.step}
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-[12.5px] font-extrabold leading-snug text-[#0f1115]">{item.title}</strong>
                        <span className="block text-[11.5px] leading-snug text-[#574e42]">{item.desc}</span>
                      </div>
                    </li>
                  ))}
                </ol>
                {RELEASE_INFO.sha256 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <p className="m-0 min-w-0 flex-1 break-all font-mono text-[11.5px] leading-[1.5] text-[#574e42] sm:text-[12px]">
                      <strong className="font-sans font-bold text-[#0f1115]">SHA-256:</strong> {RELEASE_INFO.sha256}
                    </p>
                    <button
                      type="button"
                      onClick={handleCopySha}
                      className={`shrink-0 cursor-pointer rounded-lg border px-2.5 py-1 text-[11.5px] font-bold transition-all active:scale-95 ${
                        shaCopied
                          ? 'border-emerald-700/30 bg-emerald-50 text-emerald-800'
                          : 'border-black/15 bg-white/80 text-[#0f1115] hover:border-black/35 hover:bg-white'
                      }`}
                    >
                      {shaCopied ? 'Copied ✓' : 'Copy SHA-256'}
                    </button>
                  </div>
                )}
              </div>

              <span
                data-parallax-logo
                aria-hidden="true"
                className="hidden h-[168px] w-[168px] shrink-0 -rotate-10 overflow-hidden rounded-[38px] shadow-[16px_22px_36px_rgba(15,17,21,0.14)] will-change-transform md:block"
              >
                <BrandLogo className="h-full w-full" />
              </span>
            </div>
          </section>
        </main>
      )}

      <Footer onNavigate={navigate} />
    </div>
  );
}
