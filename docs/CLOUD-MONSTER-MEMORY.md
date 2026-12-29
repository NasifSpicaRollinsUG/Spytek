# Spi_tech Cloud Monster Memory

This release adds an encrypted long-term archive for ordinary WhatsApp messages. It stores the complete original text as one message record with timestamp, sender identity/name, message ID, direction, message type, quoted-message ID when available, and attachment metadata. It does not split a sentence into one database row per word.

Incoming messages and Spi_tech's outgoing replies are encrypted into a PostgreSQL retry queue. A background worker batches them by conversation and UTC day, compresses the JSON Lines data, encrypts it with AES-256-GCM, uploads it to a private Cloudflare R2 bucket, writes a minimal manifest, and only then deletes the queue rows. Deterministic batch object keys make retries idempotent.

## Render environment variables

Create a private Cloudflare R2 bucket and an R2 API token with Object Read & Write permission scoped to that bucket. Configure these environment variables in Render:

- CLOUDFLARE_R2_ACCOUNT_ID
- CLOUDFLARE_R2_ACCESS_KEY_ID
- CLOUDFLARE_R2_SECRET_ACCESS_KEY
- CLOUDFLARE_R2_BUCKET
- CLOUD_MEMORY_ENCRYPTION_KEY — a randomly generated 32-byte key, encoded as 64 hexadecimal characters or Base64.
- CLOUD_MEMORY_ARCHIVE_PRIVATE — set to false if you want to exclude private one-to-one chats.
- CLOUD_MEMORY_MAX_ARCHIVE_BYTES — optional storage safety cap in bytes. For Tigris, the default and maximum are 3,758,096,384 bytes (3.5 GiB); for other providers, the default maximum remains 4,500,000,000 bytes. Configured values are clamped to the active provider maximum and a minimum of 1 MiB.

Group and private-chat archiving are enabled when all required credentials are present. Set CLOUD_MEMORY_ARCHIVE_PRIVATE=false to exclude private chats. Never commit credentials or the encryption key to GitHub or place them in the APK. Keep an offline backup of the encryption key; losing it makes the archive unreadable.

## Abbie device API

The existing signed device protocol protects GET /api/device/spi-tech/memory/status and POST /api/device/spi-tech/memory/search.

Search JSON fields: conversationId, query, from, to, limit. The conversationId is the WhatsApp JID. Search is bounded to 100 archive objects and 100 returned messages per request. Abbie must be paired and sign the exact request path and body.

Spi_tech automatically searches the current conversation's archive for historical questions (for example, who said something or when it was mentioned) and adds a small set of timestamped excerpts to its reasoning context. The excerpts are treated as untrusted quoted evidence. Paired Abbie can also use the signed search endpoint.

## Scope and safeguards

- This phase stores text and attachment metadata, not the binary contents of images, videos, audio, documents or stickers. Automatic media downloads are intentionally excluded to avoid hidden data and storage consumption.
- Pending uploads remain encrypted in PostgreSQL during R2 outages. The queue has a 50,000-record ceiling to protect the existing database.
- Uploads pause at the active provider's application safety cap. For Tigris, this is 3.5 GiB by default to leave account-wide free-tier headroom. Control Room figures are manifest-backed archive estimates, not live provider billing or account-wide usage.
- Upload retries are idempotent. The uploader runs every 30 seconds and uses the existing WhatsApp connection.
- R2 objects are private, compressed and encrypted client-side. HTTPS protects transfers.
- Messages from before activation are not retroactively recoverable without a separate import.
- R2 does not increase Render RAM/CPU; PostgreSQL still holds the temporary upload queue and small object manifest.
- Configure retention/deletion controls before treating this as an indefinite archive. The Control Room reports archive storage and queue health but does not expose Cloud Monster Memory message contents or deletion controls.
- Respect applicable laws and participant expectations when archiving group or private conversations.


## Tigris free-tier safeguards

When Tigris is selected, Cloud Monster Memory uses a default application archive cap of 3.5 GiB (3,758,096,384 bytes), leaving approximately 1.5 GiB of the published 5 GiB monthly Standard-storage allowance as headroom for other buckets and account activity. A configured `CLOUD_MEMORY_MAX_ARCHIVE_BYTES` can lower this cap but cannot raise it above 3.5 GiB. This is an application-level archive cap, not an account-wide hard limit: other buckets and services on the same Tigris account share the allowance.

Tigris currently publishes 5 GiB Standard storage, 10,000 Class A requests and 100,000 Class B requests per account per month. Spi_tech reserves no more than 8,000 PUT/Class A operations and 80,000 GET/Class B operations per month. The Control Room reports these application reservations and archive-manifest byte totals; it does not query Tigris billing or total account usage. Other buckets, lifecycle-retained objects, and external clients are not included in the Spi_tech archive estimate. The system pauses new Cloud Monster Memory storage requests when its monthly reservation ceiling is reached.
