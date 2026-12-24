import {
  addEvidence, addSignature, addTransfer, createJobCard, customerApprovalsComplete, editWork,
  evidenceImage, normalizeJobCard, portalReceipt, readyToClose, receiptDigest, recordOdo,
  reviseJobCard, signPickup, summarizeJobCard,
} from '../src/job-cards.js';

const png = `data:image/png;base64,${Buffer.from('synthetic-signature').toString('base64')}`;
const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/SuoAAAAASUVORK5CYII=';

describe('call-out job card domain', () => {
  const started = () => ({ ...createJobCard('DEMO-TEST', 'Engineer Example', '2026-12-17T06:00:00.000Z'), schemaVersion: 1 });
  test('accepts bounded synthetic site evidence and records the actor and caption', () => {
    const card = addEvidence(started(), { dataUrl: `data:image/png;base64,${Buffer.from('synthetic photo').toString('base64')}`, caption: 'Router replaced' }, 'Engineer Example');
    expect(card.evidence[0]).toMatchObject({ mime: 'image/png', caption: 'Router replaced', by: 'Engineer Example' });
    expect(card.history.at(-1).action).toBe('site-evidence-added');
  });
  test('rejects unsupported and oversized site evidence', () => {
    expect(() => addEvidence(started(), { dataUrl: 'data:text/plain;base64,aGVsbG8=' }, 'A')).toThrow('PNG or JPEG');
    expect(() => addEvidence(started(), { dataUrl: `data:image/jpeg;base64,${Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64')}` }, 'A')).toThrow('under 5 MB');
  });
  test('requires ordered stages and non-decreasing ODO readings', () => {
    let card = started();
    expect(() => recordOdo(card, 'arriveSite', 15, 'A', '2026-12-17T07:00:00Z')).toThrow('Record departOffice first');
    card = recordOdo(card, 'departOffice', 10, 'A', '2026-12-17T06:00:00Z');
    expect(() => recordOdo(card, 'arriveSite', 9, 'A', '2026-12-17T07:00:00Z')).toThrow('greater than or equal');
    card = recordOdo(card, 'arriveSite', 20, 'A', '2026-12-17T07:00:00Z');
    card = recordOdo(card, 'departSite', 23, 'A', '2026-12-17T08:00:00Z');
    card = recordOdo(card, 'arriveOffice', 35, 'A', '2026-12-17T09:00:00Z');
    expect(summarizeJobCard(card)).toMatchObject({ totalKm: 25, travelMinutes: 120, timeOnSiteMinutes: 60 });
  });
  test('validates and audits asset transfers', () => {
    expect(() => addTransfer(started(), { assetTag: 'SYN-01', description: 'Laptop', condition: 'working', from: 'office', to: 'office', quantity: 1 }, 'A')).toThrow('different valid');
    const card = addTransfer(started(), { assetTag: 'SYN-42', serial: 'SYN-SN-42', description: 'Test laptop', from: 'office', to: 'customer site', condition: 'working', quantity: 1 }, 'Engineer Example', '2026-12-17T06:05:00Z');
    expect(card.transfers[0].assetTag).toBe('SYN-42');
    expect(card.history.at(-1).action).toBe('asset-transfer');
  });
  test('records work and rejects invalid time', () => {
    expect(() => editWork(started(), { timeOnSiteMinutes: -2 }, 'A')).toThrow('non-negative');
    expect(editWork(started(), { workDone: 'Replaced cable', partsUsed: 'HDMI cable', timeOnSiteMinutes: 30 }, 'A').workDone).toBe('Replaced cable');
  });
  test('locks after both signatures and creates an auditable unlocked revision', () => {
    let card = started();
    card = recordOdo(card, 'departOffice', 10, 'Engineer Example');
    card = recordOdo(card, 'arriveSite', 20, 'Engineer Example');
    card = recordOdo(card, 'departSite', 21, 'Engineer Example');
    card = recordOdo(card, 'arriveOffice', 31, 'Engineer Example');
    card = editWork(card, { workDone: 'Completed synthetic repair', timeOnSiteMinutes: 20 }, 'Engineer Example');
    expect(() => addSignature(card, 'customer', { printedName: 'Customer Example', pngDataUrl: 'bad', acceptance: 'accepted' }, 'A')).toThrow('PNG signature');
    card = addSignature(card, 'customer', { printedName: 'Customer Example', pngDataUrl: png, acceptance: 'accepted with remarks', remarks: 'Synthetic note' }, 'Engineer Example');
    expect(card.status).toBe('in-progress');
    card = addSignature(card, 'engineer', { printedName: 'Engineer Example', pngDataUrl: png }, 'Engineer Example');
    expect(card.status).toBe('complete');
    expect(summarizeJobCard(card).signed).toBe(true);
    expect(() => editWork(card, { workDone: 'Changed' }, 'A')).toThrow('locked');
    const revision = reviseJobCard(card, 'Supervisor Example');
    expect(revision).toMatchObject({ revision: 2, status: 'in-progress', revisedFrom: 1 });
    expect(revision.signatures).toEqual({ customer: null, engineer: null });
    expect(revision.history.at(-1).action).toBe('revision-created');
  });

  test('normalizes malformed and legacy records with safe defaults', () => {
    expect(normalizeJobCard(null, 'DEMO-1')).toBeNull();
    expect(normalizeJobCard([], 'DEMO-1')).toBeNull();
    expect(normalizeJobCard({ revision: 0, signatures: { customer: {}, engineer: {} } }, 'DEMO-1')).toMatchObject({
      schemaVersion: 1, issueKey: 'DEMO-1', revision: 1, status: 'complete', callout: true,
      engineer: 'Unassigned engineer', stages: {}, transfers: [], evidence: [], history: [],
    });
  });

  test('requires unique, ordered photo-backed odometer records for current cards', () => {
    const card = createJobCard('DEMO-2', 'Engineer Example');
    expect(() => recordOdo(card, 'unknown', 10, 'A')).toThrow('Unknown call-out stage');
    expect(() => recordOdo(card, 'departOffice', 10, 'A')).toThrow('photo is required');
    const first = recordOdo(card, 'departOffice', 10, 'A', '2026-12-17T06:00:00Z', { sha256: 'hash-1' });
    expect(() => recordOdo(first, 'departOffice', 10, 'A', '2026-12-17T06:00:00Z', { sha256: 'hash-2' })).toThrow('already recorded');
    expect(() => recordOdo(first, 'arriveSite', '1.25', 'A', '2026-12-17T07:00:00Z', { sha256: 'hash-2' })).toThrow('one decimal place');
    expect(() => recordOdo(first, 'arriveSite', 20, 'A', '2026-12-17T07:00:00Z', { sha256: 'hash-1' })).toThrow('different odometer photo');
    expect(recordOdo(first, 'arriveSite', 20, 'A', '2026-12-17T07:00:00Z', { sha256: 'hash-2' }).stages.arriveSite.odo).toBe(20);
  });

  test('locks asset manifests after departure and rejects duplicate or invalid custody lines', () => {
    const card = createJobCard('DEMO-3', 'Engineer Example');
    const item = { assetTag: 'DEMO-42', serial: 'SN-DEMO-42', description: 'Test laptop', from: 'office', to: 'customer site', condition: 'working', quantity: 1 };
    const withAsset = addTransfer(card, item, 'Engineer Example');
    expect(() => addTransfer(withAsset, { ...item, assetTag: 'demo-42' }, 'Engineer Example')).toThrow('already on the card');
    expect(() => addTransfer(withAsset, { ...item, quantity: 2 }, 'Engineer Example')).toThrow('one uniquely identified');
    expect(() => addTransfer(withAsset, { ...item, from: 'office', to: 'engineer vehicle' }, 'Engineer Example')).toThrow('office-to-customer');
    expect(() => recordOdo(withAsset, 'departOffice', 10, 'Engineer Example', '2026-12-17T06:00:00Z', { sha256: 'odo-1' })).toThrow('Sign for asset pickup');
    const departed = { ...withAsset, stages: { departOffice: { odo: 10 } } };
    expect(() => addTransfer(departed, { ...item, assetTag: 'DEMO-43' }, 'Engineer Example')).toThrow('locked after pickup');
  });

  test('validates image bytes and creates stable receipt digests', () => {
    expect(() => evidenceImage('data:image/png;base64,not-an-image')).toThrow('valid PNG or JPEG');
    const image = evidenceImage(validPng);
    expect(image).toMatchObject({ mime: 'image/png', suffix: 'png' });
    expect(image.sha256).toHaveLength(64);
    expect(receiptDigest(createJobCard('DEMO-4', 'Engineer Example'))).toHaveLength(64);
    expect(receiptDigest({ issueKey: 'A', revision: 1, workDone: 'one', partsUsed: '', transfers: [] }))
      .not.toBe(receiptDigest({ issueKey: 'A', revision: 1, workDone: 'two', partsUsed: '', transfers: [] }));
  });

  test('requires a signed asset pickup before travel and exposes only completed portal receipts', () => {
    const item = { assetTag: 'DEMO-52', serial: 'SN-DEMO-52', description: 'Test laptop', from: 'office', to: 'customer site', condition: 'working', quantity: 1 };
    const card = addTransfer(createJobCard('DEMO-5', 'Engineer Example'), item, 'Engineer Example');
    expect(portalReceipt(card)).toBeNull();
    expect(() => signPickup(createJobCard('DEMO-6', 'Engineer Example'), { printedName: 'Engineer Example', pngDataUrl: validPng }, 'A')).toThrow('asset list');
    const pickedUp = signPickup(card, { printedName: 'Engineer Example', pngDataUrl: validPng }, 'A', '2026-12-17T06:00:00Z');
    expect(pickedUp.transferStatus).toBe('in-transit-register-unverified');
    expect(() => signPickup(pickedUp, { printedName: 'Engineer Example', pngDataUrl: validPng }, 'A')).toThrow('asset list');
    const arrived = { ...pickedUp, stages: { arriveSite: { odo: 20 } }, workDone: 'Synthetic repair', partsUsed: '' };
    expect(portalReceipt(arrived)).toMatchObject({ issueKey: 'DEMO-5', workDone: 'Synthetic repair', assets: [{ assetTag: 'DEMO-52' }] });
  });

  test('enforces current approval and register checks before engineer sign-off', () => {
    const card = { ...createJobCard('DEMO-7', 'Engineer Example'), schemaVersion: 3, workDone: 'Synthetic repair', stages: {
      departOffice: { photo: { attachmentId: 'one' } }, arriveSite: { photo: { attachmentId: 'two' } },
      departSite: { photo: { attachmentId: 'three' } }, arriveOffice: { photo: { attachmentId: 'four' } },
    }, transfers: [{ assetTag: 'DEMO-72' }] };
    expect(customerApprovalsComplete(card)).toBe(false);
    expect(() => addSignature(card, 'customer', { printedName: 'Customer Example', pngDataUrl: png, acceptance: 'accepted' }, 'A')).toThrow('approval link');
    expect(() => addSignature(card, 'engineer', { printedName: 'Engineer Example', pngDataUrl: png }, 'A')).toThrow('customer approval');
    const approved = { ...card, approvalResults: { mileage: { decision: 'approve' }, assets: { decision: 'approve' } } };
    expect(customerApprovalsComplete(approved)).toBe(true);
    expect(readyToClose(approved)).toBe(false);
    const registered = { ...approved, transferStatus: 'registered', registerReceipt: { confirmed: true } };
    expect(readyToClose(registered)).toBe(false);
    expect(addSignature(registered, 'engineer', { printedName: 'Engineer Example', pngDataUrl: png }, 'A').status).toBe('complete');
  });
});
