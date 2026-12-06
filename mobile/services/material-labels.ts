import type { Material } from './types';

/**
 * Formats a material page count as a full singular/plural label (e.g., "12 pages", "1 page").
 */
export function formatPageCount(pageCount?: number): string {
  if (typeof pageCount !== 'number' || !Number.isInteger(pageCount) || pageCount < 1) {
    return '';
  }
  return pageCount === 1 ? '1 page' : `${pageCount} pages`;
}

/**
 * Extracts a concise subject name from a material title when no Subject object is attached.
 */
export function extractSubjectName(material: Pick<Material, 'title' | 'type'>): string {
  const raw = String(material.title || '')
    .trim()
    .replace(/\.pdf$/i, '')
    .trim();
  if (!raw) return 'Study Material';

  const emDashParts = raw.split(/\s+[—–]\s+/);
  if (emDashParts.length > 1 && emDashParts[0].trim()) {
    return emDashParts[0].trim();
  }

  const unitSplit = raw.split(/[\s_]*[-:][\s_]*(?:unit|u)[\s_-]*\d+(?=$|[\s_.:-])|[\s_]+(?:unit|u)[\s_-]*\d+(?=$|[\s_.:-])/i);
  if (unitSplit.length > 1 && unitSplit[0].trim()) {
    return unitSplit[0].replace(/[_]+/g, ' ').trim();
  }

  const colonParts = raw.split(/\s*:\s*/);
  if (colonParts.length > 1 && colonParts[0].trim() && !/^(?:unit|u)[\s_-]*\d+/i.test(colonParts[0].trim())) {
    return colonParts[0].trim();
  }

  return raw.replace(/[_]+/g, ' ').trim();
}

/**
 * Resolves a human-readable unit/paper label for a material.
 */
export function formatUnitLabel(
  material: Pick<Material, 'unit' | 'title' | 'type' | 'examSession'>
): string {
  const unit = String(material.unit || '').trim();
  if (unit) {
    if (/^(?:all|all[\s_-]*units?)$/i.test(unit)) return 'All Units';
    const match = /^(?:unit[\s_-]*|u)?(\d+)$/i.exec(unit);
    if (match) return `Unit ${match[1]}`;
    return unit;
  }

  if (material.type === 'pyq') {
    const session = String(material.examSession || '').trim();
    return session ? `PYQ ${session}` : 'PYQ';
  }
  if (material.type === 'syllabus') {
    return 'Syllabus';
  }

  const title = String(material.title || '');
  if (/all[\s_-]*units?|complete\s+notes/i.test(title) && !/unit[\s_-]*\d+/i.test(title)) {
    return 'All Units';
  }
  const titleUnit = /(?:^|[\s_.:-])(?:unit|u)[\s_-]*(\d+)(?=$|[\s_.:-])/i.exec(title);
  if (titleUnit) return `Unit ${titleUnit[1]}`;

  return '';
}

/**
 * Returns the special study-note style tag when the material is a One Shot or Handwritten note.
 */
export function formatNoteStyleTag(material: Pick<Material, 'title' | 'type'>): string {
  const title = String(material.title || '');
  const isOneShot = /\bone[\s_-]*shot\b/i.test(title);
  const isHandwritten = material.type === 'handwritten' || /\bhandwritten\b/i.test(title);

  if (isHandwritten && isOneShot) return 'Handwritten · One Shot';
  if (isOneShot) return 'One Shot';
  if (isHandwritten) return 'Handwritten';
  return '';
}

/**
 * Formats a concise note display label:
 * "Subject Name - Unit Number - Educator Name - One Shot / Handwritten".
 */
export function formatSimpleMaterialTitle(
  material: Pick<Material, 'title' | 'source' | 'type' | 'unit' | 'examSession'>,
  subjectName?: string
): string {
  const subject = (subjectName || '').trim() || extractSubjectName(material);
  const unitLabel = formatUnitLabel(material);
  const educator = String(material.source || '').trim();
  const styleTag = formatNoteStyleTag(material);

  const parts: string[] = [subject];
  if (unitLabel && !subject.toLowerCase().includes(unitLabel.toLowerCase())) {
    parts.push(unitLabel);
  }
  if (educator && educator.toLowerCase() !== subject.toLowerCase()) {
    parts.push(educator);
  }
  if (styleTag) {
    parts.push(styleTag);
  }
  return parts.join(' - ');
}

/**
 * Returns the full unshortened material name shown on long press.
 */
export function formatFullMaterialName(material: Pick<Material, 'title'>): string {
  return String(material.title || '').trim() || 'Untitled material';
}
