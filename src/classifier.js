/**
 * Shared classifier — maps text features to category, urgency, impact and priority.
 * Runs entirely in Forge (no external AI calls).
 */

export const CATEGORIES = {
  PRINTER: 'Printing & Scanning',
  M365: 'Microsoft 365 / Cloud',
  VPN: 'Network & VPN',
  POWER: 'Power & UPS (Load-shedding)',
  POPIA: 'Data Privacy (POPIA)',
  HARDWARE: 'Hardware',
  ACCESS: 'Access & Identity',
  OTHER: 'Other',
};

/** Keyword bags per category (all lowercase). */
const CATEGORY_PATTERNS = [
  { key: 'PRINTER', terms: ['print', 'scan', 'copier', 'toner', 'paper jam', 'hp', 'xerox', 'printer'] },
  { key: 'M365', terms: ['teams', 'outlook', 'sharepoint', 'onedrive', 'office 365', 'm365', 'microsoft 365', 'excel', 'ms word', 'powerpoint', 'exchange'] },
  { key: 'VPN', terms: ['vpn', 'remote access', 'cisco anyconnect', 'globalprotect', 'network', 'wifi', 'wi-fi', 'internet', 'connectivity', 'slow connection'] },
  { key: 'POWER', terms: ['ups', 'power', 'loadshedding', 'load-shedding', 'eskom', 'battery', 'inverter', 'surge', 'outage', 'blackout'] },
  { key: 'POPIA', terms: ['popia', 'gdpr', 'privacy', 'personal information', 'data request', 'data deletion', 'right to access', 'consent'] },
  { key: 'HARDWARE', terms: ['laptop', 'desktop', 'keyboard', 'mouse', 'screen', 'monitor', 'hard drive', 'ssd', 'ram', 'memory', 'blue screen', 'bsod', 'crash'] },
  { key: 'ACCESS', terms: ['password', 'reset', 'locked out', 'account', 'active directory', 'ad', 'login', 'sign in', 'mfa', '2fa', 'permission', 'access denied'] },
];

export function detectCategory(text) {
  const lower = text.toLowerCase();
  for (const { key, terms } of CATEGORY_PATTERNS) {
    if (terms.some(t => lower.includes(t))) return key;
  }
  return 'OTHER';
}

/**
 * Urgency: derived from explicit SLA cues in the summary/description.
 * Returns 1 (critical) – 4 (low).
 *
 * Time-critical phrases ("board meeting", "in 1 hour") always raise urgency
 * to 1 regardless of other signals, so a time-critical ticket gets P2.
 */
export function detectUrgency(text) {
  const lower = text.toLowerCase();
  // Time-critical: a named event within hours (e.g. "board meeting in 1 hour")
  if (/\b(board meeting|client meeting|presentation in|in \d+ (hour|hr|minute|min)s?|within (an? )?hour|flying in)\b/.test(lower)) return 1;
  // Operational: system/service fully down, power failure, or user completely blocked.
  // \bfail(?:ed|ure|s)?\b matches fail, failed, failure, fails (not just the bare word).
  if (/\b(critical|urgent|down|not working|blocked|unable|cannot|can't|site.?down|outage|offline|fail(?:ed|ure|s)?|power\s+cut)\b/.test(lower) ||
      /without\s+power|no\s+power/.test(lower)) return 1;
  // Time-sensitive but not fully down
  if (/\b(today|asap|immediately|right now|as soon as possible|this morning|this afternoon)\b/.test(lower)) return 2;
  // Degraded: working but poorly — keep bare 'fail' here for backward compatibility
  if (/\b(slow|intermittent|degraded|issue|problem|broken|fail)\b/.test(lower)) return 2;
  if (/\b(request|help|question|how to|please|need)\b/.test(lower)) return 3;
  return 4;
}

/**
 * Extract a short time-hint phrase from text for use in rationale strings.
 * Returns the matched phrase or null if none found.
 */
export function extractTimeHint(text) {
  const lower = text.toLowerCase();
  const m = lower.match(/\b(board meeting|client meeting|meeting in \d+|in \d+ (?:hour|hr|minute|min)s?|within(?: an?)? hour|today|asap)\b/);
  return m ? m[0] : null;
}

/**
 * Impact: derived from affected-user count keywords.
 * Returns 1 (whole org) – 4 (self only).
 */
export function detectImpact(text, reporterCount = 1) {
  const lower = text.toLowerCase();
  // Org/site-wide patterns.
  // "whole/entire <optional-word> site|office|building|branch" matches "whole demo site",
  // "entire office" etc. — but NOT "website" (no space) or "on site" (no whole/entire).
  // "all sites", "site-wide", "nobody can" and existing org-wide terms are also here.
  if (
    /\b(all users|everyone|whole company|entire organization|multiple departments|team wide|nobody can|all sites|site.?wide)\b/.test(lower) ||
    /\b(?:whole|entire)\s+(?:\w+\s+)?(?:site|office|building|branch)\b/.test(lower)
  ) return 1;
  // Department / floor / building / branch-level impact
  if (/\b(department|team|floor|office|group|several users|many users|building|branch)\b/.test(lower)) return 2;
  if (reporterCount > 1) return 2;
  // Shared rooms affect everyone relying on that space, even when only one
  // person submitted the request. Keep this below team/floor impact.
  if (/\b(boardroom|meeting room|conference room|shared room)\b/.test(lower)) return 3;
  if (/\b(few users?|couple|some users?|a few)\b/.test(lower)) return 3;
  return 4;
}

/**
 * P1–P4 priority matrix:
 *   urgency=1 ∧ impact=1 → P1
 *   urgency=1 ∨ impact=1 → P2  (if not both 1)
 *   urgency≤2 ∧ impact≤2 → P2
 *   urgency≤2 ∨ impact≤2 → P3
 *   else → P4
 */
export function computePriority(urgency, impact) {
  if (urgency === 1 && impact === 1) return 'P1';
  if (urgency === 1 || impact === 1) return 'P2';
  if (urgency <= 2 && impact <= 2) return 'P2';
  if (urgency <= 2 || impact <= 2) return 'P3';
  return 'P4';
}

/** Detect customer language from text (simple heuristic). */
export function detectLanguage(text) {
  const lower = text.toLowerCase();
  // Afrikaans markers
  if (/\b(nie|het|vir|die|een|kan|wil|baie|dankie|asseblief)\b/.test(lower)) return 'af';
  // Zulu markers
  if (/\b(ngiyabonga|ngicela|ngiyahlupheka|enkosi|sawubona|ngicel)\b/.test(lower)) return 'zu';
  // French markers
  if (/\b(bonjour|merci|s'il vous plaît|je|mon|ma|nous|vous|le |la |les |un |une )\b/.test(lower)) return 'fr';
  return 'en';
}
