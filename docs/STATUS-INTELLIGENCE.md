# WhatsApp Status Intelligence

Spytek receives only the personal and group Status updates that WhatsApp delivers to its linked account. WhatsApp's own audience and privacy settings remain authoritative; this feature does not bypass them.

## Owner commands

- !statuses — list eligible Status updates received within the last 24 hours.
- !statuses clear — clear the locally retained list.
- !statuses interactions off — pause automatic reactions and private replies.
- !statuses interactions on — resume automatic Status interactions.

These commands are available only in the verified owner's private chat. Status content is not exposed in groups or to other contacts.

## Automatic reactions and replies

For a Status with text or a caption, Abbie evaluates whether any response is genuinely appropriate. The model may choose no action, one emoji reaction, a private reply, or both. It is not required to respond to every Status.

- Personal Status: an emoji reaction may be sent to the Status; a reply, when selected, is an ordinary private WhatsApp message to its author.
- Group Status: only a reaction is permitted. Spytek does not post a comment or reply into the group from this feature.
- Media without a supplied caption is not downloaded or visually analysed, so Spytek does not guess what it depicts.
- At most one private Status reply is sent to the same author within a six-hour window. Duplicate Status events are deduplicated and interaction state is retained with the Status record.
- AI-provider failure, malformed output, uncertainty, missing text, muted authors, or disabled interactions result in no response.

Reactions use Baileys' documented Status reaction mechanism. They do not deliberately mark a Status as read.

## Reposting

Baileys 7.3.1 documents Status reactions and Status publishing, but does not expose a native action to reshare another person's Status while preserving its original media and audience. Spytek therefore does not silently copy, download, or republish another person's content. To repost, use WhatsApp's own Share/Reshare control when WhatsApp makes it available and the author/audience settings permit it. This keeps the owner's approval and WhatsApp's native privacy controls in charge.

## What is retained

- Status author, Status type, message time and expiry.
- Text content and media captions, when supplied by WhatsApp.
- Media type and the minimum original message key fields required to react.
- Whether an interaction was processed and whether a reaction/reply succeeded.

Records expire after 24 hours and are capped at 100 items. Status content is kept separate from chats, Abbie/Mine personalization and general learning. Status reaction messages are excluded from the outgoing cloud chat archive. Private replies are ordinary private messages and follow the existing private-chat archive policy.

The list is stored in the existing Spytek settings record in Neon. !statuses clear removes the retained Status records. Status mute changes received while the feature is running are saved and used to skip those authors/groups; WhatsApp may not replay mute settings that were already in place before the linked device began reporting them.

## Limitations

- Media itself is not downloaded or visually analysed; only the media type and any caption are available.
- Only updates delivered to the linked WhatsApp account can be recorded.
- WhatsApp Status normally expires after 24 hours. Expired or ignored history-sync items are not retained.
- Automatic replies are private messages, not public comments.
- Native reposting remains a manual WhatsApp action.

## Deployment requirement for the WhatsApp session lock

The app's general DATABASE_URL may use Neon's transaction pooler. The WhatsApp singleton lock is session-level, so production must also set WHATSAPP_LOCK_DATABASE_URL to the same database's direct (non-pooled) PostgreSQL connection string. Do not use a hostname containing -pooler for this variable. The lock uses a separate one-connection pool; normal database traffic continues to use DATABASE_URL.
