# Live chat with Chatwoot

An optional live-chat widget so visitors and clients can talk to the firm's staff in real time. Off until you set two variables in `client/.env`.

It is separate from the site's own assistant (the "Questions and booking" button), which answers booking and office-hours questions and books consultations. The Chatwoot button sits on the opposite side of the screen (bottom left, or bottom right in Urdu) so the two never overlap.

## Cost, before you start

Chatwoot is either **self-hosted** (open source, but it needs its own server with PostgreSQL and Redis, roughly 2 GB of memory: not something the free hosts listed in [architecture.md](../architecture.md) provide) or **Chatwoot Cloud** (a paid plan after a trial). Neither fits a free-tier-only budget, so enabling live chat is a deliberate choice. The widget code does nothing until it is configured.

## Run Chatwoot on your laptop (Docker)

```bash
npm run chatwoot:local
```

This makes `chatwoot/.env` with random secrets (never committed), downloads the images (about 2 GB, once), prepares the database and starts Chatwoot at http://localhost:3000. It needs about 2 GB of free memory. Chatwoot's own emails (agent invitations, password resets) go to Mailpit at http://localhost:8025. Stop it with `docker compose --profile chatwoot stop`. On the first visit Chatwoot asks you to create the administrator account; sign-up is closed for anyone else.

## How it works

```
Browser ── loads ──► {CHATWOOT_BASE_URL}/packs/js/sdk.js        (only the public website token)
   │
   └── signed in? ─► GET /api/v1/support/chat-identity ──► API (session required)
                      { identifier, name, email, hash }        hash = HMAC-SHA256(user id, CHATWOOT_IDENTITY_KEY)
   └── widget.setUser(identifier, { name, email, identifier_hash })
```

- **One script, loaded once.** `ChatwootWidget` (in `client/src/features/support/`) is mounted in `RootLayout`. It adds the script the first time a page that shows the widget is opened, never on the others, and never twice. Moving between pages does not reload it: it only shows or hides the button.
- **Where it shows:** the website and the client portal. It is left out of `/book`, `/pay` (those keep their corners free) and `/app` (the staff area).
- **Anonymous visitors** just chat. Chatwoot gives them a contact of its own.
- **Signed-in people** are identified with their name, email and user id, **from the API, never from the browser**. The API reads them from the session and signs the id with a key that stays on the server. Chatwoot, with identity validation on, refuses an identity whose signature is wrong, so nobody can open the widget claiming to be another person's email and read their conversation. If the API has no key (`CHATWOOT_IDENTITY_KEY` empty) it returns no signature and the widget keeps the visitor anonymous rather than send an unsigned identity.
- **Changes of person.** Identity is sent again if the name or email changes. When someone signs out, the next page tells Chatwoot to reset, so the next visitor does not inherit their conversation.
- **Language:** English or Urdu, following the site; the widget's own texts use Chatwoot's translations.
- **If Chatwoot is down, blocked, or the address is wrong:** the script fails quietly, is not tried again until the page is reloaded, and the site is unaffected.

## Variables

| Variable                 | Where         | Secret? | Meaning                                                                                               |
| ------------------------ | ------------- | ------- | ----------------------------------------------------------------------------------------------------- |
| `CHATWOOT_BASE_URL`      | `client/.env` | No      | Where Chatwoot runs, for example `https://chat.example.pk`. Empty: no live chat.                      |
| `CHATWOOT_WEBSITE_TOKEN` | `client/.env` | No      | The inbox's website token. Public by design: it only identifies the inbox.                            |
| `CHATWOOT_IDENTITY_KEY`  | `server/.env` | **Yes** | The inbox's identity-validation token. Never in `client/`. Empty: signed-in people chat as anonymous. |

The two client variables are read under exactly these names (no `VITE_` prefix): `client/vite.config.ts` lists them, and only them, in `envPrefix`. Add them to the host's environment for the production build, because Vite bakes them in when it builds.

## Get the website token and set up the inbox

1. In Chatwoot: **Settings, Inboxes, Add Inbox, Website**. Enter a name and the website's domain, and create it. Add your agents when asked.
2. Open the inbox, **Settings, Configuration**. The "Messenger Script" shows `websiteToken: '...'`. That value is `CHATWOOT_WEBSITE_TOKEN`. The address Chatwoot is served from is `CHATWOOT_BASE_URL`. Ignore the script itself: the site loads it.
3. Same tab: turn on **Enforce user identity validation** and copy the **Identity validation token** into `CHATWOOT_IDENTITY_KEY` in `server/.env`. Restart the API.
4. **Settings, Widget Builder** (same inbox):
   - Widget colour: `#14284b` (the site's primary colour).
   - Welcome heading and tagline. Suggested, within the project's content rules ([content-guidelines.md](../content-guidelines.md): no promotion, no advice):
     - Heading: `Chat with the office`
     - Tagline: `Ask about office hours, booking or how to reach us. We cannot give legal advice in this chat.`
   - Position and dark mode are set by the site; the colour and welcome text are set here, because Chatwoot only reads them from the inbox.
5. **Business hours** and an out-of-hours message (same inbox) so visitors know when to expect a reply. The pre-chat form can be left off: signed-in people are already identified.
6. Chatwoot answers should follow the same rules as the site: no legal advice, no promises about outcomes.

## Test locally

Without a Chatwoot server, the integration is covered by `npm test -w @casebridge/client -- src/features/support` and `npm test -w @casebridge/server -- src/modules/support`.

With a Chatwoot server (see Chatwoot's self-hosting docs; its Docker Compose set-up is the easiest locally):

1. Create the inbox as above, with the domain `localhost`.
2. `client/.env`: `CHATWOOT_BASE_URL=http://localhost:3000` (your Chatwoot address) and `CHATWOOT_WEBSITE_TOKEN=<token>`. `server/.env`: `CHATWOOT_IDENTITY_KEY=<token>`.
3. `npm run dev`, open http://localhost:5173. A round button appears at the bottom left. Send a message and answer it from the Chatwoot dashboard.
4. Anonymous: the conversation's contact is a random visitor name.
5. Signed in (for example the demo client in [docs/demo.md](../demo.md), after `npm run seed:demo`): open `/portal`. The contact in Chatwoot shows the client's name and email. Sign out and open the site again: a new anonymous contact.
6. Check `/book`, `/pay/...` and `/app`: no button. Check a phone-sized window and the Urdu version.
7. The browser console should show no errors from the widget.

## Production

- Set the two client variables in the web host (Vercel) and rebuild; set `CHATWOOT_IDENTITY_KEY` on the API host and restart it.
- Put the site's exact address in the inbox's domain setting, and use HTTPS for Chatwoot.
- **If you add a Content-Security-Policy** (the security review recommends one), allow the Chatwoot address in `script-src`, `style-src`, `img-src`, `connect-src` (including `wss://` for live updates) and `frame-src`.
- **Privacy page:** Chatwoot sets cookies in the visitor's browser and stores what they write, and for signed-in people their name and email, on the Chatwoot server. The Privacy page should say so. Add that wording to the Privacy page before enabling live chat.
- Agents see client names and emails in the inbox: give accounts only to people who may.
