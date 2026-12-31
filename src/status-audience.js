/**
 * Live WhatsApp Status audience snapshot.
 *
 * Contacts are rebuilt from Baileys' critical_unblock_low app-state snapshot.
 * Status privacy is persisted separately because Baileys does not persist the
 * settings.update value for the application. Recipient JIDs are never stored
 * by this module outside the active process.
 */
const normalizeJid = (value) => String(value || '')
  .trim()
  .toLowerCase()
  .replace(/:[0-9]+(?=@)/, '');

const isUserJid = (value) => {
  const jid = normalizeJid(value);
  return /^[0-9]+(?::[0-9]+)?@s\.whatsapp\.net$/.test(jid)
    || /^[a-z0-9_.-]+@lid$/i.test(jid);
};

const cloneJson = (value) => JSON.parse(JSON.stringify(value));

export function createStatusAudienceTracker({ resolveAudience } = {}) {
  let statusPrivacy = null;
  let privacyUpdatedAt = null;
  let contactsComplete = false;
  let contactSnapshotInProgress = false;
  let invalidationReason = 'awaiting_initial_sync';
  let revision = 0;
  const contacts = new Map();
  const mappings = new Map();

  const addContact = (contact) => {
    if (!contact || typeof contact !== 'object') return;
    for (const candidate of [contact.id, contact.lid, contact.phoneNumber]) {
      const jid = normalizeJid(candidate);
      if (isUserJid(jid)) contacts.set(jid, jid);
    }
  };

  const removeContact = (contact) => {
    const removed = [contact?.id, contact?.lid, contact?.phoneNumber]
      .map(normalizeJid)
      .filter(isUserJid);
    for (const jid of removed) contacts.delete(jid);

    // A deleted identity must not remain reachable through an old LID/PN pair.
    for (const [lid, mapping] of mappings) {
      if (removed.includes(lid) || removed.includes(normalizeJid(mapping.pn))) {
        mappings.delete(lid);
        contacts.delete(lid);
        contacts.delete(normalizeJid(mapping.pn));
      }
    }
    revision += 1;
    contactsComplete = false;
    invalidationReason = 'contact_removed_refresh_required';
  };

  return {
    recordPrivacy(value, now = Date.now()) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        statusPrivacy = null;
        privacyUpdatedAt = null;
        revision += 1;
        invalidationReason = 'invalid_status_privacy_snapshot';
        return false;
      }
      statusPrivacy = cloneJson(value);
      privacyUpdatedAt = new Date(now).toISOString();
      revision += 1;
      return true;
    },

    getStoredPrivacy() {
      return statusPrivacy ? cloneJson(statusPrivacy) : null;
    },

    recordContacts(items) {
      if (!Array.isArray(items)) return;
      for (const item of items) addContact(item);
      if (items.length) revision += 1;
    },

    recordContactUpdates(items) {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        // Baileys 7.3.0+ signals a deleted saved contact with both fields
        // explicitly undefined. Metadata-only updates do not change membership.
        const deleted = item
          && Object.hasOwn(item, 'name')
          && item.name === undefined
          && Object.hasOwn(item, 'notify')
          && item.notify === undefined;
        if (deleted) removeContact(item);
        else addContact(item);
      }
      if (items.length) revision += 1;
    },

    recordMapping(mapping) {
      const lid = normalizeJid(mapping?.lid);
      const pn = normalizeJid(mapping?.pn);
      if (!isUserJid(lid) || !lid.endsWith('@lid')
        || !isUserJid(pn) || !pn.endsWith('@s.whatsapp.net')) return false;

      const previous = mappings.get(lid);
      if (previous && normalizeJid(previous.pn) !== pn) {
        contactsComplete = false;
        invalidationReason = 'lid_mapping_changed_refresh_required';
        contacts.delete(normalizeJid(previous.pn));
      }
      // Mappings are identity aliases, not proof that either person is in
      // the saved address book. Never add them to the contact audience.
      mappings.set(lid, { lid, pn });
      revision += 1;
      return true;
    },

    beginFullContactSync() {
      contacts.clear();
      mappings.clear();
      contactsComplete = false;
      contactSnapshotInProgress = true;
      invalidationReason = 'contacts_sync_in_progress';
      revision += 1;
      return true;
    },

    completeFullContactSync() {
      if (!contactSnapshotInProgress) return false;
      contactSnapshotInProgress = false;
      contactsComplete = true;
      invalidationReason = null;
      revision += 1;
      return true;
    },

    abortFullContactSync(reason = 'contacts_sync_failed') {
      contactSnapshotInProgress = false;
      contactsComplete = false;
      invalidationReason = String(reason).slice(0, 100);
      revision += 1;
    },

    invalidate(reason = 'contact_state_changed') {
      contactsComplete = false;
      invalidationReason = String(reason).slice(0, 100);
      revision += 1;
    },

    resolve(ownerJids = []) {
      if (!statusPrivacy || !privacyUpdatedAt) {
        return { ready: false, reason: 'status_privacy_not_synced', audience: [], ownerIncluded: false, revision };
      }
      if (!contactsComplete || contactSnapshotInProgress) {
        return { ready: false, reason: invalidationReason || 'contacts_not_verified_complete', audience: [], ownerIncluded: false, revision };
      }
      if (typeof resolveAudience !== 'function') {
        return { ready: false, reason: 'baileys_audience_resolver_unavailable', audience: [], ownerIncluded: false, revision };
      }

      try {
        const ownerCandidates = new Set(
          (Array.isArray(ownerJids) ? ownerJids : [ownerJids])
            .map(normalizeJid)
            .filter(isUserJid)
        );
        // A device can identify the same owner by LID or phone-number JID.
        for (const { lid, pn } of mappings.values()) {
          if (ownerCandidates.has(lid) || ownerCandidates.has(pn)) {
            ownerCandidates.add(lid);
            ownerCandidates.add(pn);
          }
        }

        // Baileys expects contacts to be the saved address book, excluding
        // the account owner. A mapping alone never makes someone a contact.
        const eligibleContacts = [...contacts.keys()].filter((jid) => !ownerCandidates.has(jid));
        const resolved = resolveAudience(statusPrivacy, {
          isCurrent: true,
          contacts: eligibleContacts,
          contactsComplete: true,
          mappings: [...mappings.values()]
        });
        const audience = [...new Set((Array.isArray(resolved) ? resolved : [])
          .map(normalizeJid)
          .filter(isUserJid))];
        if (audience.length === 0) {
          return {
            ready: false,
            reason: 'resolved_audience_empty',
            audience: [],
            ownerIncluded: false,
            revision,
            privacyUpdatedAt,
            contactCount: eligibleContacts.length,
            mappingCount: mappings.size
          };
        }

        const ownerMentionJid = audience.find((jid) => ownerCandidates.has(jid)) || null;

        return {
          ready: true,
          reason: null,
          audience,
          ownerIncluded: Boolean(ownerMentionJid),
          ownerMentionJid,
          revision,
          privacyUpdatedAt,
          contactCount: eligibleContacts.length,
          mappingCount: mappings.size
        };
      } catch {
        return { ready: false, reason: 'status_audience_resolution_failed', audience: [], ownerIncluded: false, revision };
      }
    },

    isRevisionCurrent(value) {
      return Number(value) === revision;
    },

    getDiagnostics() {
      return {
        statusPrivacySynced: Boolean(statusPrivacy && privacyUpdatedAt),
        privacyUpdatedAt,
        privacyMode: statusPrivacy?.mode ?? null,
        customListCount: Array.isArray(statusPrivacy?.customLists) ? statusPrivacy.customLists.length : 0,
        contactsComplete,
        contactSnapshotInProgress,
        contactCount: contacts.size,
        mappingCount: mappings.size,
        revision,
        reason: invalidationReason
      };
    },

    reset() {
      statusPrivacy = null;
      privacyUpdatedAt = null;
      contactsComplete = false;
      contactSnapshotInProgress = false;
      invalidationReason = 'awaiting_initial_sync';
      revision += 1;
      contacts.clear();
      mappings.clear();
    }
  };
}
