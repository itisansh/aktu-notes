type ResourceSectionId = 'study' | 'exams' | 'help';

type ResourceType = 'native' | 'webview' | 'phone' | 'result' | 'notes' | 'pyq';

type ResourceTarget = 'calculator' | 'result' | 'notes' | 'pyq';

export interface ResourceItem {
  id: string;
  section: ResourceSectionId;
  title: string;
  subtitle: string;
  type: ResourceType;
  url: string | null;
  target: ResourceTarget | null;
  badge?: string;
  isPayment?: boolean;
  phoneNumber?: string;
  disabled?: boolean;
  disabledReason?: string;
}

interface ResourceSectionGroup {
  id: ResourceSectionId;
  title: string;
  items: ResourceItem[];
}

/**
 * Only these exact verified v1 URLs may be configured in resources.json or
 * opened initially by ResourceWebViewScreen.
 */
export const OFFICIAL_RESULT_URL = 'https://oneview.aktu.ac.in/WebPages/AKTU/OneView.aspx';
export const OFFICIAL_SYLLABUS_URL = 'https://aktu.ac.in/syllabus.html';

export const ALLOWED_RESOURCE_URL_LIST = [
  OFFICIAL_RESULT_URL,
  'https://erp.aktu.ac.in',
  'https://aktu.ac.in',
  OFFICIAL_SYLLABUS_URL,
  'https://aktu.ac.in/circulars.html',
  'https://aktu.ac.in/old-question-paper.html',
  'https://ndl.iitkgp.ac.in',
  'https://uptac.admissions.nic.in'
] as const;

export const ALLOWED_RESOURCE_URLS: ReadonlySet<string> = new Set(ALLOWED_RESOURCE_URL_LIST);

const BLOCKED_NAVIGATION_HOSTS = new Set([
  'aktu-oneview.web.app',
  'pooripadhai.com',
  'www.pooripadhai.com'
]);

const SECTION_ORDER: readonly ResourceSectionId[] = ['study', 'exams', 'help'];

const SECTION_TITLES: Record<ResourceSectionId, string> = {
  study: 'Study',
  exams: 'Exams',
  help: 'Fees & Help'
};

export const RESOURCES_FOOTER_COPY =
  "AKTU Notes is not affiliated with AKTU. Results, admit cards, fees and circulars open on AKTU's own sites.";

export const PAYMENT_WARNING_COPY =
  "You are on AKTU's ERP site. AKTU Notes never sees or stores your payment details.";

export const WEBVIEW_ERROR_COPY =
  'Page did not load. Check your connection, or tap Open in Browser.';

export const LINK_DOWN_LABEL = 'Link down — try in browser';

const VALID_SECTIONS = new Set<string>(SECTION_ORDER);
const VALID_TYPES = new Set<string>(['native', 'webview', 'phone', 'result', 'notes', 'pyq']);
const VALID_TARGETS = new Set<string>(['calculator', 'result', 'notes', 'pyq']);

function normalizeVerifiedUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.search || parsed.hash) return null;
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    return `${parsed.origin.toLowerCase()}${path}`;
  } catch {
    return null;
  }
}

/**
 * Returns true only if the URL matches one of the exact approved v1 resource URLs.
 */
export function isAllowedResourceUrl(rawUrl: unknown): boolean {
  const normalized = normalizeVerifiedUrl(rawUrl);
  return normalized !== null && ALLOWED_RESOURCE_URLS.has(normalized);
}

/**
 * Allows safe in-WebView top-level navigation (HTTPS or about:blank) while blocking
 * unsafe Android schemes (intent://, file://, javascript:, data:) and disallowed third-party hubs.
 */
export function isSafeResourceWebViewNavigationUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed === 'about:blank') return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return !BLOCKED_NAVIGATION_HOSTS.has(host);
  } catch {
    return false;
  }
}

/**
 * Returns a clean hostname label for the ResourceWebViewScreen toolbar without exposing query parameters.
 */
export function formatResourceHostLabel(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  try {
    return new URL(rawUrl.trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Validates and normalizes the static resources config array from resources.json.
 * Throws if any item has an invalid shape or unapproved URL.
 */
export function parseResourcesConfig(raw: unknown): ResourceItem[] {
  if (!Array.isArray(raw)) {
    throw new Error('Resources config must be an array.');
  }

  const seenIds = new Set<string>();
  return raw.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Resource entry at index ${index} must be an object.`);
    }
    const obj = entry as Record<string, unknown>;

    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    if (!id) throw new Error(`Resource at index ${index} is missing a valid id.`);
    if (seenIds.has(id)) throw new Error(`Duplicate resource id "${id}".`);
    seenIds.add(id);

    const section = typeof obj.section === 'string' ? obj.section : '';
    if (!VALID_SECTIONS.has(section)) {
      throw new Error(`Resource "${id}" has invalid section "${section}".`);
    }

    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!title) throw new Error(`Resource "${id}" is missing a title.`);

    const subtitle = typeof obj.subtitle === 'string' ? obj.subtitle.trim() : '';
    if (!subtitle) throw new Error(`Resource "${id}" is missing a subtitle.`);

    const type = typeof obj.type === 'string' ? obj.type : '';
    if (!VALID_TYPES.has(type)) {
      throw new Error(`Resource "${id}" has invalid type "${type}".`);
    }

    let url: string | null = null;
    if (obj.url !== null && obj.url !== undefined) {
      const normalized = normalizeVerifiedUrl(obj.url);
      if (!normalized || !ALLOWED_RESOURCE_URLS.has(normalized)) {
        throw new Error(`Resource "${id}" has unapproved URL "${String(obj.url)}".`);
      }
      url = normalized;
    }

    let target: ResourceTarget | null = null;
    if (obj.target !== null && obj.target !== undefined) {
      if (typeof obj.target !== 'string' || !VALID_TARGETS.has(obj.target)) {
        throw new Error(`Resource "${id}" has invalid target "${String(obj.target)}".`);
      }
      target = obj.target as ResourceTarget;
    }

    if (type === 'webview' && !url) {
      throw new Error(`WebView resource "${id}" must define an approved url.`);
    }
    if ((type === 'native' || type === 'result' || type === 'notes' || type === 'pyq') && url !== null) {
      throw new Error(`In-app resource "${id}" must have url set to null.`);
    }
    if ((type === 'native' || type === 'result' || type === 'notes' || type === 'pyq') && !target) {
      throw new Error(`In-app resource "${id}" must define a target.`);
    }

    const item: ResourceItem = {
      id,
      section: section as ResourceSectionId,
      title,
      subtitle,
      type: type as ResourceType,
      url,
      target
    };

    if (typeof obj.badge === 'string' && obj.badge.trim()) {
      item.badge = obj.badge.trim();
    }
    if (typeof obj.isPayment === 'boolean') {
      item.isPayment = obj.isPayment;
    }
    if (typeof obj.phoneNumber === 'string' && obj.phoneNumber.trim()) {
      const digits = obj.phoneNumber.trim();
      if (!/^\d{5,15}$/.test(digits)) {
        throw new Error(`Resource "${id}" has invalid phoneNumber "${digits}".`);
      }
      item.phoneNumber = digits;
    } else if (type === 'phone') {
      throw new Error(`Phone resource "${id}" must define phoneNumber.`);
    }
    if (typeof obj.disabled === 'boolean') {
      item.disabled = obj.disabled;
    }
    if (typeof obj.disabledReason === 'string' && obj.disabledReason.trim()) {
      item.disabledReason = obj.disabledReason.trim();
    }

    return item;
  });
}

/**
 * Groups validated resource items into ordered UI sections while preserving card order.
 */
export function groupResourcesBySection(items: readonly ResourceItem[]): ResourceSectionGroup[] {
  const buckets: Record<ResourceSectionId, ResourceItem[]> = {
    study: [],
    exams: [],
    help: []
  };

  for (const item of items) {
    buckets[item.section].push(item);
  }

  return SECTION_ORDER
    .filter((sectionId) => buckets[sectionId].length > 0)
    .map((sectionId) => ({
      id: sectionId,
      title: SECTION_TITLES[sectionId],
      items: buckets[sectionId]
    }));
}
