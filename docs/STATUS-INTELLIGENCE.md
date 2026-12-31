# WhatsApp Status Intelligence

Spytek receives only the personal and group Status updates that WhatsApp delivers to its linked account. WhatsApp's own audience and privacy settings remain authoritative; this feature does not bypass them.

## Owner commands

- !statuses — list eligible Status updates received within the last 24 hours.
- !statuses clear — clear the locally retained list.
- !statuses interactions off — pause automatic reactions and private replies.
- !statuses interactions on — resume automatic Status interactions.

These commands are available only in the verified owner's private chat. Status content is not exposed in groups or to other contacts.

## Mandatory automatic reactions and private replies

For every eligible personal or group Status that reaches the linked account, Abbie is instructed to select an emoji reaction. For personal Statuses, she may also send a short private reply when appropriate. That reply is sent as a WhatsApp quoted reply to the original Status, using the original Status message key and content so WhatsApp can display its reply indicator and available preview/thumbnail. Spytek does not send a standalone chat message when the original quote context is unavailable; it skips the optional reply instead. A private reply never replaces the required reaction. Group Statuses receive reactions only; Spytek does not post comments or replies into the group.

Supported Status content includes text, image, video, animated GIF, audio/voice, document and sticker message types when Baileys delivers them. Text and captions inform the AI decision. When no caption or text is available, Abbie knows only the media type and must not pretend to have viewed or heard the media or invent its contents.

The maximum permitted Status media download size is 2 MiB (2,097,152 bytes). The current implementation does not download Status media at all, so actual media transfer is 0 bytes per Status and is always below this ceiling. This avoids unnecessary bandwidth, storage and provider costs. It also means image/video/audio content is not visually or acoustically analysed; only its supplied caption and media type are considered.

- Before selecting either response, Abbie applies the full identity and personalization procedure: establish the author identity; load only that author's Human Mirror profile from the matching private-chat scope or matching group-and-participant scope; consider established preferences, communication style, interests, goals, temporary context and evidence-backed relationship events; distinguish reliable observations from tentative hypotheses; interpret the current Status; then review the proposed reaction/reply for accuracy, relevance, privacy and boundaries. A group Status never grants access to another member's private profile. Missing or unavailable personalization is not replaced with another person's data. Abbie's sister relationship remains exclusive to verified owner Nasif Spica Rollins; every other author is treated neutrally. Internal analysis and profile details are never sent in the reaction or reply.\n- The model is required to return a valid emoji reaction for every eligible Status. It is retried once if it returns malformed output or no valid reaction.
- If the AI provider or WhatsApp send operation fails, the Status is left pending rather than marked complete. A later duplicate delivery can retry it. Absolute delivery cannot be guaranteed while the phone/session, provider or WhatsApp is unavailable.
- At most one private Status reply is sent to the same author within a no per-author time limit window. This cooldown does not prevent the mandatory reaction.
- Duplicate Status events are deduplicated and interaction state is retained with the Status record.
- Muted authors, expired Statuses and owner-disabled interactions are excluded.

Reactions use Baileys' documented Status reaction mechanism. They do not deliberately mark a Status as read.

## Reposting

Baileys 7.3.1 documents Status reactions and Status publishing, but does not expose a native action to reshare another person's Status while preserving its original media and audience. Spytek therefore does not silently copy, download, or republish another person's content. To repost, use WhatsApp's own Share/Reshare control when WhatsApp makes it available and the author/audience settings permit it. This keeps the owner's approval and WhatsApp's native privacy controls in charge.

## What is retained

- Status author, Status type, message time and expiry.
- Text content and media captions, when supplied by WhatsApp.
- Media type and the minimum original message key fields required to react.
- For personal Statuses only, a quote-compatible snapshot of the original message (capped at 256 KiB) so a private reply can be attached to the Status. This stores message metadata and any thumbnail already supplied by WhatsApp; it does not download the original media file.
- Whether an interaction was processed and whether a reaction/reply succeeded.

Records expire after 24 hours and are capped at 100 items. Status content is kept separate from chats, Abbie/Mine personalization and general learning. Status reaction messages are excluded from the outgoing cloud chat archive. Private replies are ordinary private messages and follow the existing private-chat archive policy.

The list is stored in the existing Spytek settings record in Neon. !statuses clear removes the retained Status records. Status mute changes received while the feature is running are saved and used to skip those authors/groups; WhatsApp may not replay mute settings that were already in place before the linked device began reporting them.

## Limitations

- WhatsApp audience/privacy settings and linked-device delivery determine which Statuses Spytek can receive.
- Media is not downloaded or visually/acoustically analysed, even when it is under the 2 MiB ceiling.
- A reaction cannot be guaranteed when WhatsApp, the linked session, network or AI provider is unavailable.
- Automatic personal-Status replies are private WhatsApp messages quoted against the original Status, not public comments. The preview depends on the content and thumbnail WhatsApp supplied; no media is downloaded to manufacture a preview.
- Native reposting remains a manual WhatsApp action.

## Deployment requirement for the WhatsApp session lock

The app's general DATABASE_URL may use Neon's transaction pooler. The WhatsApp singleton lock is session-level, so production must also set WHATSAPP_LOCK_DATABASE_URL to the same database's direct (non-pooled) PostgreSQL connection string. Do not use a hostname containing -pooler for this variable. The lock uses a separate one-connection pool; normal database traffic continues to use DATABASE_URL.


Personal Status replies have no per-author cooldown. Each distinct eligible Status is evaluated independently; the same Status remains deduplicated. The application logs whether the AI selected a reply, whether quote context was unavailable, and whether WhatsApp accepted or rejected the reply, without logging Status text or personalization content.
