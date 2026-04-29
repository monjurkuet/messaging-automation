# Messaging Automation

Webhook-first WhatsApp Business Platform backend.

## What’s in this first slice

- webhook verification and ingestion
- durable raw webhook event capture
- inbound message normalization
- conversation window enforcement
- outbound text and template send paths
- webhook status reconciliation by `wamid`
- PostgreSQL schema and migration runner

## Setup

1. Install dependencies.
2. Create a PostgreSQL database.
3. Set the environment variables below.
4. Run `npm run db:migrate`.
5. Start the app with `npm run dev` or `npm start`.

## Environment

- `DATABASE_URL`
- `PORT` defaults to `3000`
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_WABA_ID`
- `WHATSAPP_BUSINESS_NAME`
- `WHATSAPP_DISPLAY_PHONE_NUMBER` defaults to empty
- `WHATSAPP_APP_SECRET` optional, enables webhook signature verification
- `META_GRAPH_API_VERSION` defaults to `v21.0`
- `CHROME_REMOTE_DEBUGGING_URL` defaults to `http://127.0.0.1:9222` for WhatsApp Web browser sync

## WhatsApp Web browser sync

If you already have WhatsApp Web logged in inside Chrome with remote debugging enabled, you can try the browser-sync path instead of the Meta webhook API.

1. Start Chrome with remote debugging enabled on port `9222`.
2. Open `https://web.whatsapp.com/` in that Chrome session and sign in.
3. Make sure `DATABASE_URL` is set and migrations have been applied.
4. Run `npm run whatsapp:sync`.

Notes:

- This sync path attaches to the existing browser session using Chrome DevTools Protocol.
- It scrapes visible chats/messages from WhatsApp Web and stores them in PostgreSQL.
- Archived chats are excluded by default. Configure `config/whatsapp-sync.toml` to opt in.
- It uses synthetic message IDs for deduplication because WhatsApp Web does not expose official Cloud API `wamid` values.
- Browser DOM selectors may need maintenance if WhatsApp Web changes.

TOML config (optional):

```toml
[whatsappWebSync]
includeArchivedChats = false
```

- Default path: `config/whatsapp-sync.toml`
- Override path: `WHATSAPP_SYNC_CONFIG_TOML=/path/to/file.toml`

## Notes

- The app seeds a single default WhatsApp account from environment values.
- Template sends require a matching row in `templates`.
- Raw webhook events are captured in `webhook_events` before processing.
