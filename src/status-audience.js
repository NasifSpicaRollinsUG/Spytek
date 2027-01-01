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


const normalizeUserJid = (value) => normalizeJid(value).replace(/:[0-9]+(?=@)/, '');
const isPnJid = (value) => /^[0-9]+@s\.whatsapp\.net$/.test(normalizeUserJid(value));
const isLidJid = (value) => /^[a-z0-9_.-]+@lid$/i.test(normalizeUserJid(value));

/**
 * Baileys v7.3.1 already emits the statusPrivacy app-state value and accepts
 * statusJidList when sending. Its convenience resolveStatusAudience helper
 * was added after v7.3.1, so keep the same documented resolution locally.
 * Mode numbers match proto.SyncActionValue.StatusPrivacyAction.StatusDistributionMode.
 */
export function resolveCurrentStatusAudience(setting, options = {}) {
  if (options?.isCurrent !== true || options.contactsComplete !== true) {
    throw new Error('Refresh the Status privacy and contact snapshot before resolving recipients.');
  }

  const aliases = new Map();
  for (const pair of options.mappings || []) {
    const pn = normalizeUserJid(pair?.pn);
    const lid = normalizeUserJid(pair?.lid);
    if (!isPnJid(pn) || !isLidJid(lid)
      || (aliases.has(pn) && aliases.get(pn) !== lid)
      || (aliases.has(lid) && aliases.get(lid) !== pn)) {
      throw new Error('The current WhatsApp LID/phone mapping snapshot is incomplete or ambiguous.');
    }
    aliases.set(pn, lid);
    aliases.set(lid, pn);
  }

  const resolveJids = (jids) => {
    if (!Array.isArray(jids)) {
      throw new Error('WhatsApp Status privacy contains an invalid recipient list.');
    }
    const result = new Set();
    for (const raw of jids) {
      const jid = normalizeUserJid(raw);
      if (isLidJid(jid)) result.add(jid);
      else if (isPnJid(jid) && aliases.has(jid)) result.add(aliases.get(jid));
      else throw new Error('A Status recipient has no current phone-number/LID mapping.');
    }
    return result;
  };

  const contacts = () => {
    const resolved = new Set();
    for (const jid of options.contacts || []) {
      const item = normalizeUserJid(jid);
      if (isLidJid(item)) resolved.add(item);
      else if (isPnJid(item) && aliases.has(item)) resolved.add(aliases.get(item));
      else throw new Error('A saved contact has no current phone-number/LID mapping.');
    }
    return resolved;
  };

  // Baileys serializes protobuf enum values as their names in
  // settings.update (for example, "CONTACTS"), not only as numbers.
  const statusModes = {
    ALLOW_LIST: 0,
    DENY_LIST: 1,
    CONTACTS: 2,
    CLOSE_FRIENDS: 3,
    CUSTOM_LIST: 4
  };
  const rawMode = setting?.mode;
  const settingMode = typeof rawMode === 'string' && Object.hasOwn(statusModes, rawMode)
    ? statusModes[rawMode]
    : Number(rawMode);
  let audience;
  switch (settingMode) {
    case 0: // ALLOW_LIST: only the explicitly selected recipients
      audience = resolveJids(setting.userJid);
      break;
    case 1: // DENY_LIST: all saved contacts except the exclusions
      audience = contacts();
      for (const jid of resolveJids(setting.userJid)) audience.delete(jid);
      break;
    case 2: // CONTACTS
      audience = contacts();
      break;
    case 3: // CLOSE_FRIENDS
    case 4: { // CUSTOM_LIST
      const selected = (Array.isArray(setting.customLists) ? setting.customLists : [])
        .filter((list) => list?.isSelected === true);
      const list = selected[0];
      if (!list?.listId || selected.length !== 1
        || (settingMode === 3 && list.listId !== 'close_friends')) {
        throw new Error('WhatsApp has not supplied exactly one selected Status audience list.');
      }
      audience = resolveJids(list.userJid);
      const eligible = contacts();
      for (const jid of audience) if (!eligible.has(jid)) audience.delete(jid);
      break;
    }
    default:
      throw new Error('WhatsApp supplied an unsupported or missing Status privacy mode.');
  }

  if (options.recipients !== undefined) {
    const requested = resolveJids(options.recipients);
    audience = new Set([...audience].filter((jid) => requested.has(jid)));
  }
  return [...audience];
}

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
        // Baileys also emits contacts.update when someone sends a push name.
        // That is chat metadata, NOT proof of a saved address-book entry.
        // Contact removals are the explicit {name: undefined, notify: undefined} event.
        const deleted = item
          && Object.hasOwn(item, 'name')
          && item.name === undefined
          && Object.hasOwn(item, 'notify')
          && item.notify === undefined;
        if (deleted) removeContact(item);
      }
    },

    beginPrivacyRefresh() {
      statusPrivacy = null;
      privacyUpdatedAt = null;
      revision += 1;
      invalidationReason = 'awaiting_fresh_status_privacy_snapshot';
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
        const phoneToLid = new Map([...mappings.values()].map(({ lid, pn }) => [normalizeJid(pn), normalizeJid(lid)]));
        const eligibleContacts = [...new Set(
          [...contacts.keys()]
            .filter((jid) => !ownerCandidates.has(jid))
            .map((jid) => phoneToLid.get(jid) || jid)
        )];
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

        // The account owner is intentionally excluded from the saved-contact
        // audience above. Resolve the creator identity independently so that
        // the publisher can send a private Status-mention notice to its own
        // account without changing the privacy-selected contact audience.
        const ownerMentionJid = [...ownerCandidates].find(isLidJid)
          || [...ownerCandidates].find(isPnJid)
          || null;

        return {
          ready: true,
          reason: null,
          audience,
          ownerIncluded: audience.some((jid) => ownerCandidates.has(jid)),
          ownerMentionJid,
          revision,
          privacyUpdatedAt,
          contactCount: eligibleContacts.length,
          mappingCount: mappings.size
        };
      } catch (error) {
        return {
          ready: false,
          reason: 'status_audience_resolution_failed',
          detail: String(error?.message || error).slice(0, 180),
          audience: [],
          ownerIncluded: false,
          revision
        };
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
