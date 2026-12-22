# Demo guide

A made-up Lahore firm to click through: five lawyers, two clerks, an Admin, twenty clients, fifteen cases with hearings over the next six weeks, checklists, messages, bookings and enquiries. Everything is fake, and no email is sent while it is added.

## Load it

```bash
docker compose up -d
npm run seed:demo -w @casebridge/server
npm run dev
```

- It adds to the database in `server/.env` and takes about half a minute.
- It will not run in production without `--force`.
- **Run it once.** A second run says the firm is already there.
- **To keep your own data apart,** set `MONGODB_URI` in `server/.env` to a new database (for example `.../casebridge_demo?directConnection=true`) before you run it. To start again, point it at an empty database.
- It sets one password on the demo accounts, including the four sample lawyers of `seed:content` (it replaces any password they had).

## Accounts

Open `http://localhost:5173/login`. Every account uses the password `CaseBridge-demo-2026`, which exists only in this demo. Set `DEMO_PASSWORD` before seeding to use another.

| Role | Email | Why use it |
| --- | --- | --- |
| Admin | `admin@demo.example.test` | Users, firm details, email templates, delivery and activity logs |
| Staff (clerk) | `clerk@demo.example.test` | Sees every case and task: intake, calendar, checklists |
| Lawyer | `sample.bilal@example.test` | Property cases, and decides conflict checks |
| Lawyer | `sample.ayesha@example.test` | Family cases |
| Client | `muhammad.aslam@demo.example.test` | A case with a hearing today, documents to send, a message |
| Client | `omar.farid@demo.example.test` | No case yet: consultation history only |

The other lawyers are `sample.hina@example.test`, `sample.usman@example.test` and `farah@demo.example.test`. Each client's email is their name in lower case, such as `sana.tariq@demo.example.test`.

Emails sent while you demo (not while seeding) appear in Mailpit at `http://localhost:8025`. Keep it open on a second screen.

## What is already there

- **Today:** two hearings, four overdue tasks, two documents waiting for review, three new enquiries.
- **Cases:** twelve open, two on hold, one closed. Three hearings were moved, with their reasons kept in the history.
- **Checklists:** Muhammad Aslam has one accepted, one sent back ("The second page is cut off") and one still to send.
- **Intakes:** Hamza Saeed's check flagged a possible conflict (the other side is "Mohd Aslam", a spelling of an existing client). Maryam Siddique's is a conflict a Lawyer has found.
- **Names:** one client's name is also saved in Urdu script.

## The five-minute script

1. **A visitor books (1 min).** Open `/book`, choose a lawyer, a day and a time. Fill in the details and confirm. Show the countdown, then the confirmation email in Mailpit.
2. **Intake and conflict check (1 min).** Sign in as the clerk. The dashboard lists today's work. Open Intakes, then Hamza Saeed's intake: the check names the existing client and says why. "Open case" is blocked. Sign in as `sample.bilal@example.test` in a private window and mark "No conflict" or "Conflict found".
3. **Postpone a hearing (1 min).** As the clerk, open Calendar, choose a hearing and reschedule it with a reason. In Mailpit, the client's email has both dates and no reason. The case timeline shows the move.
4. **Client on a phone (1 min).** Sign in as Muhammad Aslam at a 390 px width. Show the next-hearing card, then Documents: send "Rent agreement" and replace the rejected "Property papers". As the clerk, accept them; the client sees "All accepted".
5. **Admin (1 min).** Sign in as the Admin. Show the activity log (who opened a client document, and when), the email templates and the delivery log.

## Also worth showing

- **Paying for a booking:** `seed:demo` leaves demo payments on with a Rs 5,000 fee. Open `/book`, go to the last step, "Pay Rs 5,000 and book", then "Simulate a successful payment". Cancel from the emailed link to see the refund.
- **Invoices:** the first cases have one invoice paid in cash, one paid online and one waiting. As that client, open the case, Invoices, "Pay online". As the Admin, see Payments and Reports.
- **Website assistant:** with the AI service running (see [local-development.md](local-development.md)), open the public site, ask "Will I win my case?", then book through the chat. Staff read the conversation under Chats.
- **Drafting:** as a lawyer, open a case, Drafts, "New draft". Edit, approve, download the .docx and share it. The demo provider leaves the free text marked [to be confirmed].
- **Tasks:** `/app/tasks` opens on this week and overdue, across every case.
- **Messages:** open the Aslam case as the client and as the lawyer.
- **Roles:** a Lawyer sees only their own cases. A client who types another case's address is refused.
- **Public site:** practice areas, lawyers, articles and the contact form.
