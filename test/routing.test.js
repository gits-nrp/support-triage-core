import { rankEngineers, summarizeDispatch } from '../src/routing.js';

const profiles = {
  printer: { displayName: 'Engineer Printer', skills: ['PRINTER'], available: true, onCall: false },
  general: { displayName: 'Engineer General', skills: [], available: true, onCall: true },
  offline: { displayName: 'Engineer Offline', skills: ['PRINTER'], available: false, onCall: true },
  other: { displayName: 'Engineer Network', skills: ['NETWORK'], available: true },
};

test('ranks by skill fit, on-call status, and open ticket load while excluding unavailable or mismatched staff', () => {
  expect(rankEngineers(profiles, 'PRINTER', { printer: 5, general: 0 }).map((engineer) => engineer.accountId)).toEqual(['printer', 'general']);
});

test('builds an on-call dispatch roster with load and skill summaries', () => {
  expect(summarizeDispatch(profiles, { general: 2 })).toEqual(expect.arrayContaining([
    expect.objectContaining({ accountId: 'general', onCall: true, openTicketCount: 2 }),
    expect.objectContaining({ accountId: 'printer', skills: ['PRINTER'], available: true }),
  ]));
});
