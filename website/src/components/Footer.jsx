import BrandLogo from './BrandLogo.jsx';
import { CREATORS } from '../data/siteData.js';

export default function Footer({ onNavigate }) {
  const links = [
    { href: 'https://github.com/itisansh/aktu-notes', label: 'GitHub', arrow: true, external: true },
    { href: CREATORS[0].linkedin, label: 'Ansh Kumar Vishwakarma (LinkedIn)', arrow: true, external: true },
    { href: CREATORS[1].linkedin, label: 'Aditya Kumar Chaubey (LinkedIn)', arrow: true, external: true },
    { to: '/privacy', label: 'Privacy & materials' },
    { href: 'mailto:hnkhbno@gmail.com', label: 'Say hello', arrow: true },
  ];

  return (
    <footer className="mx-auto flex w-full max-w-[1080px] flex-col items-start justify-between gap-3 border-t border-black/10 px-4 pt-6 pb-8 sm:gap-4 sm:px-7 md:flex-row md:items-center md:gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <a
          href="/"
          onClick={(e) => onNavigate('/', e)}
          className="inline-flex items-center gap-2.5"
          aria-label="AKTU Notes home"
        >
          <span className="block h-8 w-8 overflow-hidden rounded-[9px]">
            <BrandLogo className="h-full w-full" />
          </span>
          <span className="text-[17px] font-extrabold tracking-[-0.03em] text-[#0f1115]">
            AKTU Notes
          </span>
        </a>
        <p className="m-0 text-[15px] text-[#525965]">Education should be free.</p>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {links.map((item) => (
          <a
            key={item.label}
            href={item.to || item.href}
            target={item.external ? '_blank' : undefined}
            rel={item.external ? 'noreferrer' : undefined}
            onClick={item.to ? (e) => onNavigate(item.to, e) : undefined}
            className="group relative inline-flex items-center gap-1 py-1 text-[15.5px] font-semibold text-[#525965] transition-colors hover:text-[#0f1115]"
          >
            {item.label}
            {item.arrow && <span aria-hidden="true">↗</span>}
            <span className="absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 rounded bg-[#d97706] transition-transform duration-200 group-hover:scale-x-100" />
          </a>
        ))}
      </div>

      <p className="m-0 text-left text-sm leading-[1.5] text-[#6e7582] md:text-right">
        Independent student project.
        <br />
        Not affiliated with AKTU.
      </p>
    </footer>
  );
}
