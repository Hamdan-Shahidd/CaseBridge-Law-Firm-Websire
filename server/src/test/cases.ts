/** Made-up cases and files for tests. */
import type { Express } from 'express';
import request from 'supertest';
import { crc32 } from 'node:zlib';
import { CaseModel } from '../modules/cases/model.js';
import { ClientModel } from '../modules/clients/model.js';
import type { UserDocument } from '../modules/users/model.js';
import { createUser, type TestAgent } from './helpers.js';

let cases = 0;

/** A case with one client who can sign in and one assigned lawyer. */
export async function seedCase(
  options: {
    lawyer?: UserDocument;
    clientUser?: UserDocument;
    clientName?: string;
    title?: string;
    court?: string | null;
    status?: 'open' | 'on_hold' | 'closed';
  } = {},
) {
  cases += 1;
  const lawyer = options.lawyer ?? (await createUser({ role: 'lawyer' }));
  const clientUser =
    options.clientUser ??
    (await createUser({ role: 'client', name: options.clientName ?? `Client ${cases}` }));
  const client =
    (await ClientModel.findOne({ userId: clientUser._id })) ??
    (await ClientModel.create({
      userId: clientUser._id,
      name: clientUser.name,
      email: clientUser.email,
    }));
  const record = await CaseModel.create({
    caseNumber: `2026-${String(cases).padStart(4, '0')}`,
    title: options.title ?? `Matter ${cases}`,
    type: 'property',
    court: options.court === undefined ? 'Civil Court, Lahore' : options.court,
    status: options.status ?? 'open',
    clientIds: [client._id],
    lawyerIds: [lawyer._id],
    openedAt: new Date('2026-11-01T05:00:00Z'),
  });
  return { record, id: record.id, client, clientUser, lawyer };
}

export const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export const JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  Buffer.from('JFIF\0'),
  Buffer.from([0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]),
]);

/** A Windows program's opening bytes. */
export const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]);

/** An uncompressed zip, enough to build a Word file without a library. */
function zip(entries: [name: string, content: string][]): Buffer {
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(content);
    const sum = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    files.push(local, nameBytes, data);
    directory.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const directoryBytes = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directoryBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, directoryBytes, end]);
}

export const DOCX = zip([
  [
    '[Content_Types].xml',
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  ],
  ['word/document.xml', '<?xml version="1.0"?><document/>'],
]);

export function upload(
  agent: TestAgent,
  path: string,
  options: {
    file?: Buffer;
    name?: string;
    folder?: string;
    visibility?: string;
  } = {},
) {
  return agent
    .post(path)
    .field('folder', options.folder ?? 'evidence')
    .field('visibility', options.visibility ?? 'internal')
    .attach('file', options.file ?? PDF, options.name ?? 'statement.pdf');
}

/** Fetches a download link as a browser would: no session, no Origin. */
export function download(app: Express, url: string) {
  const { pathname, search } = new URL(url);
  return request(app)
    .get(`${pathname}${search}`)
    .buffer(true)
    .parse((response, done) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => done(null, Buffer.concat(chunks)));
    });
}
