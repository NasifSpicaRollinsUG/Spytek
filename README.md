# Spytek

Spytek is an AI assistant that replies to WhatsApp messages using Baileys and the OpenAI Responses API.

## Included
- Phone-number pairing code (no QR code is displayed or used).
- AI replies with short per-chat conversation context.
- Protected admin endpoints and a public health endpoint.
- Automatic reconnect while the saved WhatsApp session remains on disk.

## Local setup
1. Use Node.js 20 or later.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `ADMIN_TOKEN` and `OPENAI_API_KEY`.
5. Run `npm start`.

## Pair WhatsApp
Send a POST request to `/pair` with a Bearer admin token and JSON body:

```bash
curl -X POST https://YOUR-SERVICE.onrender.com/pair \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"phoneNumber":"2567XXXXXXXX"}'
```

Use your full international phone number, digits only. For Uganda, begin with `256`; do not include a plus sign, spaces, or hyphens.

Wait a few seconds, then call `GET /status` with the same Bearer token. On your phone, open WhatsApp → Settings → Linked Devices → Link a Device → Link with phone number instead, then enter the code.

Never share your admin token, pairing code, OpenAI API key, or saved WhatsApp session files.

## Render free-tier warning
The free web service has an ephemeral filesystem. Render can spin it down after 15 minutes without inbound traffic and loses local files on spin-down, restart, or redeploy. This means the WhatsApp linked-device session can be lost and you may need to pair again. Free services cannot attach persistent disks and are not suitable for a reliable always-on WhatsApp bot. The free plan is for testing only.

## Render environment
Set these in the Render service Environment page:
- `ADMIN_TOKEN`: create a long random secret.
- `OPENAI_API_KEY`: your OpenAI API key (API usage may incur separate charges).
- `DATA_DIR`: `./data`
- `OPENAI_MODEL`: `gpt-4.1-mini`

## Important
Baileys is an unofficial WhatsApp Web client, not the official WhatsApp Business Platform API. WhatsApp may change its protocol or restrict accounts using unofficial clients. Use an account you control and comply with WhatsApp's terms.
