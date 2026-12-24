import { createHash } from 'node:crypto';
const STAGES = ['departOffice', 'arriveSite', 'departSite', 'arriveOffice'];
const DESTINATIONS = new Set(['customer site', 'office', 'engineer vehicle']);

export function normalizeJobCard(card, issueKey) {
  if (!card || typeof card !== 'object' || Array.isArray(card)) return null;
  const signatures = {
    customer: card.signatures?.customer || null,
    engineer: card.signatures?.engineer || null,
  };
  const hasBothSignatures = Boolean(signatures.customer && signatures.engineer);
  const revision = Number.isInteger(card.revision) && card.revision > 0 ? card.revision : 1;
  return {
    ...card,
    schemaVersion: Number.isInteger(card.schemaVersion) ? card.schemaVersion : 1,
    issueKey: card.issueKey || issueKey,
    revision,
    status: card.status === 'complete' || ((card.schemaVersion ?? 1) < 2 && hasBothSignatures) ? 'complete' : 'in-progress',
    callout: card.callout ?? true,
    engineer: card.engineer || 'Unassigned engineer',
    stages: card.stages && typeof card.stages === 'object' ? card.stages : {},
    workDone: typeof card.workDone === 'string' ? card.workDone : '',
    partsUsed: typeof card.partsUsed === 'string' ? card.partsUsed : '',
    timeOnSiteMinutes: Number.isFinite(Number(card.timeOnSiteMinutes)) ? Number(card.timeOnSiteMinutes) : 0,
    transfers: Array.isArray(card.transfers) ? card.transfers : [],
    evidence: Array.isArray(card.evidence) ? card.evidence : [],
    signatures,
    history: Array.isArray(card.history) ? card.history : [],
  };
}

export function createJobCard(issueKey, engineer, now = new Date().toISOString()) {
  if (!issueKey) throw new Error('Issue key is required');
  return { schemaVersion: 2, issueKey, revision: 1, status: 'in-progress', callout: true,
    engineer: engineer || 'Unassigned engineer', startedAt: now, stages: {}, workDone: '', partsUsed: '',
    timeOnSiteMinutes: 0, transfers: [], signatures: { customer: null, engineer: null }, history: [{ action: 'callout-started', by: engineer || 'Unknown', at: now }] };
}

export function recordOdo(card, stage, reading, engineer, now = new Date().toISOString(), photo) {
  if (card.status === 'complete') throw new Error('Job card is locked; create a revision to edit');
  if (!STAGES.includes(stage)) throw new Error('Unknown call-out stage');
  const index = STAGES.indexOf(stage);
  if (card.schemaVersion >= 2) {
    if (card.stages[stage]) throw new Error('This stop is already recorded');
    if (!photo?.sha256) throw new Error('An odometer photo is required for this stop');
    if (Object.values(card.stages).some((item) => item.photo?.sha256 === photo.sha256)) throw new Error('Use a different odometer photo at each stop');
    if (!String(reading ?? '').trim() || !/^\d{1,7}(?:\.\d)?$/.test(String(reading).trim())) throw new Error('Enter kilometres with at most one decimal place');
    if (index === 0 && card.transfers.length && !card.pickup) throw new Error('Sign for asset pickup before leaving the office');
  }
  if (index && !card.stages[STAGES[index - 1]]) throw new Error(`Record ${STAGES[index - 1]} first`);
  const odo = Number(reading);
  if (!Number.isFinite(odo) || odo < 0) throw new Error('ODO must be a non-negative number of km');
  const previous = index ? Number(card.stages[STAGES[index - 1]].odo) : -Infinity;
  if (odo < previous) throw new Error('ODO must be greater than or equal to the previous reading');
  const updated = { ...card, stages: { ...card.stages, [stage]: { odo, at: now, engineer: engineer || 'Unknown', ...(photo ? { photo } : {}) } } };
  updated.history = [...card.history, { action: `odo-${stage}`, by: engineer || 'Unknown', at: now, details: `${odo} km` }];
  return updated;
}

export function addTransfer(card, transfer, actor, now = new Date().toISOString()) {
  if (card.status === 'complete') throw new Error('Job card is locked; create a revision to edit');
  if (!String(transfer?.description || '').trim()) throw new Error('Asset description is required');
  if (!String(transfer?.assetTag || transfer?.serial || '').trim()) throw new Error('Asset tag or serial is required');
  if (!String(transfer?.condition || '').trim()) throw new Error('Asset condition is required');
  if (!DESTINATIONS.has(transfer?.from) || !DESTINATIONS.has(transfer?.to) || transfer.from === transfer.to) throw new Error('Choose different valid from and to locations');
  if (card.schemaVersion >= 2) {
    if (card.pickup || card.stages.departOffice) throw new Error('The asset list is locked after pickup or office departure');
    if (transfer.from !== 'office' || transfer.to !== 'customer site') throw new Error('This custody flow supports office-to-customer transfers only');
    if (Number(transfer.quantity) !== 1) throw new Error('Add one uniquely identified asset per line');
    const normalize = (value) => String(value || '').trim().toUpperCase();
    const identifiers = [normalize(transfer.assetTag), normalize(transfer.serial)].filter(Boolean);
    if (card.transfers.some((item) => [normalize(item.assetTag), normalize(item.serial)].some((id) => id && identifiers.includes(id)))) throw new Error('This serial or tag is already on the card');
  }
  const quantity = Number(transfer.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Quantity must be a positive whole number');
  const item = { assetTag: String(transfer.assetTag || '').trim(), serial: String(transfer.serial || '').trim(), description: String(transfer.description).trim(), from: transfer.from, to: transfer.to, condition: String(transfer.condition || 'not recorded').trim(), quantity, at: now, by: actor || 'Unknown' };
  return { ...card, transfers: [...card.transfers, item], history: [...card.history, { action: 'asset-transfer', by: actor || 'Unknown', at: now, details: `${item.description}: ${item.from} → ${item.to} ×${quantity}` }] };
}

export function addEvidence(card, evidence, actor, now = new Date().toISOString()) {
  if (card.status === 'complete') throw new Error('Job card is locked; create a revision to edit');
  const match = String(evidence?.dataUrl || '').match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error('Attach a PNG or JPEG image');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new Error('Evidence image must be under 5 MB');
  const item = { name: String(evidence.name || 'site-evidence').replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 80), mime: `image/${match[1]}`, caption: String(evidence.caption || '').trim().slice(0, 240), addedAt: now, by: actor || 'Unknown' };
  return { ...card, evidence: [...(card.evidence || []), item], history: [...card.history, { action: 'site-evidence-added', by: actor || 'Unknown', at: now, details: item.caption || item.name }] };
}

export function editWork(card, work, actor, now = new Date().toISOString()) {
  if (card.status === 'complete') throw new Error('Job card is locked; create a revision to edit');
  if (card.schemaVersion >= 2 && card.signatures.customer) throw new Error('Customer-signed work cannot be edited');
  const minutes = Number(work.timeOnSiteMinutes || 0);
  if (!Number.isFinite(minutes) || minutes < 0) throw new Error('Time on site must be a non-negative number of minutes');
  return { ...card, workDone: String(work.workDone || '').trim(), partsUsed: String(work.partsUsed || '').trim(), timeOnSiteMinutes: minutes,
    history: [...card.history, { action: 'work-details-updated', by: actor || 'Unknown', at: now }] };
}

export function addSignature(card, kind, signature, actor, now = new Date().toISOString()) {
  if (!['customer', 'engineer'].includes(kind)) throw new Error('Unknown signer');
  if (card.status === 'complete') throw new Error('Job card is locked; create a revision to edit');
  if (!String(signature?.printedName || '').trim()) throw new Error('Printed name is required');
  if (!card.workDone.trim()) throw new Error('Record work done before sign-off');
  if (card.schemaVersion >= 2) {
    if (card.signatures[kind]) throw new Error('This role has already signed');
    if (kind === 'customer' && !card.stages.arriveSite) throw new Error('The engineer must record arrival first');
    if (card.schemaVersion >= 3 && kind === 'customer') throw new Error('Customers respond through the approval link');
    if (kind === 'engineer' && card.schemaVersion < 3 && !card.signatures.customer) throw new Error('The requester must sign in the customer portal first');
    if (kind === 'engineer' && card.schemaVersion >= 3 && !customerApprovalsComplete(card)) throw new Error('Wait for customer approval of mileage and any asset receipt before final sign-off');
    if (kind === 'engineer' && card.schemaVersion >= 3 && card.transfers.length && !registerMoveConfirmed(card)) throw new Error('Wait for the asset register to confirm the move before final sign-off');
    if (kind === 'engineer' && STAGES.some((stage) => !card.stages[stage]?.photo?.attachmentId)) throw new Error('Record all four odometer photos before final engineer sign-off');
  } else if (STAGES.some((stage) => !card.stages[stage])) throw new Error('Record all four ODO stages before sign-off');
  const png = String(signature?.pngDataUrl || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(png)) throw new Error('Capture a PNG signature before signing');
  if (Buffer.from(png.split(',')[1], 'base64').length > 5 * 1024 * 1024) throw new Error('Signature image must be under 5 MB');
  if (kind === 'customer' && !['accepted', 'accepted with remarks', ...(card.schemaVersion >= 2 ? ['disputed'] : [])].includes(signature.acceptance)) throw new Error('Choose customer acceptance');
  if (card.schemaVersion >= 2 && kind === 'customer' && signature.acceptance === 'disputed' && !String(signature.remarks || '').trim()) throw new Error('Explain the discrepancy before signing');
  const signed = { accountId: actor, printedName: String(signature.printedName).trim().slice(0, 120), pngDataUrl: png, signedAt: now,
    acceptance: kind === 'customer' ? signature.acceptance : undefined, remarks: kind === 'customer' ? String(signature.remarks || '').trim().slice(0, 1000) : undefined };
  const next = { ...card, signatures: { ...card.signatures, [kind]: signed }, history: [...card.history, { action: `${kind}-signed`, by: actor || signed.printedName, at: now }] };
  if (card.schemaVersion >= 2 && kind === 'customer' && card.transfers.length) {
    next.transferStatus = signature.acceptance === 'disputed' ? 'disputed' : 'signed-register-pending';
  }
  if (readyToClose(next)) next.status = 'complete';
  return next;
}

export function reviseJobCard(card, actor, now = new Date().toISOString()) {
  return { ...card, revision: card.revision + 1, status: 'in-progress', signatures: { customer: null, engineer: null },
    ...(card.schemaVersion >= 2 ? { stages: {}, transfers: [], evidence: [], pickup: null, transferStatus: null, registerReceipt: null, approvalRequests: {}, previousApprovalRequests: [], approvalResults: {}, invalidatedApprovals: {} } : {}),
    revisedFrom: card.revision, revisedAt: now, history: [...card.history, { action: 'revision-created', by: actor || 'Unknown', at: now, details: `Revision ${card.revision + 1}` }] };
}

export function summarizeJobCard(card) {
  const values = STAGES.map((stage) => card.stages[stage]?.odo).filter(Number.isFinite);
  const elapsed = (from, to) => card.stages[from] && card.stages[to]
    ? Math.max(0, Date.parse(card.stages[to].at) - Date.parse(card.stages[from].at)) / 60000 : 0;
  const onSite = elapsed('arriveSite', 'departSite');
  const totalElapsed = elapsed('departOffice', 'arriveOffice');
  const km = (from, to) => card.stages[from] && card.stages[to]
    ? Math.round((card.stages[to].odo - card.stages[from].odo) * 10) / 10 : null;
  const legs = card.schemaVersion >= 2 ? { outboundKm: km('departOffice', 'arriveSite'), onSiteKm: km('arriveSite', 'departSite'), returnKm: km('departSite', 'arriveOffice') } : {};
  return { ...legs, totalKm: card.schemaVersion >= 2 ? km('departOffice', 'arriveOffice') : values.length > 1 ? values[values.length - 1] - values[0] : 0,
    travelMinutes: Math.max(0, totalElapsed - onSite),
    timeOnSiteMinutes: onSite || Number(card.timeOnSiteMinutes || 0), signed: Boolean(card.signatures.engineer && (card.schemaVersion >= 3 ? customerApprovalsComplete(card) : card.signatures.customer)) };
}


export function customerApprovalsComplete(card) {
  return card.approvalResults?.mileage?.decision === 'approve' && (!card.transfers.length || card.approvalResults?.assets?.decision === 'approve');
}

function registerMoveConfirmed(card) {
  return card.transferStatus === 'registered' && card.registerReceipt?.confirmed === true;
}

export function readyToClose(card) {
  if (card.schemaVersion >= 3) return Boolean(card.signatures.engineer && customerApprovalsComplete(card)
    && (!card.transfers.length || registerMoveConfirmed(card)));
  return Boolean(card.signatures.customer && card.signatures.engineer &&
    (card.schemaVersion < 2 || (
      card.signatures.customer.acceptance !== 'disputed' &&
      (!card.transfers.length || (card.transferStatus === 'registered' && card.registerReceipt?.confirmed === true))
    )));
}

export function evidenceImage(value, maxBytes = 3 * 1024 * 1024) {
  const match = String(value || '').match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match || match[2].length > Math.ceil(maxBytes / 3) * 4) throw new Error('A valid PNG or JPEG photo is required');
  const bytes = Buffer.from(match[2], 'base64');
  const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes.at(-2) === 255 && bytes.at(-1) === 217;
  if (bytes.length > maxBytes || bytes.length < 33 || (match[1] === 'png' ? !png : !jpeg)) throw new Error('The uploaded bytes are not a supported image or exceed the size limit');
  return { bytes, mime: `image/${match[1]}`, suffix: match[1] === 'png' ? 'png' : 'jpg', sha256: createHash('sha256').update(bytes).digest('hex') };
}

export function receiptDigest(card) {
  return createHash('sha256').update(JSON.stringify([card.issueKey, card.revision, card.workDone, card.partsUsed, card.transfers, card.pickup?.signedAt || null])).digest('hex');
}

export function signPickup(card, signature, accountId, now = new Date().toISOString()) {
  if (card.schemaVersion < 2 || card.status === 'complete' || card.pickup || card.stages.departOffice || !card.transfers.length) throw new Error('Record the asset list and sign pickup before leaving the office');
  if (!String(signature?.printedName || '').trim()) throw new Error('Printed name is required');
  const image = evidenceImage(signature.pngDataUrl, 48 * 1024);
  if (image.mime !== 'image/png') throw new Error('Capture a PNG signature before signing');
  return { ...card, pickup: { accountId, printedName: signature.printedName.trim(), signedAt: now, snapshot: receiptDigest(card), pngDataUrl: signature.pngDataUrl },
    transferStatus: 'in-transit-register-unverified',
    history: [...card.history, { action: 'engineer-accepted-custody', by: accountId, at: now }] };
}

export function portalReceipt(card) {
  if (!card || card.schemaVersion < 2 || !card.stages.arriveSite || !card.workDone.trim() || (card.transfers.length && !card.pickup)) return null;
  return {
    issueKey: card.issueKey, revision: card.revision, workDone: card.workDone, partsUsed: card.partsUsed,
    assets: card.transfers.map(({ assetTag, serial, description, condition }) => ({ assetTag, serial, description, condition })),
    receiptDigest: receiptDigest(card),
    signed: Boolean(card.signatures.customer), signedAt: card.signatures.customer?.signedAt || null,
    acceptance: card.signatures.customer?.acceptance || null,
  };
}

export { STAGES as JOBCARD_STAGES };
