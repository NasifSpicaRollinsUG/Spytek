# WhatsApp Status Intelligence

Spytek receives only the personal and group Status updates that WhatsApp delivers to its linked account. WhatsApp's own audience and privacy settings remain authoritative; this feature does not bypass them.

## Owner commands

- `!statuses` — list eligible Status updates received within the last 24 hours.
- `!statuses clear` — clear the locally retained list.

These commands are available only in the verified owner's private chat. Status content is not exposed in groups or to other contacts.

## What is retained

- Status author, Status type, message time and expiry.
- Text content and media captions, when supplied by WhatsApp.
- Media type (image, video, audio, document or sticker).

Records expire after 24 hours and are capped at 100 items. The feature does not download media files, send reactions or replies, or deliberately send read receipts. Status events are excluded from normal chat handling, chat archives, Abbie/Mine personalization and general learning.

The list is stored in the existing Spytek settings record in Neon. `!statuses clear` removes the retained Status records. Status mute changes received while the feature is running are saved and used to skip those authors/groups; WhatsApp may not replay mute settings that were already in place before the linked device began reporting them.

## Limitations

- Media itself is not downloaded or visually analysed; only the media type and any caption are shown.
- Only updates delivered to the linked WhatsApp account can be recorded.
- WhatsApp Status normally expires after 24 hours. Expired or ignored history-sync items are not retained.
- The feature does not mark statuses as read, react to them, or message their authors.

## Deployment requirement for the WhatsApp session lock

The app's general `DATABASE_URL` may use Neon's transaction pooler. The WhatsApp singleton lock is session-level, so production must also set `WHATSAPP_LOCK_DATABASE_URL` to the same database's direct (non-pooled) PostgreSQL connection string. Do not use a hostname containing `-pooler` for this variable. The lock uses a separate one-connection pool; normal database traffic continues to use `DATABASE_URL`.
