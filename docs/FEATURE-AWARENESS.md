# Intelligent feature awareness

Spytek maintains a verified capability inventory in `src/feature-awareness.js`. The inventory is evidence for Abbie's answers to `!updates`; it is not a fixed announcement script.

## Behaviour

- `!updates` asks Abbie to explain the current verified capability inventory through the normal model-generation path.
- `!updates off` and `!updates on` remain accepted as legacy preference commands while the Status-based release-announcement system is being built. They do not send private alerts.
- Automatic private-chat release alerts have been retired. Spytek must not send messages such as "New Abbie Updates, use !updates to check out." to individual private chats.
- The periodic private-announcement scheduler has been removed. The compatibility function returns a status-only result and never calls WhatsApp `sendMessage`.

## Status announcement direction

The replacement is an Abbie-generated WhatsApp Status, not a broadcast of private messages. It must use the linked account's current WhatsApp Status privacy configuration, preserve the owner's audience/exclusion preferences, and mention the verified owner only when that owner is included in the audience. Baileys documents `statusJidList`, `statusMentions`, and the account's synced `statusPrivacy` setting; mention notifications do not themselves grant Status visibility.

The publisher is a separate feature and is not enabled yet. Its design ceiling is at most two posts per Kampala calendar day (not a target); Abbie's model chooses between text, a creative photo with caption, or skipping entirely. The implementation now captures the linked account's `statusPrivacy` event, contact updates and available LID mappings in an ephemeral in-memory tracker. It calls Baileys' `resolveStatusAudience` only after an explicit verified full-contact-sync signal; partial contact/history events are not treated as proof of completeness. A process restart clears this snapshot and requires a fresh sync. Until the complete-contact source is established and the publisher is implemented, tested against the live linked account, and explicitly authorised, no automatic release Status is posted.

## Release maintenance

The package version is the release identifier. When shipping a release with user-visible changes, update the verified capability inventory in `src/feature-awareness.js` and increment `package.json`. Include only features that are merged, deployed in the same release, and verified. The model may explain only capabilities supported by that evidence.

## Scope and limitations

The existing private-user registry and opt-out values are retained for backwards compatibility, but they are not used to send release alerts. Group members are not inferred as Abbie's family or treated as private announcement recipients. Abbie and Mine identity/memory scopes remain separate.
