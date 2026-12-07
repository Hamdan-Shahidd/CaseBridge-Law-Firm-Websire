# Billing and payments handoff (G6, G1)

Status on 2026-12-03, branch `s13-cases`. Everything from M5 onwards is uncommitted on this branch. Nothing is pushed.

## Built

- **Server:** modules `billing` (time, fee agreements, invoices, PDF), `reports` and `payments` (Safepay, demo payments, webhook, refunds, settings).
- **Client:** the case's Billing tab, invoice pages, Billing, Payments and Reports in the firm's menu, Admin "Online payments", the fee step in the booking wizard, the demo and return pages, and the client's Invoices page.
- **Emails:** invoice issued, payment received, payment refunded, paid booking not confirmed.
- **Decisions:** "G6 and G1 notes" in `docs/PLAN.md`.

## Not checked or not built

- No Safepay sandbox account has been used: the integration follows Safepay's docs and SDK source and is tested against a stand-in.
- Safepay cannot call a webhook on localhost. Locally, the return page asks Safepay for the state instead.
- Partial payments, tax lines and editing a draft invoice.

## Trying Safepay

1. Sign up for a sandbox account at https://www.getsafepay.pk/sign-up (it asks for an email, phone, business name and website).
2. In `server/.env` set `SAFEPAY_API_KEY`, `SAFEPAY_SECRET_KEY` and `SAFEPAY_WEBHOOK_SECRET`, and keep `SAFEPAY_ENVIRONMENT=sandbox`.
3. As the Admin, turn demo payments off under Admin, Online payments, and set a fee.
4. Pay with the test card 4456 5300 0000 1005, then confirm the payment shows as paid and try a refund.

## Without keys

As the Admin, set a fee and turn on "Demo payments". No money moves.

## Test runs on 2026-12-03

- Server: 1,503 pass with `--no-file-parallelism`. In parallel, the run usually crashed on this machine (0xC0000409): under the process pool it showed workers dying as they started, in unrelated files.
- Client 259, AI service 181, browser journeys 9: pass.
