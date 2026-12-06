// Set this to a published GitHub release APK asset URL when the APK is ready.
// Until then, the page accurately links to Releases with a coming-soon status.
const APK_URL = null;

// Add reviewed contributions only after the contributor agrees to public credit.
// Each entry: { name: 'Public credit name', notes: 2, corrections: 1 }.
// 10 points per accepted original notes set, 5 per accepted correction.
// This is a small, manually maintained list, not a live submission service.
const CONTRIBUTORS = [];

const contributorList = document.getElementById('contributor-list');
if (contributorList && CONTRIBUTORS.length) {
  const rows = CONTRIBUTORS.filter(person =>
    typeof person.name === 'string' && person.name.trim() &&
    Number.isInteger(person.notes) && person.notes >= 0 &&
    Number.isInteger(person.corrections) && person.corrections >= 0 &&
    person.notes + person.corrections > 0
  ).map(person => ({ ...person, points: person.notes * 10 + person.corrections * 5 }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)).slice(0, 3);

  if (rows.length) {
    contributorList.replaceChildren();
    rows.forEach((person, index) => {
      const row = document.createElement('li');
      const rank = document.createElement('span');
      rank.className = 'rank';
      rank.textContent = String(index + 1).padStart(2, '0');
      const credit = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = person.name;
      const detail = document.createElement('small');
      detail.textContent = `${person.notes} notes sets · ${person.corrections} corrections`;
      credit.append(name, detail);
      const score = document.createElement('span');
      score.className = 'points';
      score.textContent = `${person.points} pts`;
      row.append(rank, credit, score);
      contributorList.append(row);
    });
    const noteEl = document.querySelector('.leaderboard-note');
    if (noteEl) {
      noteEl.textContent = 'Thank you for helping fellow students. Updated after review.';
    }
  }
}

if (APK_URL) {
  const link = document.getElementById('apk-link');
  if (link) {
    link.href = APK_URL;
    link.textContent = 'Download Android APK ↓';
    const releaseStatus = document.getElementById('release-status');
    if (releaseStatus) {
      releaseStatus.textContent = 'ANDROID APK · FREE DOWNLOAD';
    }
    const heroLink = document.querySelector('.hero-actions .text-link');
    if (heroLink) {
      heroLink.href = '#download';
      heroLink.textContent = 'Download Android APK ↓';
    }
    const downloadCopy = document.querySelector('.download-card p');
    if (downloadCopy) {
      downloadCopy.textContent = 'AKTU Notes for Android is ready. Download the APK from our official GitHub release.';
    }
    const apkDetails = document.querySelectorAll('.questions details')[1];
    const apkAnswer = apkDetails && apkDetails.querySelector('p');
    if (apkAnswer) {
      apkAnswer.textContent = 'Yes. Use the Download Android APK button below to get the app from our official GitHub release.';
    }
  }
}

// Header scroll elevation
const siteHeader = document.getElementById('site-header');
if (siteHeader) {
  const syncHeader = () => {
    siteHeader.classList.toggle('is-scrolled', window.scrollY > 14);
  };
  syncHeader();
  window.addEventListener('scroll', syncHeader, { passive: true });
}

// Progressive scroll-reveal animations
const revealNodes = document.querySelectorAll('[data-reveal]');
const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (revealNodes.length && !prefersReducedMotion && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('js-reveal');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });

  revealNodes.forEach((node) => observer.observe(node));
} else {
  revealNodes.forEach((node) => node.classList.add('is-visible'));
}
