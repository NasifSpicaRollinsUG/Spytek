# Mine full-chat archive

Mine's private archive is stored in the dedicated PostgreSQL table
`public.spi_tech_mine_archive`, separate from Abbie's conversation state and
from Mine's monitoring counters.

## Storage format

New archive messages are stored as readable JSON payloads in PostgreSQL. Media
bytes, when supported and within the configured limit, are base64-encoded inside
the JSON payload. Spytek no longer applies application-managed encryption to
these records.

The previous archive columns (`ciphertext`, `nonce`, and `auth_tag`) are
retained only to preserve historical database rows. Existing legacy encrypted
rows are not deleted, migrated, or decrypted. The current application will not
be able to read those old rows. New records use the `payload` JSONB column.

## Required Render environment

- `DATABASE_URL`: PostgreSQL connection string. The archive deliberately does
  not fall back to the local JSON store.
- `MINE_ENABLED=true` and `MINE_WHATSAPP_NUMBER`: existing Mine feature
  settings for the allowlisted girlfriend chat.
- `OWNER_DASHBOARD_TOKEN`: existing dashboard token (at least 32 chars).

No Mine archive encryption key is required or read by the application.

## What is archived

- Incoming messages routed through Mine, including text and supported WhatsApp
  media (images, video, audio, documents and stickers).
- Outgoing messages sent to the configured Mine contact, including supported
  binary media payloads.
- Owner `!SG mode` test messages in a separate test conversation namespace.
- Message direction, WhatsApp message ID, and message timestamp.

Media downloads are bounded to 64 MiB per attachment by default. Configure
`MINE_ARCHIVE_MAX_MEDIA_BYTES` to a value up to 128 MiB if the service has
sufficient memory and database capacity. An attachment over the configured
limit or a failed WhatsApp media download is recorded as an archive failure.

## Monitoring and selective deletion

The owner dashboard's **Mine full-chat archive** panel shows message counts,
stored bytes and per-conversation totals. It lists recent messages and
attachments, lets the owner download archived media, and supports deleting
selected messages. Deletion is permanent. No automatic retention or automatic
deletion is performed when storage grows.

The archive API is protected by `OWNER_DASHBOARD_TOKEN`. Message content and
media are stored as readable payloads in the database; monitoring events remain
separate from message content.

## Security implications

Because Spytek no longer encrypts these payloads before storage, anyone who
obtains read access to the PostgreSQL database or its backups may be able to
read the archived message content and media. Restrict database credentials,
dashboard access, backups, and provider permissions accordingly.

This removal does not disable WhatsApp's own end-to-end encryption in transit
between WhatsApp participants, HTTPS/TLS for network connections, or
provider-managed encryption offered by the database and object-storage
providers. Those protections are separate from application-managed encryption.

## Mine Personal Archive

The owner personal-information records can be copied into a separate
`public.spi_tech_mine_personal_archive` table. This is distinct from Abbie's
three personal-information vaults and from Mine's full-chat archive.

New Personal Vault and Mine Personal Archive records are stored as readable
JSON payloads. The legacy byte columns remain in the database to preserve any
old rows, but the current application does not decrypt or read those records.
The production audit found no existing Personal Vault or Mine Personal Archive
rows before this change.

From the owner private chat, run `!vault copy-to-mine` to perform an idempotent
copy. Repeating the command does not create duplicate copies of the same source
records. Run `!vault mine-archive list` to inspect copied labels. Future
changes to either copy are independent; the copy is a snapshot and does not
synchronize edits or deletions.

Personal Vault access passwords remain protected with password hashing and
verification. Password hashing is an authentication control, not application
encryption of the stored record content.
