/**
 * Ephemeral WhatsApp Status audience snapshot.
 *
 * This deliberately keeps contacts and LID mappings in memory only. A process
 * restart requires a fresh sync before publishing can be considered. The
 * tracker never changes WhatsApp privacy settings and never infers recipients
 * from group membership.
 */
const isUserJid = (value) =>
  typeof value === 'string' &&
  (/^\d+(?::\d+)?@s\.whatsapp\.net$/.test(value) || /^[\w.-]+@lid$/.test(value));

const cloneJson = (value) => JSON.parse(JSON.stringify(value));

export function createStatusAudienceTracker({ resolveAudience } = {}) {
  let statusPrivacy = null;
  let privacyUpdatedAt = null;
  let contactsComplete = false;
  let invalidationReason = 'awaiting_initial_sync';
  const contacts = new Map();
  const mappings = new Map();

  const addContact = (contact) => {
    if (!contact || typeof contact !== 'object') return;
    for (const jid of [contact.id, contact.lid, contact.phoneNumber]) {
      if (isUserJid(jid)) contacts.set(jid, jid);
    }
  };

  return {
    recordPrivacy(value, now = Date.now()) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        statusPrivacy = null;
        privacyUpdatedAt = null;
        contactsComplete = false;
        invalidationReason = 'invalid_status_privacy_snapshot';
        return false;
      }
      statusPrivacy = cloneJson(value);
      privacyUpdatedAt = new Date(now).toISOString();
      invalidationReason = contactsComplete ? null : 'contacts_not_verified_complete';
      return true;
    },

    recordContacts(items) {
      if (!Array.isArray(items)) return;
      for (const item of items) addContact(item);
    },

    recordMapping(mapping) {
      const lid = mapping?.lid;
      const pn = mapping?.pn;
      if (!isUserJid(lid) || !lid.endsWith('@lid') ||
          !isUserJid(pn) || !pn.endsWith('@s.whatsapp.net')) return false;
      mappings.set(lid, { lid, pn });
      contacts.set(lid, lid);
      contacts.set(pn, pn);
      return true;
    },

    invalidate(reason = 'contact_state_changed') {
      contactsComplete = false;
      invalidationReason = String(reason).slice(0, 80);
    },

    // Completeness must be established by a trusted, explicit full-contact
    // sync signal. Merely seeing some contacts or a history chunk is not enough.
    markContactsComplete({ verified = false, source = '' } = {}) {
      if (verified !== true || source !== 'verified_full_contact_sync' || contacts.size === 0) {
        contactsComplete = false;
        invalidationReason = 'contacts_not_verified_complete';
        return false;
      }
      contactsComplete = true;
      invalidationReason = null;
      return true;
    },

    resolve(ownerJid) {
      if (!statusPrivacy || !privacyUpdatedAt) {
        return { ready: false, reason: 'status_privacy_not_synced', audience: [], ownerIncluded: false };
      }
      if (!contactsComplete) {
        return { ready: false, reason: invalidationReason || 'contacts_not_verified_complete', audience: [], ownerIncluded: false };
      }
      if (typeof resolveAudience !== 'function') {
        return { ready: false, reason: 'baileys_audience_resolver_unavailable', audience: [], ownerIncluded: false };
      }

      try {
        const audience = [...new Set(resolveAudience(statusPrivacy, {
          isCurrent: true,
          contacts: [...contacts.keys()],
          contactsComplete: true,
          mappings: [...mappings.values()]
        }).filter(isUserJid))];
        if (audience.length === 0) {
          return { ready: false, reason: 'resolved_audience_empty', audience: [], ownerIncluded: false };
        }
        const ownerIncluded = isUserJid(ownerJid) && audience.includes(ownerJid);
        return {
          ready: ownerIncluded,
          reason: ownerIncluded ? null : 'owner_not_in_status_audience',
          audience,
          ownerIncluded,
          privacyUpdatedAt,
          contactCount: contacts.size,
          mappingCount: mappings.size
        };
      } catch {
        return { ready: false, reason: 'status_audience_resolution_failed', audience: [], ownerIncluded: false };
      }
    },

    getDiagnostics() {
      return {
        statusPrivacySynced: Boolean(statusPrivacy && privacyUpdatedAt),
        privacyUpdatedAt,
        contactsComplete,
        contactCount: contacts.size,
        mappingCount: mappings.size,
        reason: invalidationReason
      };
    },

    reset() {
      statusPrivacy = null;
      privacyUpdatedAt = null;
      contactsComplete = false;
      invalidationReason = 'awaiting_initial_sync';
      contacts.clear();
      mappings.clear();
    }
  };
}
