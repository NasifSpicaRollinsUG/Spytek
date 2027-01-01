import test from 'node:test';
import assert from 'node:assert/strict';
import { createStatusAudienceTracker, resolveCurrentStatusAudience } from './status-audience.js';

const first = '256700000001@s.whatsapp.net';
const second = '256700000002@s.whatsapp.net';
const lid = '1234567890@lid';

test('blocks until a deliberate complete Baileys contact snapshot finishes', () => {
  const tracker = createStatusAudienceTracker({
    resolveAudience: (_privacy, context) => context.contacts
  });
  tracker.recordPrivacy({ mode: 'all' });
  tracker.recordContacts([{ id: first }]);

  assert.equal(tracker.resolve([]).ready, false);
  assert.equal(tracker.completeFullContactSync(), false);

  tracker.beginFullContactSync();
  tracker.recordContacts([{ id: first }, { id: second }]);
  assert.equal(tracker.completeFullContactSync(), true);

  const result = tracker.resolve([]);
  assert.equal(result.ready, true);
  assert.deepEqual(result.audience, [first, second]);
  assert.equal(result.ownerIncluded, false);
});

test('uses updated privacy settings and resolves only the requested audience', () => {
  const tracker = createStatusAudienceTracker({
    resolveAudience: (privacy, context) => context.contacts.filter((jid) => !privacy.excluded.includes(jid))
  });
  tracker.recordPrivacy({ mode: 'contacts_except', excluded: [second] });
  tracker.beginFullContactSync();
  tracker.recordContacts([{ id: first }, { id: second }]);
  tracker.completeFullContactSync();

  let result = tracker.resolve([]);
  assert.deepEqual(result.audience, [first]);

  tracker.recordPrivacy({ mode: 'only_share_with', excluded: [], customLists: [] });
  result = tracker.resolve([]);
  assert.deepEqual(result.audience, [first, second]);
});

test('owner is privately mentionable without being re-added to the privacy-selected contact audience', () => {
  const friendLid = 'friend-account@lid';
  const ownerLid = 'owner-account@lid';
  const tracker = createStatusAudienceTracker({
    resolveAudience: (_privacy, context) => context.contacts
  });
  tracker.recordPrivacy({ mode: 'all' });
  tracker.beginFullContactSync();
  tracker.recordContacts([{ id: ownerLid }, { id: friendLid }]);
  tracker.recordMapping({ lid: ownerLid, pn: first });
  tracker.recordMapping({ lid: friendLid, pn: second });
  tracker.completeFullContactSync();

  const result = tracker.resolve([first]);
  assert.equal(result.ready, true);
  assert.deepEqual(result.audience, [friendLid]);
  assert.equal(result.ownerIncluded, false);
  assert.equal(result.ownerMentionJid, ownerLid);
});

test('a deleted saved contact invalidates the snapshot until the next full sync', () => {
  const tracker = createStatusAudienceTracker({
    resolveAudience: (_privacy, context) => context.contacts
  });
  tracker.recordPrivacy({ mode: 'all' });
  tracker.beginFullContactSync();
  tracker.recordContacts([{ id: first }, { id: second }]);
  tracker.completeFullContactSync();

  tracker.recordContactUpdates([{ id: second, name: undefined, notify: undefined }]);
  const result = tracker.resolve([]);
  assert.equal(result.ready, false);
  assert.equal(result.reason, 'contact_removed_refresh_required');
  assert.equal(tracker.getDiagnostics().contactsComplete, false);
});

test('does not accept invalid or incomplete LID mappings', () => {
  const tracker = createStatusAudienceTracker({ resolveAudience: (_privacy, context) => context.contacts });
  assert.equal(tracker.recordMapping({ lid: 'not-a-lid', pn: first }), false);
  assert.equal(tracker.recordMapping({ lid, pn: 'not-a-phone-jid' }), false);
});


test('uses Baileys real resolver for My contacts and My contacts except', () => {
  const contactPn = '256700000001@s.whatsapp.net';
  const contactLid = 'contact-one@lid';
  const excludedPn = '256700000002@s.whatsapp.net';
  const excludedLid = 'contact-two@lid';
  const ownerPn = '256700000099@s.whatsapp.net';
  const ownerLid = 'owner-account@lid';
  const tracker = createStatusAudienceTracker({ resolveAudience: resolveCurrentStatusAudience });

  tracker.recordPrivacy({ mode: 2, userJid: [], customLists: [] }); // CONTACTS
  tracker.beginFullContactSync();
  tracker.recordContacts([
    { id: contactPn, lid: contactLid, phoneNumber: contactPn },
    { id: excludedPn, lid: excludedLid, phoneNumber: excludedPn },
    { id: ownerPn, lid: ownerLid, phoneNumber: ownerPn }
  ]);
  tracker.recordMapping({ lid: contactLid, pn: contactPn });
  tracker.recordMapping({ lid: excludedLid, pn: excludedPn });
  tracker.recordMapping({ lid: ownerLid, pn: ownerPn });
  tracker.completeFullContactSync();

  const contactsResult = tracker.resolve([ownerPn, ownerLid]);
  assert.equal(contactsResult.ready, true);
  assert.deepEqual(new Set(contactsResult.audience), new Set([contactLid, excludedLid]));
  assert.equal(contactsResult.audience.includes(ownerLid), false);
  assert.equal(contactsResult.ownerMentionJid, ownerLid);

  tracker.recordPrivacy({ mode: 1, userJid: [excludedPn], customLists: [] }); // DENY_LIST
  const exceptResult = tracker.resolve([ownerPn, ownerLid]);
  assert.equal(exceptResult.ready, true);
  assert.deepEqual(exceptResult.audience, [contactLid]);
});

test('identity mappings cannot add a non-contact to My contacts', () => {
  const savedPn = '256700000011@s.whatsapp.net';
  const savedLid = 'saved-contact@lid';
  const chatOnlyPn = '256700000022@s.whatsapp.net';
  const chatOnlyLid = 'chat-only-person@lid';
  const tracker = createStatusAudienceTracker({ resolveAudience: resolveCurrentStatusAudience });

  tracker.recordPrivacy({ mode: 2, userJid: [], customLists: [] });
  tracker.beginFullContactSync();
  tracker.recordContacts([{ id: savedPn, lid: savedLid, phoneNumber: savedPn }]);
  tracker.recordMapping({ lid: savedLid, pn: savedPn });
  // Baileys can learn mappings from chats. This is identity data, not a saved contact.
  tracker.recordMapping({ lid: chatOnlyLid, pn: chatOnlyPn });
  tracker.completeFullContactSync();

  const result = tracker.resolve([]);
  assert.equal(result.ready, true);
  assert.deepEqual(result.audience, [savedLid]);
  assert.equal(result.audience.includes(chatOnlyLid), false);
  assert.equal(result.contactCount, 1);
});
