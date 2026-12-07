/** The upload limits, checked in the browser first so nobody waits to be refused. */
import { FILE_EXTENSIONS, MAX_FILE_BYTES } from '@casebridge/shared';

export const ACCEPT = FILE_EXTENSIONS.map((ending) => `.${ending}`).join(',');

export type FileProblem = 'missing' | 'type' | 'empty' | 'size';

export function checkFile(file: File | null): FileProblem | null {
  if (!file) return 'missing';
  const ending = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!file.name.includes('.') || !FILE_EXTENSIONS.includes(ending)) return 'type';
  if (file.size === 0) return 'empty';
  return file.size > MAX_FILE_BYTES ? 'size' : null;
}

/** A file size such as "340 kB" or "2.4 MB". */
export function formatSize(bytes: number, language = 'en'): string {
  const megabytes = bytes >= 1024 * 1024;
  return new Intl.NumberFormat(language === 'ur' ? 'ur-PK' : 'en-GB', {
    style: 'unit',
    unit: megabytes ? 'megabyte' : 'kilobyte',
    maximumFractionDigits: megabytes ? 1 : 0,
  }).format(megabytes ? bytes / (1024 * 1024) : Math.max(1, bytes / 1024));
}
