# Support Triage Core

Small, deterministic JavaScript building blocks for service desk triage. This package is extracted from GITS Relay Triage and focuses on the reusable logic: text classification, workload-aware routing, and business-hours SLA calculations.

It makes no network calls and sends no ticket data anywhere. The classifier uses transparent keyword rules; it is not an AI model and should be reviewed and tuned for the language and policies of the service desk that uses it.

## Included

- **Classification:** category, urgency, impact, priority, language, and time hints.
- **Routing:** rank available staff by skill fit, on-call status, and current load.
- **SLA calendar:** count business minutes and calculate due times with configurable work hours and South African public holidays.
- **Field-service job cards:** validate work logs, mileage stages, image evidence, asset custody, signatures, and auditable revisions.
- **Tests:** deterministic synthetic examples for all included modules.

The current baseline has 62 passing tests and 99.48% line coverage across the four modules. See [design notes](docs/design.md) for the boundaries and assumptions.

The code is framework independent. The original Relay Triage application integrates with Jira Service Management; this package has no Forge, Jira, messaging, customer, or production configuration. The job-card module accepts names and signature images as input, so a host application must protect any real user data it passes to or stores from it.

## Quick start

```js
import { detectCategory, detectUrgency, computePriority } from './src/classifier.js';
import { rankEngineers } from './src/routing.js';
import { businessDueAt } from './src/sla-calendar.js';
import { createJobCard, addTransfer } from './src/job-cards.js';

const category = detectCategory('The VPN is down for the whole office');
const urgency = detectUrgency('The VPN is down for the whole office');
const priority = computePriority(urgency, 1);

const assignees = rankEngineers({
  alex: { displayName: 'Alex', skills: ['VPN'], available: true },
  sam: { displayName: 'Sam', skills: [], available: true, onCall: true },
}, category, { alex: 2, sam: 0 });

const dueAt = businessDueAt('2026-12-17T14:00:00Z', 120);
const job = addTransfer(createJobCard('DEMO-1', 'Alex'), {
  assetTag: 'DEMO-42', description: 'Test laptop', from: 'office',
  to: 'customer site', condition: 'working', quantity: 1,
}, 'Alex');
```

## Run the tests

Requires Node.js 20 or newer.

```sh
npm install
npm test
npm run test:coverage
```

## Configuration notes

`businessMinutesBetween` and `businessDueAt` accept a configuration object with `startMinute`, `endMinute`, `workdays`, and `holidays`. The defaults use Johannesburg business hours and South African public holidays. Check your own service targets, daylight-saving assumptions, and local holiday rules before using these results for customer commitments.

Routing returns ranked candidates, not an assignment decision. A human or the host application remains responsible for access, fairness, and the final assignment. Job-card state transitions validate application data; the host must still enforce identity, authorization, storage, and customer consent.

## Origin and license

This is a focused, framework-independent extraction from GITS Relay Triage. The original project is a Jira Service Management app. Production integrations, tenant configuration, screenshots, recordings, customer records, credentials, and deployment history are not part of this repository.

Released under the MIT License. See [LICENSE](LICENSE).
