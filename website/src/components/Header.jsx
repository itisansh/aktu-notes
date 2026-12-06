import { useEffect, useState } from 'react';
import BrandLogo from './BrandLogo.jsx';

const NAV_LINKS = [
  { to: '/features', label: 'The app' },
  { to: '/trust', label: 'Trust' },
  { to: '/contribute', label: 'Contribute' },
  { href: 'https://github.com/itisansh/aktu-notes', label: 'GitHub', external: true },
];

export default function Header({ onNavigate, isPrivacy }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 14);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-2.5 sm:top-3 z-50 mx-auto mt-2.5 sm:mt-3.5 mb-4 sm:mb-3 flex h-[58px] sm:h-16 w-[calc(100%-24px)] sm:w-[calc(100%-32px)] max-w-[1040px] items-center justify-between gap-4 sm:gap-5 rounded-[14px] sm:rounded-2xl border px-3.5 sm:px-[18px] transition-all duration-200 ${
        scrolled
          ? 'bg-white border-black/10 shadow-[0_10px_30px_rgba(15,17,21,0.08)]'
          : 'bg-white/95 border-black/[0.08] shadow-[0_1px_2px_rgba(15,17,21,0.04)]'
      }`}
    >
      <a
        href="/"
        onClick={(e) => onNavigate('/', e)}
        className="group inline-flex shrink-0 items-center gap-2.5"
        aria-label="AKTU Notes home"
      >
        <span className="block h-8 w-8 sm:h-[34px] sm:w-[34px] shrink-0 overflow-hidden rounded-[9px] transition-transform duration-200 group-hover:-rotate-3 group-hover:scale-[1.03]">
          <BrandLogo className="h-full w-full" />
        </span>
        <span className="text-[16.5px] sm:text-[18px] font-extrabold tracking-[-0.03em] text-[#0f1115]">
          AKTU Notes
        </span>
      </a>

      {!isPrivacy ? (
        <>
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-7">
            {NAV_LINKS.map((item) => (
              <a
                key={item.label}
                href={item.to || item.href}
                onClick={item.to ? (e) => onNavigate(item.to, e) : undefined}
                className="group relative inline-flex items-center gap-1 py-1.5 text-[15.5px] font-semibold text-[#525965] transition-colors hover:text-[#0f1115]"
              >
                {item.label}
                {item.external && (
                  <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                    ↗
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0.5 h-0.5 origin-left scale-x-0 rounded bg-[#d97706] transition-transform duration-200 group-hover:scale-x-100" />
              </a>
            ))}
          </nav>

          <a
            href="/download"
            onClick={(e) => onNavigate('/download', e)}
            className="group inline-flex min-h-[42px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-[#0f1115] px-4.5 py-2 text-[15px] font-bold tracking-[-0.01em] text-white shadow-[0_6px_18px_rgba(15,17,21,0.14)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#232730] hover:shadow-[0_10px_24px_rgba(15,17,21,0.2)]"
          >
            Get the app
            <span aria-hidden="true" className="inline-block transition-transform duration-200 group-hover:translate-y-0.5">
              ↓
            </span>
          </a>
        </>
      ) : (
        <a
          href="/"
          onClick={(e) => onNavigate('/', e)}
          className="inline-flex items-center gap-2 border-b-[1.5px] border-black/25 pb-0.5 text-[15.5px] font-bold text-[#0f1115] transition-colors hover:border-[#b45309] hover:text-[#b45309]"
        >
          ← Back to AKTU Notes
        </a>
      )}
    </header>
  );
}
