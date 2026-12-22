# WhatsApp with WAHA

An optional WhatsApp inbox for the office: staff read and answer messages sent to the firm's WhatsApp number, from the app, at **Staff / Admin, WhatsApp** (`/app/whatsapp`). It talks to [WAHA](https://waha.devlike.pro), a separate service that holds the WhatsApp connection and exposes a REST API. Off until `WAHA_URL` is set.

Built and checked against **WAHA 2026.11.1, Core tier, WEBJS engine** (its OpenAPI document was read from the running image, and only endpoints in it are used).

## Read this first

- **It is not WhatsApp's official API.** WAHA drives WhatsApp Web with a linked device. WhatsApp's terms do not allow unofficial clients, and WAHA's own documentation says accounts can be blocked ("How to avoid blocking" in its docs). Use a number you can afford to lose, reply to people who wrote to you first, and do not send in bursts (this app limits each computer to 20 sends a minute). For anything critical, WAHA itself recommends an official provider.
- **Law-firm rules apply.** Do not use it to approach people who have not contacted the firm: that is solicitation (see [content-guidelines.md](../content-guidelines.md), Rule 135). Do not give legal advice in a message any more than anywhere else.
- **Cost:** WAHA Core is free and self-hosted, but needs a server of its own (it runs a browser; allow about 1 GB of memory). The free hosts used for the rest of the app do not provide that, so it is a cost decision. WAHA's paid tier (Plus) is not needed or assumed.
- **Media:** images and documents are sent through WAHA's `sendImage` and `sendFile`. Whether your WAHA tier accepts them depends on the tier; if WAHA refuses, the message is saved as "Not sent" with WAHA's reason. Check this with your own WAHA tier before relying on it.

## What it does

| Need                         | How                                                                                                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Link the number              | Admin: **Connect WhatsApp** creates the WAHA session (with the webhook set up); a QR code appears; scan it in WhatsApp, Linked devices.                  |
| Status                       | Connected, Connecting or Disconnected, with the detail (scan, failed, unreachable). Refreshes every 3 s while connecting, otherwise every 20 s.          |
| Reconnect / expiry           | **Reconnect** and **Restart** appear when the session failed or stopped. A session WhatsApp ended shows "The WhatsApp session ended or failed".          |
| Disconnect                   | Admin: **Disconnect** unlinks the number (WAHA logout and stop). Scan a new QR to use it again.                                                          |
| Incoming messages            | WAHA posts them to `POST /api/v1/whatsapp/webhook`; they are stored with sender, text, time and media details, and appear in the conversation.           |
| Sending                      | Staff: reply in a conversation, or **New message** to a number (checked with WAHA to be on WhatsApp). Text, with an optional PDF, JPG, PNG or Word file. |
| Delivery status              | Sending, Sent, Delivered, Read, or Not sent (with the reason), from WAHA's delivery marks.                                                               |
| Messages sent from the phone | Kept in the history too, so the conversation is complete.                                                                                                |

Staff and Admins can read and send; only Admins can link, restart or unlink the number. Lawyers and Clients have no access (the permission matrix test covers it).

## Environment variables

API (`server/.env`):

| Variable                | Required       | Meaning                                                                                                  |
| ----------------------- | -------------- | -------------------------------------------------------------------------------------------------------- |
| `WAHA_URL`              | to switch on   | WAHA's address as the API reaches it, for example `http://localhost:3001`. No path or trailing slash.    |
| `WAHA_API_KEY`          | with the above | Sent to WAHA as `X-Api-Key`. 32+ characters. A secret: never in `client/`, never sent to the browser.    |
| `WAHA_WEBHOOK_HMAC_KEY` | with the above | WAHA signs each webhook with it (HMAC SHA-512). 32+ characters, different from the API key. A secret.    |
| `WAHA_WEBHOOK_URL`      | no             | Where WAHA posts messages, as **WAHA** reaches it. Empty: `API_PUBLIC_URL` + `/api/v1/whatsapp/webhook`. |
| `WAHA_SESSION`          | no             | The WAHA session that holds the number. Default `default`.                                               |

The API refuses to start if `WAHA_URL` is set without both keys, or if they are equal. Generate each with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## Run it locally

1. Put the three variables in `server/.env`:
   ```
   WAHA_URL=http://localhost:3001
   WAHA_API_KEY=<generated>
   WAHA_WEBHOOK_HMAC_KEY=<generated, different>
   WAHA_WEBHOOK_URL=http://host.docker.internal:4000/api/v1/whatsapp/webhook
   ```
   (`API_PORT` is 4000 unless you changed it. The webhook address uses `host.docker.internal` because WAHA runs in Docker and the API on your computer.)
2. Start WAHA. This reads `WAHA_API_KEY` from `server/.env`, so the key is set once; it is bound to this computer only, with the dashboard off:
   ```bash
   docker compose up -d
   docker compose --env-file server/.env --profile waha up -d waha
   ```
3. `npm run dev`, sign in as an Admin (the demo one is in [docs/demo.md](../demo.md)), open **WhatsApp**, press **Connect WhatsApp**. After a few seconds a QR code appears.
4. On the phone: WhatsApp, Settings, **Linked devices**, **Link a device**, scan the code. The status changes to Connected with the number.
5. From another phone, send a message to that number: it appears in the list within seconds. Open it and reply; the ticks follow (Sent, Delivered, Read).

The WAHA container keeps the linked account in the `waha-sessions` volume, so it survives restarts. `docker compose --profile waha down -v` would delete it, and you would scan again.

## Production

- **Keep WAHA off the public internet.** WAHA's own security guide says so. Run it on the same private network as the API (or the same host), and let only the API reach it. If it must be reachable, put HTTPS and a firewall in front.
- **Use the API key.** Give WAHA the hashed form (`WAHA_API_KEY=sha512:<hash>` on the WAHA side; see WAHA's Security page), while the API keeps the plain key. Keep the dashboard off, or give it credentials, and do the same for Swagger.
- **The webhook must be reachable by WAHA**, not by the world: set `WAHA_WEBHOOK_URL` to the API's address as WAHA sees it. The API only accepts a request whose HMAC signature matches; WAHA retries failed ones (6 times, with growing delays), and a repeat is recognised by its event id and ignored.
- **Persist WAHA's volumes** (`/app/.sessions`, `/app/.media`) and back up `.sessions`: it is what keeps the number linked. Incoming media files are fetched through the API with the key, so staff never get WAHA's address or key.
- **Pin the WAHA version** (the compose file uses `latest-2026.11.1`) and read its changelog before upgrading; the payloads this app reads are from that version.
- Messages stay in MongoDB (`whatsappConversations`, `whatsappMessages`) until you remove them. There is **no retention policy or client-data export for WhatsApp yet**; decide one before using it with real clients, and mention WhatsApp on the Privacy page.
- The WhatsApp inbox is not tied to cases, so lawyers' case-assignment rules do not apply to it: that is why it is limited to Staff and Admins.

## Test it

Automated (no phone needed): `npm test -w @casebridge/server -- src/modules/whatsapp` (34 tests: session, QR, connect, disconnect, webhook signature and repeats, incoming and outgoing messages, media, delivery marks, failures, sends WAHA does not confirm, access) and `npm test -w @casebridge/client -- src/features/whatsapp` (11 tests).

By hand, with a linked phone:

1. **WAHA connectivity:** the status card says Connected (or "cannot be reached" if the address or key is wrong).
2. **QR and connect / disconnect:** as in "Run it locally"; **Disconnect** returns to "No WhatsApp number is linked yet".
3. **Text:** New message to a number on WhatsApp; it arrives, and the status moves to Delivered and Read.
4. **Media:** attach a JPG or PDF and send; if your WAHA tier refuses, the history shows "Not sent" and the reason.
5. **Incoming and webhook:** send to the number from another phone; check `whatsappEvents` has an `evt_...` entry per event and that a repeat is not stored twice.
6. **Errors:** stop the WAHA container: the status says it cannot be reached and sending is refused; start it again and the page recovers.

## When WAHA answers 500 but the message arrived

WAHA's WhatsApp Web engine sometimes fails _after_ a message has gone out, most often in the first minutes after linking a phone ("Execution context was destroyed"). The app then shows "WhatsApp did not confirm this message. It may still have been delivered: check the phone." and, when WAHA reports the message it sent, links it and shows the real status (Sent, Delivered, Read). If the phone shows no such message it really was not sent: wait a minute or press **Restart** (the phone stays linked) and send once more. Send only one attempt at a time.

## Testing status

- **Automated:** the server tests cover the session, QR, connect and disconnect, webhook signatures and repeats, incoming and outgoing messages, media, delivery marks, failures and access. The client tests cover the page.
- **Against a real WAHA 2026.11.1 container:** creating, starting, restarting, stopping and logging out a session; the QR code shown in the app (English, Urdu and a phone-sized screen); WAHA's signed webhooks accepted by the API; errors for a wrong key, an unreachable server and a session that is not working.
- **With a linked phone:** linking by QR, receiving messages, and sending text.
- **Not yet verified:** sending images and documents, which depends on the WAHA tier. Treat the first real attachment you send as the final check.
