/* eslint-disable @typescript-eslint/require-await -- the stand-in implements WAHA's promise-returning interface without waiting for anything */
/** A stand-in for WAHA, and the signed webhooks it would send. */
import { createHmac } from 'node:crypto';
import {
  WahaError,
  type WahaClient,
  type WahaFile,
  type WahaSession,
} from '../modules/whatsapp/waha.js';

export const WAHA_API_KEY = 'waha-api-key-for-tests-0123456789abcdef';
export const WAHA_HMAC_KEY = 'waha-hmac-key-for-tests-0123456789abcdef';

export const WAHA_ENV = {
  WAHA_URL: 'http://waha.test:3000',
  WAHA_API_KEY,
  WAHA_WEBHOOK_HMAC_KEY: WAHA_HMAC_KEY,
};

export interface SentCall {
  kind: 'text' | 'image' | 'file';
  chatId: string;
  text?: string;
  file?: WahaFile;
  caption?: string;
}

export interface FakeWaha extends WahaClient {
  /** The one session, or null before it is created. */
  session: WahaSession | null;
  calls: string[];
  sent: SentCall[];
  /** Numbers that are on WhatsApp. */
  registered: Set<string>;
  failSend: string | null;
  /** The engine fails after the message has already gone out: the status WAHA then answers. */
  failAfterSend: number | null;
  /** WAHA answers a send without a usable message id. */
  omitId: boolean;
  /** Runs while a send is in flight, as WAHA's webhook can. */
  duringSend: (() => Promise<void>) | null;
  /** The id WAHA gave the last message that went out. */
  lastId: string;
  unreachable: boolean;
  files: Map<string, Buffer>;
}

export function createFakeWaha(): FakeWaha {
  let counter = 0;
  async function outcome(chatId: string, number: number) {
    fake.lastId = `true_${chatId}_OUT${number}`;
    await fake.duringSend?.();
    if (fake.failAfterSend) {
      throw new WahaError(fake.failAfterSend, `WAHA answered ${fake.failAfterSend}.`);
    }
    return { id: fake.omitId ? '' : fake.lastId, ack: 1 };
  }
  const fake: FakeWaha = {
    session: null,
    calls: [],
    sent: [],
    registered: new Set(['923001234567']),
    failSend: null,
    failAfterSend: null,
    omitId: false,
    duringSend: null,
    lastId: '',
    unreachable: false,
    files: new Map(),
    async getSession(name) {
      fake.calls.push('getSession');
      if (fake.unreachable) throw new WahaError(null, 'WAHA could not be reached.');
      return fake.session && fake.session.name === name ? fake.session : null;
    },
    async createSession(name, config) {
      fake.calls.push(`createSession:${JSON.stringify(config)}`);
      fake.session = { name, status: 'SCAN_QR_CODE', me: null };
    },
    async updateSession() {
      fake.calls.push('updateSession');
    },
    async start() {
      fake.calls.push('start');
      if (fake.session) fake.session.status = 'SCAN_QR_CODE';
    },
    async restart() {
      fake.calls.push('restart');
      if (fake.session) fake.session.status = 'SCAN_QR_CODE';
    },
    async stop() {
      fake.calls.push('stop');
      if (fake.session) fake.session.status = 'STOPPED';
    },
    async logout() {
      fake.calls.push('logout');
    },
    async qr() {
      fake.calls.push('qr');
      return { mimetype: 'image/png', data: 'iVBORw0KGgo=' };
    },
    async checkNumber(_session, digits) {
      fake.calls.push('checkNumber');
      return fake.registered.has(digits)
        ? { exists: true, chatId: `${digits}@c.us` }
        : { exists: false, chatId: null };
    },
    async sendText(_session, chatId, text) {
      fake.calls.push('sendText');
      if (fake.failSend) throw new WahaError(422, fake.failSend);
      fake.sent.push({ kind: 'text', chatId, text });
      counter += 1;
      return outcome(chatId, counter);
    },
    async sendImage(_session, chatId, file, caption) {
      fake.calls.push('sendImage');
      if (fake.failSend) throw new WahaError(422, fake.failSend);
      fake.sent.push({ kind: 'image', chatId, file, caption });
      counter += 1;
      return outcome(chatId, counter);
    },
    async sendFile(_session, chatId, file, caption) {
      fake.calls.push('sendFile');
      if (fake.failSend) throw new WahaError(422, fake.failSend);
      fake.sent.push({ kind: 'file', chatId, file, caption });
      counter += 1;
      return outcome(chatId, counter);
    },
    async download(wahaFile) {
      fake.calls.push(`download:${wahaFile}`);
      const bytes = fake.files.get(wahaFile);
      if (!bytes) throw new WahaError(404, 'Not found');
      return { bytes, contentType: 'image/jpeg' };
    },
  };
  return fake;
}

/** A webhook as WAHA sends it: the event as JSON, signed with HMAC SHA-512 over those bytes. */
export function signedEvent(event: object, key = WAHA_HMAC_KEY) {
  const body = JSON.stringify(event);
  return {
    body,
    headers: {
      'content-type': 'application/json',
      'x-webhook-hmac': createHmac('sha512', key).update(body).digest('hex'),
      'x-webhook-hmac-algorithm': 'sha512',
    },
  };
}

let events = 0;
export const eventId = () => `evt_${String((events += 1)).padStart(26, '0')}`;

export const incomingText = (from: string, body: string, id = `false_${from}_IN${events + 1}`) => ({
  id: eventId(),
  event: 'message',
  session: 'default',
  payload: {
    id,
    timestamp: 1_790_000_000,
    from,
    fromMe: false,
    to: '923009999999@c.us',
    body,
    hasMedia: false,
    _data: { notifyName: 'Sana Visitor' },
  },
});

/** WAHA's "message sent" event for something the API sent. */
export const sentByApi = (to: string, body: string, id: string) => ({
  id: eventId(),
  event: 'message.any',
  session: 'default',
  payload: {
    id,
    timestamp: 1_790_000_100,
    from: to,
    fromMe: true,
    source: 'api',
    to,
    body,
    hasMedia: false,
  },
});
