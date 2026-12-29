# Spytek

Spytek is a WhatsApp AI assistant built with Node.js, Baileys, and the OpenAI Responses API.

## Features

- WhatsApp Web connection using Baileys.
- Phone-number pairing code; no QR code is displayed or required.
- AI replies using the OpenAI Responses API.
- Per-chat short-term conversation context (held in memory).
- Protected admin endpoints and a health check.
- Persistent WhatsApp credentials when deployed with the Render disk.

## Requirements

- Node.js 20+
- An OpenAI API key with API billing/credits enabled.
- A WhatsApp account you control.

## Local setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and set `ADMIN_TOKEN` and `OPENAI_API_KEY`.
3. Start the service: `npm start`
4. Check `GET /health`.

## Pair WhatsApp using a code

Send a POST request to `/pair` with an Authorization bearer token and JSON body:

```bash
curl -X POST http://localhost:3000/pair \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"phoneNumber":"2567XXXXXXXX"}'
```

Use your full international number, digits only. For Uganda, begin with `256`; do not include a plus sign, spaces, or hyphens.

Wait a few seconds, then request `GET /status` using the same bearer token. Enter the returned pairing code in WhatsApp under **Settings → Linked Devices → Link a Device → Link with phone number instead**.

Never share the pairing code, admin token, OpenAI API key, or the saved `spytek-auth` session files.

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `ADMIN_TOKEN` | Yes | Protects pairing and status endpoints. |
| `OPENAI_API_KEY` | For AI replies | OpenAI API key. |
| `OPENAI_MODEL` | No | Defaults to `gpt-6.3-astra`. |
| `DATA_DIR` | No | Defaults to `./data`; use `/var/data` on Render. |
| `SPYTEK_INSTRUCTIONS` | No | System instructions/personality for Spytek. |
| `PORT` | No | Defaults to 3000. |

## Render

The repository includes a Render Blueprint. Review the service plan and persistent disk cost in Render before applying it. Set `OPENAI_API_KEY` in Render's environment settings; do not put secrets in GitHub.

## Important

Baileys is an unofficial WhatsApp Web client, not the official WhatsApp Business Platform API. WhatsApp can change its protocol or restrict accounts using unofficial clients. Use an account you control and follow WhatsApp's terms. The Render persistent disk is needed to retain the linked-device session across restarts.
