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
    document.querySelector('.leaderboard-note').textContent = 'Thank you for helping fellow students. Updated after review.';
  }
}
if (APK_URL) {
  const link = document.getElementById('apk-link');
  if (link) {
    link.href = APK_URL;
    link.textContent = 'Download Android APK ↓';
    document.getElementById('release-status').textContent = 'ANDROID APK · FREE DOWNLOAD';
    const heroLink = document.querySelector('.hero-actions .text-link');
    heroLink.href = '#download';
    heroLink.textContent = 'Download Android APK ↓';
    document.querySelector('.download-card > p').textContent = 'AKTU Notes for Android is ready. Download the APK from our official GitHub release.';
    const apkAnswer = document.querySelectorAll('.questions details')[1].querySelector('p');
    apkAnswer.textContent = 'Yes. Use the Download Android APK button below to get the app from our official GitHub release.';
  }
}
