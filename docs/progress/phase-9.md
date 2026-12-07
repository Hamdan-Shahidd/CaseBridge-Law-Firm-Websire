# Phase 9 handoff: AI service, chatbot and drafting (G2, G3)

Status on 2026-12-03, branch `s13-cases`. Everything from M5 onwards is uncommitted on this branch. Nothing is pushed.

## Built

- **AI service:** `POST /chat` and `POST /draft`, a fake provider (scripted for tests, rule-based demo bot otherwise), a Gemini adapter, the legal-advice and slot guardrails, four draft templates, token auth and limits.
- **Server:** modules `faqs`, `chat` (public, staff and `/internal/*` tool routes), `drafts` (with `.docx` export) and `ai` (the client).
- **Client:** the website assistant with "Ask a person", Admin chat questions, the Chats pages, a Drafts tab and the Tiptap draft page.
- **Decisions:** "G2 and G3 notes" in `docs/PLAN.md`.

## What the tests show

- The bot never holds a slot id it was not given, and a reply naming an unreturned time, date or weekday is replaced (`ai-service/tests/test_chat.py`, `server/src/modules/chat/__tests__/`).
- Listed advice phrasings in English, Urdu and Roman Urdu get the fixed reply without calling the model (`ai-service/tests/test_advice.py`). The check is a list of patterns: new phrasings can slip past it, which is why the prompt and the reply check stand behind it.
- Browser journeys book through the widget with the demo bot, and take a draft from creation to the client's documents (`e2e/journeys/chat.spec.ts`, `drafting.spec.ts`).

## Test runs on 2026-12-03

- Server: 1,274 pass. The full run sometimes crashes natively (0xC0000409) before reporting; a rerun passes. Cause not found.
- Client: 242 pass with `--testTimeout=15000`. At the default 5 s, one to three heavy tests timed out on battery power, and passed when run alone.

## Not checked or not built

- No real Gemini call has been made.
- The Urdu and Roman Urdu fixed replies are unreviewed.
- The optional mismatch check on client uploads.
- Public deployment of the AI service.

## Try it locally

1. In `server/.env` set `AI_SERVICE_URL=http://localhost:8000`, `AI_SERVICE_TOKEN` and `INTERNAL_API_TOKEN` (two different random values).
2. In `ai-service/.env` set the same two tokens.
3. `docker compose up -d`, `npm run seed:content -w @casebridge/server`, `npm run dev`, and `uv run --directory ai-service uvicorn app.main:app --port 8000`.
