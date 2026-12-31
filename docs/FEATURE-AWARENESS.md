# Intelligent feature awareness

Spytek maintains a verified capability inventory in `src/feature-awareness.js`. The inventory is evidence supplied to Abbie; it is not an announcement script. Abbie's identity, self-awareness and personalization reasoning instructions are applied when generating both release announcements and answers to `!updates`.

## Behaviour

- Every inbound private chat registers that JID as an active private user. The registry is capped at 2,000 entries and announcements target users active within the previous 90 days.
- When WhatsApp connects and on the periodic feature-awareness cycle, Spytek checks whether each eligible user has received the current package release announcement.
- One short announcement is generated from the verified capability inventory, then delivered privately to eligible users. No user's personalization profile is included in the broadcast.
- A successful delivery is recorded against that user and package release version. Failed deliveries remain eligible for retry; duplicate cycles are serialized. Broadcasts are limited to 25 recipients per minute to reduce WhatsApp rate-limit risk.
- `!updates` asks Abbie to explain current capabilities through the normal model generation path.
- `!updates off` pauses future announcements for that user; `!updates on` opts back in. Users can still request `!updates` manually while opted out.

## Release maintenance

The package version is the release identifier. When shipping a release with user-visible changes, update the verified capability inventory in `src/feature-awareness.js` and increment `package.json`. Include only features that are merged, deployed in the same release, and verified. The model chooses wording and relevance; the registry supplies factual evidence.

## Scope and limitations

The registry stores private WhatsApp JIDs so it can deliver the announcement, and prunes users who have not been seen for 90 days. It can only notify private JIDs it has observed. It does not claim to reconstruct the full historical WhatsApp contact list. Existing users are registered when they next send a private message after this feature is deployed. To backfill older users, Spytek needs a verified, privacy-appropriate historical recipient source; it must not guess recipients from group membership or unrelated contact data.

Group messages can request an explanation with `!updates`, but release announcements are private only. User opt-out is respected. Abbie and Mine identity/memory scopes remain separate.
