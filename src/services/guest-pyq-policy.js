function examYear(material) {
  const sessionYear = String(material.examSession || '').match(/\b(?:19|20)\d{2}\b/);
  const titleYear = String(material.title || '').match(/\b(?:19|20)\d{2}\b/);
  return Number((sessionYear || titleYear)?.[0] || Infinity);
}

// Undated papers follow dated papers. Creation time and ID make ties stable.
export function selectGuestPyqIds(materials) {
  const ordered = [...materials].sort((a, b) => {
    const yearA = examYear(a);
    const yearB = examYear(b);
    if (yearA !== yearB) return yearA - yearB;
    const createdA = Date.parse(a.createdAt) || 0;
    const createdB = Date.parse(b.createdAt) || 0;
    return createdA - createdB ||
      String(a._id).localeCompare(String(b._id));
  });
  const counts = new Map();
  const selected = new Set();
  for (const material of ordered) {
    if (material.status !== 'published' || material.type !== 'pyq') continue;
    const subject = String(material.subjectId);
    const count = counts.get(subject) || 0;
    if (count >= 2) continue;
    selected.add(String(material._id));
    counts.set(subject, count + 1);
  }
  return selected;
}
