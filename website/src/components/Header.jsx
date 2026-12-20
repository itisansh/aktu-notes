import { useEffect, useState } from 'react';
import BrandLogo from './BrandLogo.jsx';
import { APK_URL, RELEASE_INFO } from '../data/siteData.js';
import { useMagnetic } from '../hooks/useMagnetic.js';

const NAV_LINKS = [
  { to: '/features', id: 'features', label: 'The app' },
  { to: '/demo', id: 'demo', label: 'Preview' },
  { to: '/trust', id: 'trust', label: 'Trust' },
  { to: '/contribute', id: 'contribute', label: 'Contribute' },
  { href: 'https://github.com/itisansh/aktu-notes', label: 'GitHub', external: true },
];

// Matches actual top-to-bottom DOM order in App.jsx
const SECTION_ORDER = ['demo', 'features', 'trust', 'contribute'];

export default function Header({ onNavigate, isPrivacy }) {
  const [scrolled, setScrolled] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeSection, setActiveSection] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const ctaRef = useMagnetic(0.2, 4);

  useEffect(() => {
    let rafId = 0;

    const updateScroll = () => {
      rafId = 0;
      const y = window.scrollY || 0;
      setScrolled(y > 14);
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(maxScroll > 0 ? Math.min(1, Math.max(0, y / maxScroll)) : 0);

      if (!isPrivacy) {
        let current = '';
        for (const id of SECTION_ORDER) {
          const el = document.getElementById(id);
          if (el && el.getBoundingClientRect().top <= 160) current = id;
        }
        setActiveSection(current);
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateScroll);
    };

    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPrivacy]);

  const handleLinkClick = (to, e) => {
    setMenuOpen(false);
    if (to) onNavigate(to, e);
  };

  return (
    <header className="sticky top-2.5 sm:top-3 z-50 mx-auto mt-2.5 sm:mt-3.5 mb-4 sm:mb-3 w-[calc(100%-24px)] sm:w-[calc(100%-32px)] max-w-[1040px]">
      <div
        className={`relative overflow-hidden flex h-[58px] sm:h-16 items-center justify-between gap-3 sm:gap-5 rounded-[14px] sm:rounded-2xl border px-3.5 sm:px-[18px] transition-all duration-200 backdrop-blur-md ${
          scrolled
            ? 'bg-white/95 border-black/12 shadow-[0_10px_30px_rgba(15,17,21,0.08)]'
            : 'bg-white/88 border-black/[0.08] shadow-[0_1px_2px_rgba(15,17,21,0.04)]'
        }`}
      >
        <div
          aria-hidden="true"
          style={{ transform: `scaleX(${scrollProgress})`, transformOrigin: 'left' }}
          className="pointer-events-none absolute top-0 right-0 left-0 h-[2px] bg-[#d97706] will-change-transform"
        />
        <a
          href="/"
          onClick={(e) => handleLinkClick('/', e)}
          className="group inline-flex shrink-0 items-center gap-2.5"
          aria-label="AKTU Notes home"
        >
          <span className="block h-8 w-8 sm:h-[34px] sm:w-[34px] shrink-0 overflow-hidden rounded-[9px] transition-transform duration-200 group-hover:-rotate-3 group-hover:scale-[1.03]">
            <BrandLogo className="h-full w-full" />
          </span>
          <span className="text-[16.5px] sm:text-[18px] font-extrabold tracking-[-0.03em] text-[#0f1115]">
            AKTU Notes
          </span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-emerald-700/20 bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-emerald-800">
            {RELEASE_INFO.version}
          </span>
        </a>

        {!isPrivacy ? (
          <>
            <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6">
              {NAV_LINKS.map((item) => {
                const isActive = item.id && activeSection === item.id;
                return (
                  <a
                    key={item.label}
                    href={item.to || item.href}
                    onClick={item.to ? (e) => handleLinkClick(item.to, e) : undefined}
                    target={item.external ? '_blank' : undefined}
                    rel={item.external ? 'noreferrer' : undefined}
                    className={`group relative inline-flex items-center gap-1 py-1.5 text-[15px] font-semibold transition-colors ${
                      isActive ? 'text-[#0f1115]' : 'text-[#525965] hover:text-[#0f1115]'
                    }`}
                  >
                    {item.label}
                    {item.external && (
                      <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                        ↗
                      </span>
                    )}
                    <span
                      className={`absolute inset-x-0 bottom-0.5 h-0.5 origin-left rounded bg-[#d97706] transition-transform duration-200 ${
                        isActive ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                      }`}
                    />
                  </a>
                );
              })}
            </nav>

            <div className="flex items-center gap-2">
              <a
                ref={ctaRef}
                href={APK_URL || '/download'}
                download={APK_URL ? `aktu-notes-${RELEASE_INFO.version}.apk` : undefined}
                onClick={APK_URL ? undefined : (e) => handleLinkClick('/download', e)}
                className="btn-tactile group inline-flex min-h-[40px] sm:min-h-[42px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-[#0f1115] px-3.5 sm:px-4.5 py-2 text-[14px] sm:text-[15px] font-bold tracking-[-0.01em] text-white hover:bg-[#1e222b]"
              >
                Get APK
                <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-y-0.5">
                  ↓
                </span>
              </a>

              <button
                type="button"
                aria-expanded={menuOpen}
                aria-label="Toggle navigation menu"
                onClick={() => setMenuOpen((v) => !v)}
                className="grid h-10 w-10 place-items-center rounded-xl border border-black/10 bg-white text-[#0f1115] transition-colors hover:bg-[#f5f5f2] active:scale-95 md:hidden"
              >
                {menuOpen ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
                    <path d="M4 7h16M4 12h16M4 17h16" />
                  </svg>
                )}
              </button>
            </div>
          </>
        ) : (
          <a
            href="/"
            onClick={(e) => handleLinkClick('/', e)}
            className="inline-flex items-center gap-2 border-b-[1.5px] border-black/25 pb-0.5 text-[15px] sm:text-[15.5px] font-bold text-[#0f1115] transition-colors hover:border-[#b45309] hover:text-[#b45309]"
          >
            ← Back to AKTU Notes
          </a>
        )}
      </div>

      {!isPrivacy && menuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="mt-2 flex flex-col gap-1 rounded-2xl border border-black/10 bg-white/95 p-2.5 shadow-[0_14px_32px_rgba(15,17,21,0.12)] backdrop-blur-md md:hidden"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.label}
              href={item.to || item.href}
              onClick={item.to ? (e) => handleLinkClick(item.to, e) : () => setMenuOpen(false)}
              target={item.external ? '_blank' : undefined}
              rel={item.external ? 'noreferrer' : undefined}
              className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[15px] font-bold text-[#0f1115] transition-colors hover:bg-[#f5f5f2]"
            >
              <span>{item.label}</span>
              {item.external ? <span className="text-[#6e7582]">↗</span> : <span className="text-[#b45309]">›</span>}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
