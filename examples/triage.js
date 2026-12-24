import { detectCategory, detectImpact, detectUrgency, computePriority } from '../src/classifier.js';
import { rankEngineers } from '../src/routing.js';
import { businessDueAt } from '../src/sla-calendar.js';

const issue = 'The VPN is down for the whole office';
const category = detectCategory(issue);
const urgency = detectUrgency(issue);
const impact = detectImpact(issue, 24);

console.log({
  category,
  urgency,
  impact,
  priority: computePriority(urgency, impact),
  candidates: rankEngineers({
    alex: { displayName: 'Alex', skills: ['VPN'], available: true },
    sam: { displayName: 'Sam', skills: [], available: true, onCall: true },
  }, category, { alex: 2, sam: 0 }),
  dueAt: businessDueAt('2026-12-17T14:00:00Z', 120),
});
