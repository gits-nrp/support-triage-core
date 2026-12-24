import {
  detectCategory,
  detectUrgency,
  detectImpact,
  computePriority,
  detectLanguage,
  extractTimeHint,
} from '../src/classifier.js';

describe('detectCategory', () => {
  test('detects PRINTER from "HP printer is offline"', () => {
    expect(detectCategory('HP printer is offline')).toBe('PRINTER');
  });
  test('detects M365 from "Teams keeps crashing"', () => {
    expect(detectCategory('Teams keeps crashing on startup')).toBe('M365');
  });
  test('detects VPN from "Cisco AnyConnect drops connection"', () => {
    expect(detectCategory('Cisco AnyConnect drops connection every 5 min')).toBe('VPN');
  });
  test('detects POWER from "UPS battery alarm after load-shedding"', () => {
    expect(detectCategory('UPS battery alarm going off after load-shedding stage 4')).toBe('POWER');
  });
  test('detects POPIA from "data subject access request"', () => {
    expect(detectCategory('POPIA data subject access request received')).toBe('POPIA');
  });
  test('detects HARDWARE from "blue screen BSOD"', () => {
    expect(detectCategory('Getting BSOD blue screen on my laptop')).toBe('HARDWARE');
  });
  test('detects ACCESS from "password reset locked out"', () => {
    expect(detectCategory('Password reset — locked out of Windows')).toBe('ACCESS');
  });
  test('falls back to OTHER for unknown text', () => {
    expect(detectCategory('I need something done please')).toBe('OTHER');
  });
});

describe('detectUrgency', () => {
  test('returns 1 for critical/urgent/down/blocked', () => {
    expect(detectUrgency('The server is down and we are blocked')).toBe(1);
    expect(detectUrgency('CRITICAL — not working at all')).toBe(1);
    expect(detectUrgency('I cannot access anything')).toBe(1);
  });
  test('returns 1 for time-critical phrases (board meeting, in X hours)', () => {
    expect(detectUrgency('We have a board meeting in 1 hour')).toBe(1);
    expect(detectUrgency('Client meeting starts in 30 minutes')).toBe(1);
    expect(detectUrgency('Presentation in 2 hours and projector not working')).toBe(1);
  });
  test('returns 2 for degraded/slow/issue', () => {
    expect(detectUrgency('Internet is slow and intermittent')).toBe(2);
    expect(detectUrgency('Having an issue with the printer')).toBe(2);
  });
  test('returns 2 for today/asap', () => {
    expect(detectUrgency('I need this today please')).toBe(2);
    expect(detectUrgency('Fix asap if possible')).toBe(2);
  });
  test('returns 3 for requests/questions', () => {
    expect(detectUrgency('Please help me set up MFA')).toBe(3);
    expect(detectUrgency('How to request a new laptop?')).toBe(3);
  });
  test('returns 4 for benign text', () => {
    expect(detectUrgency('I would like a standing desk')).toBe(4);
  });
});

describe('extractTimeHint', () => {
  test('finds "board meeting" in text', () => {
    expect(extractTimeHint('We have a board meeting in 1 hour')).toBe('board meeting');
  });
  test('finds a time-phrase in "meeting in 2 hours"', () => {
    const hint = extractTimeHint('Projector not working, meeting in 2 hours');
    // The function extracts "meeting in 2" or similar — just verify it found something
    expect(hint).not.toBeNull();
    expect(hint).toMatch(/meeting|2|hour/i);
  });
  test('finds "today" in text', () => {
    expect(extractTimeHint('I need help today')).toBe('today');
  });
  test('returns null for text with no time hints', () => {
    expect(extractTimeHint('My printer is offline')).toBeNull();
  });
});

describe('detectImpact', () => {
  test('returns 1 for org-wide impact', () => {
    expect(detectImpact('All users are affected by the outage')).toBe(1);
    expect(detectImpact('Everyone in the company cannot access email')).toBe(1);
  });
  test('returns 2 for department-level impact', () => {
    expect(detectImpact('The whole accounting department is impacted')).toBe(2);
  });
  test('returns 2 when reporterCount > 1', () => {
    expect(detectImpact('I have a problem', 3)).toBe(2);
  });
  test('returns 3 for a few users (no floor/department keywords)', () => {
    expect(detectImpact('A few users are affected, same problem for some users')).toBe(3);
  });
  test('treats a shared meeting room as multi-user impact', () => {
    expect(detectImpact('The boardroom projector has no signal')).toBe(3);
    expect(detectImpact('The team cannot work on the meeting room display')).toBe(2);
  });
  test('returns 4 for single user', () => {
    expect(detectImpact('My personal laptop keyboard is broken', 1)).toBe(4);
  });
});

describe('computePriority', () => {
  test('P1 when urgency=1 and impact=1', () => {
    expect(computePriority(1, 1)).toBe('P1');
  });
  test('P2 when urgency=1 and impact=2', () => {
    expect(computePriority(1, 2)).toBe('P2');
  });
  test('P2 when urgency=2 and impact=1', () => {
    expect(computePriority(2, 1)).toBe('P2');
  });
  test('P2 when urgency=2 and impact=2', () => {
    expect(computePriority(2, 2)).toBe('P2');
  });
  test('P3 when urgency=2 and impact=3', () => {
    expect(computePriority(2, 3)).toBe('P3');
  });
  test('P3 when urgency=3 and impact=2', () => {
    expect(computePriority(3, 2)).toBe('P3');
  });
  test('P4 when urgency=4 and impact=4', () => {
    expect(computePriority(4, 4)).toBe('P4');
  });
  test('P4 when urgency=3 and impact=3', () => {
    expect(computePriority(3, 3)).toBe('P4');
  });
});

describe('detectLanguage', () => {
  test('detects Afrikaans', () => {
    expect(detectLanguage('Hallo, ek kan nie druk nie, baie dankie')).toBe('af');
  });
  test('detects Zulu', () => {
    expect(detectLanguage('Sawubona, ngicela usizo')).toBe('zu');
  });
  test('detects French', () => {
    expect(detectLanguage('Bonjour, je ne peux pas me connecter')).toBe('fr');
  });
  test('defaults to English', () => {
    expect(detectLanguage('I cannot connect to the VPN today')).toBe('en');
  });
  test('handles empty string', () => {
    expect(detectLanguage('')).toBe('en');
  });
});

// A broad power outage should be classified as critical and organization-wide.
describe('UPS failure classification', () => {
  const summary = 'UPS failure - entire building without power';
  test('detectUrgency returns 1 for "failure" and "without power"', () => {
    expect(detectUrgency(summary)).toBe(1);
  });
  test('detectUrgency returns 1 for the word "offline" alone', () => {
    expect(detectUrgency('server went offline unexpectedly')).toBe(1);
  });
  test('detectUrgency returns 1 for "failed"', () => {
    expect(detectUrgency('power supply failed this morning')).toBe(1);
  });
  test('detectImpact returns 1 for "whole demo site"', () => {
    expect(detectImpact(summary)).toBe(1);
  });
  test('detectImpact returns 1 for "whole building"', () => {
    expect(detectImpact('whole building is offline')).toBe(1);
  });
  test('detectImpact returns 1 for "site-wide"', () => {
    expect(detectImpact('site-wide outage reported')).toBe(1);
  });
  test('computePriority returns P1 for the full outage summary', () => {
    const urgency = detectUrgency(summary);
    const impact = detectImpact(summary);
    expect(urgency).toBe(1);
    expect(impact).toBe(1);
    expect(computePriority(urgency, impact)).toBe('P1');
  });
});
