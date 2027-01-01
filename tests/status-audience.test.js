import test from 'node:test';
import assert from 'node:assert/strict';
import { createStatusAudienceTracker, resolveCurrentStatusAudience } from '../src/status-audience.js';

const OWNER = '256700000001@s.whatsapp.net';
const OTHER = '256700000002@s.whatsapp.net';
const LID = '100000000001@lid';

test('Status audience remains blocked until privacy and a verified complete contact sync exist', () => {
  const tracker = createStatusAudienceTracker({ resolveAudience: () => [OWNER, OTHER] });
  assert.equal(tracker.resolve(OWNER).reason, 'status_privacy_not_synced');
  tracker.recordPrivacy({ mode: 0, customLists: [] }, 1000);
  tracker.recordContacts([{ id: OWNER }, { id: OTHER }]);
  assert.equal(tracker.resolve(OWNER).reason, 'contacts_not_verified_complete');
  assert.equal(tracker.markContactsComplete(), false);
  assert.equal(tracker.resolve(OWNER).ready, false);
});

test('only a verified full-contact sync unlocks audience resolution', () => {
  let receivedOptions;
  const tracker = createStatusAudienceTracker({
    resolveAudience: (_privacy, options) => {
      receivedOptions = options;
      return [OWNER, OTHER, OWNER];
    }
  });
  tracker.recordPrivacy({ mode: 0, customLists: [] }, 2000);
  tracker.recordContacts([{ id: OWNER }, { id: OTHER }]);
  tracker.recordMapping({ lid: LID, pn: OWNER });
  assert.equal(tracker.markContactsComplete({ verified: true, source: 'verified_full_contact_sync' }), true);
  const result = tracker.resolve(OWNER);
  assert.equal(result.ready, true);
  assert.equal(result.ownerIncluded, true);
  assert.deepEqual(result.audience, [OWNER, OTHER]);
  assert.equal(receivedOptions.isCurrent, true);
  assert.equal(receivedOptions.contactsComplete, true);
  assert.deepEqual(receivedOptions.mappings, [{ lid: LID, pn: OWNER }]);
});

test('publishing is blocked when the owner is excluded from the resolved audience', () => {
  const tracker = createStatusAudienceTracker({ resolveAudience: () => [OTHER] });
  tracker.recordPrivacy({ mode: 0 }, 3000);
  tracker.recordContacts([{ id: OWNER }, { id: OTHER }]);
  tracker.markContactsComplete({ verified: true, source: 'verified_full_contact_sync' });
  const result = tracker.resolve(OWNER);
  assert.equal(result.ready, false);
  assert.equal(result.reason, 'owner_not_in_status_audience');
});

test('contact changes invalidate the prior completeness proof', () => {
  const tracker = createStatusAudienceTracker({ resolveAudience: () => [OWNER] });
  tracker.recordPrivacy({ mode: 0 }, 4000);
  tracker.recordContacts([{ id: OWNER }]);
  tracker.markContactsComplete({ verified: true, source: 'verified_full_contact_sync' });
  assert.equal(tracker.resolve(OWNER).ready, true);
  tracker.invalidate('contacts_sync_requested');
  assert.equal(tracker.resolve(OWNER).reason, 'contacts_sync_requested');
});

test('invalid and ambiguous JIDs are not added to the contact or mapping set', () => {
  const tracker = createStatusAudienceTracker({ resolveAudience: () => [OWNER] });
  tracker.recordContacts([{ id: '120363000000000000@g.us' }, { id: 'not-a-jid' }]);
  assert.equal(tracker.recordMapping({ lid: LID, pn: '120363000000000000@g.us' }), false);
  assert.equal(tracker.getDiagnostics().contactCount, 0);
  assert.equal(tracker.getDiagnostics().mappingCount, 0);
});

test('Baileys string enum mode CONTACTS resolves the current saved-contact audience', () => {
  const result = resolveCurrentStatusAudience(
    { mode: 'CONTACTS', userJid: [], customLists: [] },
    {
      isCurrent: true,
      contactsComplete: true,
      contacts: [OTHER],
      mappings: [{ lid: LID, pn: OTHER }]
    }
  );
  assert.deepEqual(result, [LID]);
});
