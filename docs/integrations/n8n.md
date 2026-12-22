# n8n automations

Optional background automations for the website. With them off (the default) nothing changes.

| #   | Workflow                     | Starts when                           | What it does                                                                           |
| --- | ---------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | New Contact Enquiry          | A visitor sends the contact form      | Emails the lawyer the details, emails the visitor an acknowledgement with a reference. |
| 2   | Consultation Request         | A consultation is booked              | Emails the lawyer the visitor, time and note.                                          |
| 3   | Appointment Reminders        | Every 15 minutes                      | Emails the visitor 24 hours and 2 hours before. Never for cancelled bookings.          |
| 4   | WhatsApp Lawyer Notification | A new enquiry (only if you set it up) | WhatsApp message with the visitor's name, category and a link to the dashboard.        |
| 5   | Daily Summary Email          | Every day at 08:00 (Asia/Karachi)     | New enquiries, new consultations, upcoming consultations, enquiries still waiting.     |

Workflow files: [`n8n/workflows/`](../../n8n/workflows/).

## How it fits together

```
website form ─► API saves it ─► API queues an event ─► tells n8n (POST webhook, header token)
                                                          │
n8n ─► POST /internal/automation/events/:id/claim  ◄──────┘   (API token; returns the details)
   ─► sends the emails / WhatsApp
   ─► POST /internal/automation/events/:id/complete
```

- **The website never waits for n8n.** The enquiry or booking is saved first. If n8n is down, the form still works, and the API retries the event (1, 5, 15, 60 and 240 minutes later, then gives up and marks it `failed`). Retries run with the existing due-jobs run every 5 minutes.
- **No personal data is sent in the webhook.** It carries only an event id. n8n then fetches the details over an authenticated call.
- **No duplicate runs.** One event per record and kind (a database rule). n8n's first step "claims" the event; a repeat or a second execution gets `409` and stops.
- **Delivery is at least once.** If a workflow fails part-way, the claim expires after 10 minutes and the event is sent again, so the lawyer could receive an email twice. It is never silently lost.
- **Reminders** are claimed by the API in one atomic step per reminder, so none is handed out twice. A failed email gives the reminder back, and the next run (15 minutes later) retries it. The 24-hour reminder is sent when the consultation is 22 to 24 hours away, the 2-hour one when it is 1 to 2 hours away. A consultation booked inside a window skips that reminder. Times are shown in Asia/Karachi, the firm's time zone.
- **Consultations are never confirmed by n8n.** The website only offers times that are free, holds the chosen one, and confirms it itself. Workflow 2 only reports it.

### Emails that already exist, and what this changes

The website already emails a booking's visitor (with their private manage link and a calendar file) and the lawyer. Those stay, because the manage link is a secret that should not pass through n8n. So **workflow 2 does not email the visitor**, to avoid sending two confirmations. Workflow 2 emails the address in `AUTOMATION_NOTIFY_EMAIL` (the firm inbox). If that is also the assigned lawyer, they get this notice and the built-in one.

The built-in 24-hour reminder email is switched off while n8n sends reminders (`N8N_REMINDERS=true`), so visitors do not get three.

## 1. Run n8n

**Quickest, on this computer:** `npm run n8n:local` starts n8n, adds the settings to `server/.env` and loads the credentials and workflows (Mailpit receives the emails). Then restart `npm run dev`. The rest of this guide is for production or a manual set-up.

Self-hosted n8n is free. n8n Cloud is a paid plan: avoid it unless you want it.

**Locally, with Docker** (included in `docker-compose.yml`, off by default):

```bash
docker compose up -d
docker compose --profile n8n up -d n8n
```

Open http://localhost:5678 and create the owner account the first time.

**Elsewhere:** the workflows were tested on n8n 3.6.8, the version pinned in `docker-compose.yml`. It must be reachable from the API (for events) and must reach the API (for details). Use HTTPS in production. Everything below is the same.

## 2. Environment variables (API, `server/.env`)

Generate each secret with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. The two tokens must differ.

| Variable                  | Required       | Meaning                                                                                                                                              |
| ------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `N8N_WEBHOOK_BASE_URL`    | to switch on   | Where n8n runs, for example `http://localhost:5678`. No path, no trailing slash. Empty = automations off.                                            |
| `N8N_WEBHOOK_TOKEN`       | with the above | The API sends it to n8n's webhooks (header `x-casebridge-token`). 32+ characters.                                                                    |
| `N8N_API_TOKEN`           | with the above | n8n sends it to the API as `Authorization: Bearer ...`. 32+ characters, different from the first.                                                    |
| `N8N_API_BASE_URL`        | no             | The address n8n uses to reach the API, if not `API_PUBLIC_URL`. With n8n in Docker and the API on your computer: `http://host.docker.internal:4000`. |
| `API_PUBLIC_URL`          | in production  | The API's public address, for example `https://api.example.pk`.                                                                                      |
| `AUTOMATION_NOTIFY_EMAIL` | no             | Where enquiry, booking and summary emails go. Empty = the firm email in Admin, Settings.                                                             |
| `N8N_REMINDERS`           | no             | Default `true`: n8n sends reminders and the built-in 24-hour email is off. `false` keeps the built-in one.                                           |
| `AUTOMATION_WHATSAPP_TO`  | for WhatsApp   | The lawyer's number with country code, for example `+923001234567`. Leave empty until section 5 is done.                                             |

The API refuses to start if `N8N_WEBHOOK_BASE_URL` is set without both tokens, or if they are equal. Nothing here goes in `client/`.

## 3. Credentials in n8n

In n8n, **Credentials, Create credential**. Names must match exactly so the imported workflows find them.

| Name                       | Type        | Settings                                                                                   |
| -------------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| `CaseBridge webhook token` | Header Auth | Name `x-casebridge-token`, Value = `N8N_WEBHOOK_TOKEN`.                                    |
| `CaseBridge API token`     | Header Auth | Name `Authorization`, Value = `Bearer ` followed by `N8N_API_TOKEN` (with the space).      |
| `CaseBridge SMTP`          | SMTP        | Your mail server (see below).                                                              |
| `WhatsApp Cloud API token` | Header Auth | Only for workflow 4: Name `Authorization`, Value = `Bearer ` followed by the access token. |

**Email.** Use the same SMTP account the website uses (`SMTP_*` in `server/.env`). Locally, Mailpit: host `mailpit` if n8n runs in Docker (otherwise `localhost`), port `1025`, no user or password, SSL off. Read the messages at http://localhost:8025. In production use your real provider (a free tier such as Brevo or your own mailbox). Many providers only allow a From address they have verified.

## 4. Import the workflows

1. In n8n: **Workflows, Import from file**, once for each file in `n8n/workflows/`. (Or from a terminal inside the n8n container: `n8n import:workflow --separate --input=<folder>`.)
2. Open each workflow and:
   - choose the credentials in the nodes that show a warning;
   - in every **Send Email** node, set the **From** address to one your SMTP account may send as (the files say `no-reply@yourdomain.example`);
   - in workflows **3** and **5**, replace `https://api.yourdomain.example` with your API address as n8n sees it (in Docker locally: `http://host.docker.internal:4000`).
3. **Activate** workflows 1, 2, 3 and 5. Leave 4 inactive until section 5. Webhook workflows only receive events once active.

The webhook addresses are fixed. The API calls `N8N_WEBHOOK_BASE_URL` plus:

| Workflow                       | Path                                         |
| ------------------------------ | -------------------------------------------- |
| 1 New Contact Enquiry          | `/webhook/casebridge-enquiry-created`        |
| 2 Consultation Request         | `/webhook/casebridge-consultation-requested` |
| 4 WhatsApp Lawyer Notification | `/webhook/casebridge-enquiry-whatsapp`       |

(The `/webhook-test/...` addresses only work while you press "Listen for test event" in the editor. The API always uses the production ones, so activate the workflow.)

## 5. WhatsApp (workflow 4)

Uses Meta's official **WhatsApp Business Platform (Cloud API)**. It needs a Meta business account, which cannot be created for you. The first conversations each month are free, but check Meta's current pricing and policies: a business-started message must use an approved template. This is the "say so before a card or paid plan" item: nothing has been signed up for.

1. At https://developers.facebook.com create an app of type Business, add the **WhatsApp** product, and note the **Phone number ID** and a permanent **access token** (a System User token; the temporary one expires in 24 hours).
2. In WhatsApp Manager create a **Utility** message template named exactly `new_enquiry`, language English, body:
   `New enquiry from {{1}} ({{2}}). View it: {{3}}`
   Wait for approval.
3. Add the lawyer's number as a test recipient (while the account is in development mode), or complete business verification.
4. In n8n create the `WhatsApp Cloud API token` credential. In workflow 4, open **Send WhatsApp message** and replace `YOUR_PHONE_NUMBER_ID` in the URL.
5. Set `AUTOMATION_WHATSAPP_TO` in `server/.env`, restart the API, and activate workflow 4.

Without credentials, leave `AUTOMATION_WHATSAPP_TO` empty: the API then queues no WhatsApp events and nothing fails.

The message contains the visitor's name, so it is personal data sent to Meta. Keep it to what the lawyer needs; the enquiry text is not sent.

## 6. Testing

Start the API and n8n, with the Mailpit inbox open at http://localhost:8025.

1. **New Contact Enquiry.** Send the contact form on the website (or `POST /api/v1/public/enquiries`). Within seconds Mailpit shows "New enquiry ENQ-XXXXXX ..." to the notify address and "We received your enquiry (ENQ-XXXXXX)" to the visitor. Re-running the same event does nothing (a second claim returns 409).
2. **Consultation Request.** Book a time on `/book`. You get the website's own two emails and the n8n "New consultation CON-XXXXXX ..." email. A booking cancelled before n8n runs sends nothing.
3. **Reminders.** Book a consultation, then in the database set its `start` about 23 hours ahead (or 90 minutes for the 2-hour one), and clear `reminder24SentAt` / `reminder2SentAt`. Within 15 minutes (or press **Execute workflow** on workflow 3) the visitor email arrives once. Running again sends nothing. Cancel the consultation and move its time again: nothing is sent.
4. **WhatsApp.** With section 5 done, send an enquiry; the lawyer's phone shows the template message. In n8n's **Executions** you can see the request and Meta's answer.
5. **Daily summary.** Open workflow 5 and press **Execute workflow**. The email lists the counts and the next 7 days.
6. **n8n down.** Stop n8n, send the contact form: the visitor still sees success and the enquiry is in the admin list. Start n8n; within about 5 minutes the due-jobs run delivers the event and both emails go out. (Locally, set `JOBS_ENABLED=true` or call `POST /internal/jobs/run` with the `x-jobs-secret` header.)

Check where events stand: collection `automationevents` (`pending` not yet accepted by n8n, `delivered`, `claimed`, `done`, `failed` after 6 attempts). Events are deleted after 30 days.

## Security notes

- Webhooks use Header Auth; the API refuses `/internal/automation/*` without the API token, and answers 404 when automations are off. The tokens are only in `server/.env` and n8n's credential store.
- The API address in the webhook body comes from the API itself (`N8N_API_BASE_URL` or `API_PUBLIC_URL`). Do not expose n8n's webhooks without the header token.
- Emails are plain text, so a visitor's message cannot inject HTML or links styled as the firm's.
- The acknowledgement says it is not legal advice and creates no lawyer-client relationship, in line with the project's content rules. Edit the wording only within those rules.
- Restrict who can open the n8n editor: it holds the SMTP and WhatsApp credentials.

## Troubleshooting

| Symptom                            | Look at                                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| No email, event stays `pending`    | `lastError` on the event. Wrong `N8N_WEBHOOK_BASE_URL`, workflow not active, or wrong token.               |
| Event `delivered` but nothing else | n8n Executions: the claim step failing means the API address or API token is wrong.                        |
| n8n says `403` on the webhook      | The `CaseBridge webhook token` credential does not match `N8N_WEBHOOK_TOKEN`.                              |
| Claim returns `401`                | `CaseBridge API token` must be `Bearer <token>`.                                                           |
| Claim returns `404`                | Automations are off in the API (tokens or URL missing), or the id is wrong.                                |
| Reminders never arrive             | Workflow 3 active? `N8N_REMINDERS=true`? The consultation must be `confirmed` and 1-2 or 22-24 hours away. |
