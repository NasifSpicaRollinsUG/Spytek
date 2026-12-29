# Spytek

Spytek is an AI assistant that replies to WhatsApp messages using Baileys and the OpenAI Responses API.

## Included
- Phone-number pairing code (no QR code is displayed or used).
- AI replies with short per-chat conversation context.
- Protected admin endpoints and a public health endpoint.
- Persistent linked-device credentials on a Render disk.
- Automatic reconnect and session restoration.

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

## Admin endpoints
- `GET /health`: public health check.
- `GET /status`: protected connection status and pairing code.
- `POST /pair`: protected request to start pairing.

Never share your admin token, pairing code, OpenAI API key, or saved WhatsApp session files.

## Render deployment
The included `render.yaml` creates a paid Starter web service and a 1 GB persistent disk. Review current pricing in Render before applying. Add your OpenAI API key in Render environment settings; never commit secrets to GitHub.

## Important
Baileys is an unofficial WhatsApp Web client, not the official WhatsApp Business Platform API. WhatsApp may change its protocol or restrict accounts using unofficial clients. Use an account you control and comply with WhatsApp's terms. The persistent disk is needed to retain the linked-device session through restarts.
