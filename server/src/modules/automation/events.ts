/**
 * Telling n8n that something happened. Sending never blocks or breaks the request that caused
 * it: the event is saved first, sent in the background, and retried by the due-jobs run.
 */
import mongoose, { type Types } from 'mongoose';
import type { Env } from '../../config/env.js';
import { AutomationEventModel, type AutomationEventType } from './model.js';

const WEBHOOK_PATHS: Record<AutomationEventType, string> = {
  'enquiry.created': 'casebridge-enquiry-created',
  'enquiry.whatsapp': 'casebridge-enquiry-whatsapp',
  'consultation.requested': 'casebridge-consultation-requested',
};

const SEND_TIMEOUT_MS = 5_000;
export const MAX_ATTEMPTS = 6;
/** Wait before each retry, in minutes. */
const BACKOFF_MINUTES = [1, 5, 15, 60, 240];
/** A send claims the event for this long, so two runs never send the same one together. */
const SEND_LEASE_MS = 30_000;
/** The same as the claim timeout in routes.ts. */
const ABANDONED_MS = 10 * 60_000;

export function automationEnabled(env: Env): boolean {
  return Boolean(env.N8N_WEBHOOK_BASE_URL && env.N8N_WEBHOOK_TOKEN && env.N8N_API_TOKEN);
}

/** Built-in 24-hour reminders step aside only when n8n is set up to send them. */
export function n8nSendsReminders(env: Env): boolean {
  return automationEnabled(env) && env.N8N_REMINDERS;
}

async function send(env: Env, id: Types.ObjectId, now = new Date()): Promise<boolean> {
  const event = await AutomationEventModel.findOneAndUpdate(
    { _id: id, status: 'pending', nextAttemptAt: mongoose.trusted({ $lte: now }) },
    { nextAttemptAt: new Date(now.getTime() + SEND_LEASE_MS) },
    { returnDocument: 'after' },
  ).lean();
  if (!event) return false;

  try {
    const response = await fetch(
      `${env.N8N_WEBHOOK_BASE_URL}/webhook/${WEBHOOK_PATHS[event.type]}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-casebridge-token': env.N8N_WEBHOOK_TOKEN ?? '',
          // Lets n8n spot a repeat by itself too.
          'idempotency-key': `${event._id.toString()}`,
        },
        // Only a pointer: the details are fetched over the authenticated API.
        body: JSON.stringify({
          eventId: event._id.toString(),
          type: event.type,
          apiBase: env.N8N_API_BASE_URL ?? env.API_PUBLIC_URL,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        redirect: 'error',
      },
    );
    if (!response.ok) throw new Error(`n8n answered ${response.status}`);
    // n8n may already have claimed it; only a still-pending event moves to delivered.
    await AutomationEventModel.updateOne(
      { _id: event._id, status: 'pending' },
      { status: 'delivered', deliveredAt: new Date(), lastError: null },
    );
    return true;
  } catch (error) {
    const attempts = event.attempts + 1;
    const wait = BACKOFF_MINUTES[attempts - 1];
    await AutomationEventModel.updateOne(
      { _id: event._id, status: 'pending' },
      {
        attempts,
        status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
        nextAttemptAt: new Date(Date.now() + (wait ?? 240) * 60_000),
        // The class of failure only: never a URL or a header.
        lastError: (error instanceof Error ? `${error.name}: ${error.message}` : 'failed').slice(
          0,
          200,
        ),
      },
    );
    return false;
  }
}

/**
 * Queues an event for a record and sends it in the background. Never throws: if n8n is off, down
 * or the database hiccups, the website carries on and the retry run picks it up.
 */
export async function emitAutomationEvent(
  env: Env,
  type: AutomationEventType,
  refId: Types.ObjectId | string,
): Promise<void> {
  if (!automationEnabled(env)) return;
  try {
    const event = await AutomationEventModel.create({ type, refId });
    void send(env, event._id).catch(() => undefined);
  } catch {
    // A duplicate (already queued for this record) or a database error: nothing to do here.
  }
}

/**
 * An event n8n claimed but never finished (its workflow failed part-way, or n8n stopped) goes back
 * to be sent again, up to the attempt limit. The work may then repeat: delivery is at least once.
 */
async function requeueAbandoned(now: Date): Promise<void> {
  const abandoned = {
    status: 'claimed' as const,
    claimedAt: mongoose.trusted({ $lte: new Date(now.getTime() - ABANDONED_MS) }),
  };
  await AutomationEventModel.updateMany(
    { ...abandoned, attempts: mongoose.trusted({ $lt: MAX_ATTEMPTS - 1 }) },
    {
      status: 'pending',
      nextAttemptAt: now,
      $inc: { attempts: 1 },
      lastError: 'n8n did not finish',
    },
  );
  await AutomationEventModel.updateMany(abandoned, {
    status: 'failed',
    lastError: 'n8n did not finish',
  });
}

/** Sends events that n8n has not accepted yet and are due. Returns how many were accepted. */
export async function retryAutomationEvents(env: Env, now = new Date()): Promise<number> {
  if (!automationEnabled(env)) return 0;
  await requeueAbandoned(now);
  const due = await AutomationEventModel.find(
    { status: 'pending', nextAttemptAt: mongoose.trusted({ $lte: now }) },
    { _id: 1 },
  )
    .sort({ nextAttemptAt: 1 })
    .limit(50)
    .lean();
  let accepted = 0;
  for (const { _id } of due) if (await send(env, _id, now)) accepted += 1;
  return accepted;
}
