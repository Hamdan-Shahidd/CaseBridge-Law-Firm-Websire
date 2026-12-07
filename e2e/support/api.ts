/**
 * Sets up what a journey starts from, through the app's own API. A journey does in the browser
 * only the thing it is about.
 */
import { expect, request, type APIRequestContext, type APIResponse } from '@playwright/test';
import { ACCOUNTS, API_URL, PASSWORD, WEB_URL } from './env.js';
import { linkIn, theEmail } from './mail.js';

const anonymous = () =>
  request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Origin: WEB_URL } });

async function data<T>(response: APIResponse): Promise<T> {
  expect(response.ok(), `${response.url()} answered ${response.status()}`).toBe(true);
  return ((await response.json()) as { data: T }).data;
}

export async function signedIn(email: string): Promise<APIRequestContext> {
  const api = await anonymous();
  await data(await api.post('/api/v1/auth/login', { data: { email, password: PASSWORD } }));
  return api;
}

export async function sendEnquiry(from: { name: string; email: string }): Promise<void> {
  const api = await anonymous();
  const enquiry = { type: 'property', ...from, id: undefined, phone: '' };
  await data(
    await api.post('/api/v1/public/enquiries', {
      data: { ...enquiry, message: 'A made-up question about a rented shop.' },
    }),
  );
  await api.dispose();
}

/** Sets a client's password from their invite email. */
export async function acceptInvite(email: string): Promise<void> {
  const invite = await theEmail(email, /account/);
  const token = linkIn(invite, `${WEB_URL}/accept-invite`).split('#token=')[1];
  const api = await anonymous();
  await data(await api.post('/api/v1/auth/accept-invite', { data: { token, password: PASSWORD } }));
  await api.dispose();
}

interface Intake {
  id: string;
  conflictCheckedAt: string;
  case: { id: string; caseNumber: string; title: string };
}

/** A new client with an open case, assigned to the sample lawyer, who can sign in. */
export async function openCase(client: { name: string; email: string }, title: string) {
  await sendEnquiry(client);
  const staff = await signedIn(ACCOUNTS.staff.email);
  const lawyer = await signedIn(ACCOUNTS.lawyer.email);
  const { user } = await data<{ user: { id: string } }>(await lawyer.get('/api/v1/auth/me'));
  const enquiries = await data<{ items: { id: string; email: string }[] }>(
    await staff.get('/api/v1/enquiries?limit=100'),
  );
  const enquiry = enquiries.items.find((item) => item.email === client.email);
  const { intake } = await data<{ intake: Intake }>(
    await staff.post('/api/v1/intakes', {
      data: {
        source: { type: 'enquiry', id: enquiry?.id },
        client: { name: client.name, aliases: [], email: client.email },
        opposingParties: [],
        caseType: 'property',
        facts: '',
      },
    }),
  );
  const checked = await data<{ intake: Intake }>(
    await staff.post(`/api/v1/intakes/${intake.id}/conflict-check`, { data: {} }),
  );
  await data(
    await lawyer.patch(`/api/v1/intakes/${intake.id}/decision`, {
      data: { decision: 'no_conflict', note: '', checkedAt: checked.intake.conflictCheckedAt },
    }),
  );
  const opened = await data<{ intake: Intake }>(
    await staff.post(`/api/v1/intakes/${intake.id}/open-case`, {
      data: { title, court: 'Rent Tribunal, Lahore', lawyerIds: [user.id] },
    }),
  );
  await lawyer.dispose();
  await acceptInvite(client.email);
  return { ...opened.intake.case, staff };
}
