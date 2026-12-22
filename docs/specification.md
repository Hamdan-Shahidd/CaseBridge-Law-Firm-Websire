# CaseBridge: Functional Specification

## 1. Overview

CaseBridge is a law firm website and client portal for small and mid-size Pakistani law firms (2–20 lawyers). It is built on the MERN stack (MongoDB, Express, React, Node.js). Python is used only for a separate AI service that runs the chatbot and drafting features.

The must-have features make a complete, demo-ready system. The good-to-have features are added only after the must-haves work end to end.

### Users and roles

| Role | Who | What they do |
| --- | --- | --- |
| Visitor | Anyone on the public website | Reads practice areas and lawyer profiles, sends an enquiry, books a consultation |
| Client | A person or business with an open case | Uses the portal: case timeline, next hearing, document uploads, messages, invoices |
| Lawyer | Partner or associate | Manages own cases, hearings, consultations, tasks and notes |
| Staff | Clerk or receptionist | Handles intake and conflict checks, the hearing calendar and document requests |
| Admin | Firm owner or office manager | Manages users, roles, site content, settings and the activity log |

### Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React + Vite + TypeScript, Tailwind CSS, shadcn/ui components, React Router, TanStack Query, React Hook Form + Zod | Fast builds, typed code, accessible ready-made components, clean data fetching and form validation |
| Backend | Node.js (LTS) + Express + TypeScript, Mongoose, Zod validation | Standard MERN backend with typed, validated requests |
| Database | MongoDB Atlas (free tier for development) | Hosted MongoDB with no server to manage |
| Auth | JWT access token + refresh token in httpOnly cookies, bcrypt password hashing, role-based middleware | Secure sessions without storing tokens in the browser's JavaScript |
| Files | Multer + S3-compatible storage (Cloudinary or local disk in development) | Private document uploads checked against case access |
| Jobs | node-cron (or BullMQ + Redis later) | Sends reminders and hearing alerts on a schedule |
| AI service | Python + FastAPI, an LLM API with tool calling | Chatbot and drafting only; talks to the Express API, never to MongoDB directly |
| Payments | Safepay sandbox (good to have) | Cards, JazzCash and Easypaisa in rupees |
| Email | Nodemailer with an SMTP provider (Resend, Brevo or Gmail SMTP for testing) | Confirmations, reminders and alerts |
| Testing | Vitest + React Testing Library, Supertest, Playwright, pytest | Unit, API, end-to-end and AI-service tests |
| DevOps | Git + GitHub, GitHub Actions, Docker Compose; deploy the frontend to Vercel and the API and AI service to Render or Railway | Free or low-cost hosting |

## 2. Architecture

```text
 Browser ──► Express API ──► MongoDB
               │   ▲
               │   └─ /internal/* ─── FastAPI AI service ──► LLM provider
               ├──► SMTP provider      (email)
               ├──► Object storage     (documents)
               └──► Safepay            (payments)
```

The browser only ever calls the Express API. Express owns every business rule and the database; the Python service handles AI and reaches data only through Express's internal endpoints.

### Folder structure

```text
casebridge/
├─ client/              React + Vite app: pages/, components/, hooks/, api/
├─ server/              Express API: routes/, controllers/, services/, models/, middleware/, jobs/, tests/
├─ ai-service/          FastAPI app: app/main.py, tools/, prompts/, tests/
├─ docs/                this specification, architecture, conventions, integration guides
└─ docker-compose.yml   MongoDB + Mailpit for development
```

## 3. Must-have functionality

These eleven modules make a complete system you can demo. Each ends with the checks that prove it is done.

### M1. Accounts, login and roles

- Staff accounts are created by an Admin (no public sign-up for staff).
- Clients get an invite email with a one-time link to set a password; visitors who book a consultation can create a client account.
- Login with email and password; "forgot password" sends a reset link that expires in 30 minutes.
- Five roles: Visitor (not logged in), Client, Lawyer, Staff, Admin. Every API route checks the role.
- Account lock for 15 minutes after 5 failed logins.

Done when: a Client cannot open any staff page or another client's case, even by typing the URL or calling the API directly.

### M2. Public website

- Pages: Home, About, Practice areas (one page each), Lawyers, Legal updates, Contact, Disclaimer, Privacy.
- Lawyer directory with search by practice area and city; each profile shows courts, education, languages and a "Book a consultation" button.
- Legal updates (articles) written by staff in the admin panel, with draft and published states.
- Contact form with enquiry type (family, property, corporate, criminal, other); the enquiry lands in the staff inbox.
- Every page is factual: no "best lawyer" wording, rankings or win-rate claims (see section 6).
- Mobile-first, fast, with SEO tags and schema.org `LegalService` structured data.

Done when: an Admin can add a practice area or article without touching code, and the site scores 90+ for accessibility in Lighthouse.

### M3. Consultation booking

- Lawyers set weekly working hours, slot length (30 or 60 minutes), breaks and days off.
- Visitors pick a practice area or lawyer, then a date and an open slot, in-person or online.
- The chosen slot is held for 10 minutes while the visitor fills in a short form (name, phone, email, issue summary).
- Double-booking is impossible: the database enforces one booking per lawyer per slot.
- Confirmation email with an add-to-calendar (.ics) file, then a reminder 24 hours before.
- Visitors can reschedule or cancel from a link in the email, up to 24 hours before.

Done when: two people booking the same slot at the same moment results in one booking and one "slot just taken" message.

### M4. New-client intake and conflict check

- Staff turn a consultation or enquiry into an intake record: client details, opposing party names, case type, short facts.
- Conflict check: the app searches all existing clients and opposing parties for similar names (fuzzy match) and lists any hits.
- A Lawyer must mark the check "No conflict" or "Conflict found" before a case can be opened.
- Opening a case sends the client a portal invite.

Done when: entering an opposing party who is already a client shows a warning, and the case cannot be opened until a Lawyer clears it.

### M5. Case management

- Case record: case number, title, court, judge, case type, status (Open, On hold, Closed), assigned lawyers, parties, notes.
- Case timeline of events: filed, hearing held, order passed, document received, and so on.
- Case documents with folders and version history; each file is marked "shared with client" or "internal".
- Internal notes visible only to staff.
- Search and filters by status, court, lawyer and client.

Done when: a Lawyer sees only the cases assigned to them (Admins see all), and internal notes never appear in the client portal.

### M6. Hearing calendar and automatic alerts

- A hearing belongs to a case: date, time, court, purpose, outcome.
- Calendar views by day, week and month, filtered by lawyer or court.
- When a hearing is postponed, staff enter the new date and reason; the old date is kept in history.
- Every new or changed hearing date sends the client an email straight away.
- Reminders go to the lawyer and client the day before each hearing.

Done when: changing a hearing date in the calendar produces an email to the right client within one minute, and the change shows on the case timeline.

### M7. Client portal

- My cases list, then each case's timeline with the next hearing date shown first.
- Document checklist: staff request items (for example "CNIC copy", "Property papers"); the client uploads each one; staff accept it or reject it with a reason.
- Secure messages with the case team, with file attachments.
- Shared documents to download.
- Consultation history.

Done when: a client can finish a 3-item checklist from a phone, and staff see the status change on their side.

### M8. Tasks

- Tasks linked to a case: title, assignee, due date, priority, status.
- "My tasks" list and overdue highlighting.
- Email to the assignee when a task is assigned.

Done when: a clerk can see every task due this week across all their cases on one screen.

### M9. Notifications

- Email for: booking confirmation and reminder, portal invite, hearing date set or changed, hearing reminder, document requested, document rejected, new message, task assigned.
- In-app notification bell for logged-in users.
- All emails come from editable templates.

Done when: every event above sends exactly one email, and a failed send is retried and logged.

### M10. Admin panel and activity log

- Manage users and roles, practice areas, lawyer profiles, articles, office hours and firm details.
- Activity log: who viewed, created, changed or deleted any case, document or user, and when.
- Deactivate (never hard-delete) users and cases.

Done when: opening a client document creates a log entry with the user, time and file.

### M11. Dashboards

- Lawyer and staff home: today's hearings, upcoming consultations, overdue tasks, documents waiting for review, new enquiries.
- Admin home: counts of open cases, consultations this month and new enquiries.
- Client home: next hearing, outstanding documents, unread messages.

Done when: each role lands on its own dashboard after login.

## 4. Good-to-have functionality

Build these only after every must-have passes its checks. The AI features live in the Python service; everything else stays in Node.js.

### G1. Online payments (Safepay)

- Consultation fee at booking (full fee or a deposit, set by the Admin) and online payment of invoices.
- Flow: the Express API creates a Safepay checkout, the client pays by card, JazzCash or Easypaisa, and a signed webhook marks the payment as paid.
- The slot stays held only while payment is pending; unpaid holds expire after 10 minutes.
- Refunds for cancellations made more than 24 hours ahead.
- A "demo payment" switch in settings, so the demo works even without sandbox access.

### G2. AI chatbot (Python service)

- A chat widget on the public site that answers common questions (fees, office hours, which practice area handles what) from an FAQ list the Admin manages.
- Books consultations through tool calling: `get_open_slots`, `hold_slot`, `create_booking`. The bot only repeats slots the API returns; it never invents times.
- Hard rule: no legal advice. Questions such as "Will I win my case?" get a fixed reply that suggests booking a consultation.
- Every conversation is saved so staff can review it; an "Ask a person" button creates an enquiry.

### G3. AI document drafting (Python service)

- Templates for a legal notice, an affidavit, a wakalatnama and a fee agreement, filled with the case and client details.
- The AI writes a first draft; it is saved as "Draft, needs lawyer review" and can't be shared with a client until a Lawyer approves it.
- Optional: when a client uploads a file, the AI checks whether it looks like the requested document and flags a likely mismatch for staff.

### G4. SMS and WhatsApp alerts

- Hearing changes and reminders sent by SMS or WhatsApp as well as email, using the client's chosen channel.
- Built behind one `notify()` function so a new channel needs no changes elsewhere.

### G5. Urdu and English

- Language switch on every page using i18next, with right-to-left layout for Urdu.
- Email templates in both languages, sent in the client's chosen language.

### G6. Billing and reports

- Time entries per case, fee agreements, PDF invoices, payment status.
- Reports: open cases by status, hearings per week, lawyer workload, revenue by month, consultation-to-case conversion.

### G7. Extras

- Two-step login (authenticator app) for staff.
- Video consultation links created automatically for online bookings.
- Deadline alerts, for example the last day to file an appeal, entered by a lawyer and reminded in advance.
- "Find the right lawyer" questionnaire that sends visitors to a practice area.
- An agent-ready booking endpoint so outside AI assistants can request a consultation, which staff then confirm.

## 5. Data model and API

MongoDB holds 19 must-have collections; 4 more arrive with the good-to-haves. All collections get `createdAt` and `updatedAt`, and records are deactivated rather than deleted.

### MongoDB collections

| Collection | Key fields | Notes |
| --- | --- | --- |
| users | name, email, passwordHash, role, phone, language, isActive, failedLogins, lockUntil | Unique index on email |
| lawyerProfiles | userId, slug, bio, practiceAreaIds, city, courts, education, languages, photoUrl, isPublished | Public directory data |
| practiceAreas | name (en, ur), slug, description, order | Managed by Admin |
| articles | title, slug, body, authorId, status, publishedAt | Draft or published |
| availability | lawyerId, weeklyHours \[{day, start, end}\], slotMinutes, breaks, daysOff | One per lawyer |
| consultations | lawyerId, start, end, mode, status, holdExpiresAt, visitor {name, email, phone}, clientId, summary | Partial unique index on {lawyerId, start} while status is held or confirmed; TTL clean-up of expired holds |
| enquiries | type, name, email, phone, message, source, status | Source = form or chatbot |
| clients | userId, kind (person or business), name, aliases, phone, email | Names and aliases indexed for conflict search |
| intakes | clientId, opposingParties, caseType, facts, conflictHits, conflictDecision, decidedBy, decidedAt | Case can't open until decided |
| cases | caseNumber, title, court, judge, type, status, clientIds, lawyerIds, opposingParties, openedAt, closedAt | Lawyers see only their own |
| hearings | caseId, dateTime, court, purpose, outcome, status, history \[{oldDate, newDate, reason, changedBy}\] | A date change triggers alerts |
| caseEvents | caseId, type, title, date, visibleToClient | The case timeline |
| documents | caseId, folder, storageKey, fileName, mimeType, size, version, visibility, uploadedBy | visibility = client or internal |
| documentRequests | caseId, clientId, items \[{label, status, documentId, rejectReason}\], dueDate | The client checklist |
| messages | caseId, senderId, body, attachmentIds, readBy | Per-case thread |
| tasks | caseId, title, assigneeId, dueDate, priority, status |  |
| notifications | userId, type, data, channel, deliveryStatus, readAt | In-app bell and email log |
| auditLogs | userId, action, entity, entityId, ip, at | Append-only |
| emailTemplates | key, subject (en, ur), body (en, ur) | Editable by Admin |
| payments, invoices, timeEntries, chatSessions | (good to have) | Added with G1, G2 and G6 |

### REST API (prefix `/api/v1`)

| Area | Endpoints | Who |
| --- | --- | --- |
| Auth | `POST /auth/login`, `/auth/logout`, `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/accept-invite`; `GET /auth/me` | Everyone |
| Public site | `GET /public/practice-areas`, `/public/lawyers?area=&city=`, `/public/lawyers/:slug`, `/public/articles`; `POST /public/enquiries` | Visitors |
| Booking | `GET /public/lawyers/:id/slots?date=`; `POST /bookings/hold`; `POST /bookings/:id/confirm`; `PATCH /bookings/:id/reschedule`; `POST /bookings/:id/cancel` | Visitors (signed link for changes) |
| Intake | `POST /intakes`; `POST /intakes/:id/conflict-check`; `PATCH /intakes/:id/decision`; `POST /intakes/:id/open-case` | Staff, Lawyer |
| Cases | `GET /cases`, `POST /cases`, `GET /cases/:id`, `PATCH /cases/:id`, `GET /cases/:id/timeline` | Lawyer, Staff, Admin |
| Hearings | `GET /hearings?from=&to=&lawyer=`; `POST /cases/:id/hearings`; `PATCH /hearings/:id` | Lawyer, Staff |
| Documents | `POST /cases/:id/documents`; `GET /documents/:id/download`; `POST /cases/:id/document-requests`; `PATCH /document-requests/:id/items/:itemId` | Staff, Lawyer; Client for own uploads |
| Messages | `GET /cases/:id/messages`, `POST /cases/:id/messages` | Case team and the case's clients |
| Tasks | `GET /tasks?mine=true`; `POST /cases/:id/tasks`; `PATCH /tasks/:id` | Lawyer, Staff |
| Client portal | `GET /portal/cases`, `GET /portal/cases/:id` (client-safe view, no internal notes) | Client |
| Notifications | `GET /notifications`; `PATCH /notifications/:id/read` | Logged-in users |
| Admin | CRUD on `/admin/users`, `/admin/practice-areas`, `/admin/articles`, `/admin/settings`, `/admin/email-templates`; `GET /admin/audit-logs` | Admin |
| AI (proxy) | `POST /ai/chat`, `POST /ai/drafts` (Express forwards to the Python service) | Visitors (chat), Lawyer (drafts) |
| Payments | `POST /payments/checkout`; `POST /payments/webhook/safepay` | Visitor, Client; Safepay |

The Python service exposes only `POST /chat`, `POST /draft` and `GET /health`. When the chatbot needs data, it calls internal Express endpoints (`/internal/slots`, `/internal/bookings/hold`) with a service token, so all business rules stay in one place.

## 6. Non-functional requirements

Security and confidentiality come first, because a law firm's files are among the most sensitive data a small business holds.

| Area | Requirement |
| --- | --- |
| Security | Follow the OWASP Top 10: helmet headers, CORS allowlist, rate limiting on login and booking, Zod validation on every request, protection against NoSQL injection, httpOnly + SameSite cookies, secrets only in environment variables |
| Files | Allow only PDF, JPG, PNG and DOCX up to 10 MB; random storage names; downloads through short-lived signed links after an access check |
| Privacy | Store the minimum personal data; clients can download their data; internal notes never reach the portal; demo uses made-up data only |
| Audit | Every view or change of a case, document or user is written to `auditLogs` |
| Performance | Common API calls answer in under 500 ms at the 95th percentile on test data; lists are paginated; indexes on every filter field; Lighthouse mobile performance 80+ |
| Accessibility | WCAG 2.2 AA: keyboard navigation, visible focus, labels on every field, 4.5:1 text contrast, right-to-left layout for Urdu; Lighthouse accessibility 90+ |
| Reliability | Health-check endpoints for both services; email sends retried 3 times and logged; daily database backups (Atlas) |
| Browsers | Latest two versions of Chrome, Edge, Firefox and Safari, including Chrome on Android |
| Code quality | TypeScript strict mode, ESLint + Prettier, 70%+ test coverage on backend services, CI must pass before merge |

### Rules specific to a Pakistani law firm

- **No solicitation:** Rule 135 of the Pakistan Legal Practitioners and Bar Councils Rules, 1976 prohibits soliciting work through advertising. Public pages stay factual, with no "best lawyer" wording, rankings, testimonials used as advertising or win-rate claims.
- **No legal advice from AI:** the chatbot handles questions about the firm and bookings only, and every page shows a disclaimer that the site is not legal advice.
- **Confidentiality:** clients see only their own cases and shared files; staff access is logged.
- Open question: confirm the current status of Pakistan's personal data protection law before a real launch.

## 7. Testing, deployment and demo checklist

The project is ready to present when every box below is ticked.

### Testing

- [ ] Unit and API tests pass for client, server and ai-service in CI
- [ ] Server test coverage is 70% or higher
- [ ] The 20-parallel-bookings test gives exactly 1 booking
- [ ] A Client gets 403 on every staff route and on other clients' cases
- [ ] The Playwright journeys pass
- [ ] All high and medium security findings from the security review are fixed
- [ ] Lighthouse: accessibility 90+, mobile performance 80+

### Deployment

- [ ] Client on Vercel; server and ai-service on Render or Railway; database on MongoDB Atlas
- [ ] All secrets set as environment variables, none in Git
- [ ] HTTPS everywhere; production CORS allows only the client's domain
- [ ] Both /health endpoints answer in production
- [ ] Demo data seeded; no real client data anywhere

### Demo (5 minutes)

- [ ] A visitor books a consultation (and pays in demo mode, if G1 is built)
- [ ] Staff run intake, the conflict check flags a match, a lawyer clears it and opens the case
- [ ] Staff postpone a hearing and the client's email arrives
- [ ] The client completes a document checklist on a phone
- [ ] Optional: the chatbot books a slot and declines a legal-advice question

## References

- [Safepay webhooks](https://safepay-docs.netlify.app/developers/webhooks/overview)
- [Rule 135 summary](https://fakherewaqalat.blogspot.com/2023/11/advocates-rules-under-pakistan-legal.html)
