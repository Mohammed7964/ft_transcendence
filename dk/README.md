# Start the MVP on another machine

You need Git, Docker with Compose, Make, and Python 3. Run commands from `dk`.

```sh
make setup
# Add your GEMINI_API_KEY to dk/.env if setup could not copy it from the root .env.
make up
```

`make setup` generates local secrets without overwriting existing ones.
`make up` builds the code and starts nginx (HTTPS), PostgreSQL, the backend, frontend,
AI service, AI knowledge database, and WAHA. It does not delete existing data.
The database tables are created from `database/schema.sql` the first time the volume is created
(`make re` recreates it, which deletes all data).

Open the platform at https://localhost:5173 (accept the self-signed certificate) and create your agency owner account.
Add real properties and set your calendar working hours, using 30-minute slots.

Open the platform's **WhatsApp** page as the agency owner and click **Start session**.
Scan the QR code using WhatsApp → Linked devices → Link a device. The page shows
the connection status and provides a restart button. Each agency has its own
session. Use another phone to send a test message to the connected number.

## Customer flow

1. Customer sends a text message to the linked WhatsApp account.
2. The backend finds/creates their CRM contact and lead using their phone number.
3. Gemini answers questions, suggests real properties, and checks visit slots.
4. The customer sends `BOOK 1` to select a numbered slot.
5. The AI asks for `CONFIRM ABC123` with a code for that selection.
6. Only that explicit confirmation creates a visit. The slot is checked again first.
7. The visit is stored in the backend and appears in the booking page.

Calendar data refreshes every 15 seconds. No conversation is shown in the app.
Chat history, selections, and already-handled message IDs stay in the AI's
SQLite volume. WAHA's linked-device session stays in its own volume.

## Useful commands

```sh
make status
make logs
make down                  # Stops services; keeps data and linked device.
make up                    # Rebuilds and starts them again.
```

Only nginx is exposed: https://localhost:5173 (frontend), https://localhost:5173/api (backend),
https://localhost:5173/ai (AI service). The databases and WAHA are reachable only inside Docker.

This is a small learning MVP with one WhatsApp session per agency, one AI worker,
text messages, and 30-minute visits. Voice, media,
conversation dashboards, and advanced sales automation are not included.
Do not run `make fclean` unless you intend to remove the database and the linked
WhatsApp session. The external `ai_service_data` volume is kept separately.

## Tests

Before linking a real agency, you can run the integration smoke test:

```sh
docker compose exec -T ai-service python -m scripts.smoke_whatsapp
```

It creates a test agency/property, simulates Gemini and outgoing WhatsApp delivery,
and uses the real CRM, availability and booking APIs. It checks confirmation,
duplicate delivery, and the visit and customer lead. It unlinks its
test agency afterward. It sends no actual WhatsApp messages. Do not run this
smoke test after linking your real agency: the default session already belongs
to you and the backend will reject the test link.

WAHA configuration follows its official docs:
https://waha.devlike.pro/docs/how-to/config/
https://waha.devlike.pro/docs/how-to/sessions/
