import { downloadLinkSchema } from '@casebridge/shared';
import { apiPost } from './api';

/**
 * Asks for a short-lived link and follows it at once. The server sends the file as an attachment,
 * so the page stays where it is.
 */
export async function followDownloadLink(path: string): Promise<void> {
  const { url } = await apiPost(path, {}, downloadLinkSchema);
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noreferrer';
  document.body.append(link);
  link.click();
  link.remove();
}

/** Saves a file the app already holds, under this name. */
export function saveFile(file: Blob, fileName: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Later, so the browser has taken the file before the address is withdrawn.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
