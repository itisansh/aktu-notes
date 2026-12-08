import { ROLL_NO_REGEX } from './result-calc.ts';
import { validateDob } from './result-dob.ts';

export const ALLOWED_PORTAL_HOSTS = new Set([
  'oneview.aktu.ac.in',
  'erp.aktu.ac.in'
]);

export interface PortalBridgeStatus {
  type: 'aktu-prefill';
  rollFilled: boolean;
  dobFilled: boolean;
}

/**
 * Returns true only for HTTPS URLs hosted on official AKTU OneView / ERP domains.
 * Used to restrict where saved Roll No. and DOB may be pre-filled.
 */
export function isOfficialAktuPortalUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' && ALLOWED_PORTAL_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Allows only safe HTTPS/about:blank top-level WebView navigations to prevent
 * intent://, file://, javascript:, or data: scheme crashes on Android.
 */
export function isSafeWebViewNavigationUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  const trimmed = rawUrl.trim();
  if (trimmed === 'about:blank') return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Extracts a clean hostname label for the portal header without leaking query tokens.
 */
export function formatPortalHostLabel(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return 'oneview.aktu.ac.in';
  try {
    return new URL(rawUrl.trim()).hostname.toLowerCase();
  } catch {
    return 'oneview.aktu.ac.in';
  }
}

/**
 * Builds a defensive JS snippet that pre-fills only the user's Roll No. and DOB
 * into matching AKTU form fields. Never reads, clicks, or automates CAPTCHA controls.
 */
export function buildAktuPrefillScript(
  rawRollNo: unknown,
  rawDob: unknown,
  options: { force?: boolean } = {}
): string {
  const roll = typeof rawRollNo === 'string' && ROLL_NO_REGEX.test(rawRollNo.trim()) ? rawRollNo.trim() : '';
  const dobCheck = validateDob(rawDob);
  const dob = dobCheck.valid ? dobCheck.dob : '';
  if (!roll && !dob) return 'true;';

  const force = Boolean(options.force);
  const isoDob = dob ? `${dob.slice(6, 10)}-${dob.slice(3, 5)}-${dob.slice(0, 2)}` : '';
  return `(function(){try{var roll=${JSON.stringify(roll)};var dob=${JSON.stringify(dob)};var isoDob=${JSON.stringify(isoDob)};var force=${JSON.stringify(force)};function isTextField(el){if(!el||el.disabled||el.readOnly)return false;var t=(el.getAttribute('type')||'text').toLowerCase();return t==='text'||t==='number'||t==='tel'||t==='search'||t==='date';}function findFirst(selectors){for(var i=0;i<selectors.length;i++){var list=document.querySelectorAll(selectors[i]);for(var j=0;j<list.length;j++){if(isTextField(list[j]))return list[j];}}return null;}function fillField(el,val){if(!el||!val)return false;if(!force&&String(el.value||'').trim()!=='')return false;el.value=val;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;}var rollEl=findFirst(['#txtRollNo','input[id*="RollNo" i]','input[name*="RollNo" i]','input[id*="Roll" i]','input[name*="Roll" i]','input[placeholder*="Roll" i]','input[placeholder*="अनुक्रमांक"]']);var dobEl=findFirst(['#txtDOB','input[id*="DOB" i]','input[name*="DOB" i]','input[id*="Birth" i]','input[name*="Birth" i]','input[placeholder*="DD/MM/YYYY" i]','input[placeholder*="DOB" i]']);var dobType=dobEl?(dobEl.getAttribute('type')||'').toLowerCase():'';var rollFilled=fillField(rollEl,roll);var dobFilled=fillField(dobEl,dobType==='date'?isoDob:dob);if(window.ReactNativeWebView&&typeof window.ReactNativeWebView.postMessage==='function'){window.ReactNativeWebView.postMessage(JSON.stringify({type:'aktu-prefill',rollFilled:rollFilled,dobFilled:dobFilled}));}}catch(_e){}})();true;`;
}

/**
 * Parses and validates status messages posted by the AKTU pre-fill script.
 */
export function parsePortalBridgeMessage(rawData: unknown): PortalBridgeStatus | null {
  if (typeof rawData !== 'string' || !rawData.trim()) return null;
  try {
    const parsed = JSON.parse(rawData) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || parsed.type !== 'aktu-prefill') return null;
    return {
      type: 'aktu-prefill',
      rollFilled: Boolean(parsed.rollFilled),
      dobFilled: Boolean(parsed.dobFilled)
    };
  } catch {
    return null;
  }
}
