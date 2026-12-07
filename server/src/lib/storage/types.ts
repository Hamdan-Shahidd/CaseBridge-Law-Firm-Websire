export interface DownloadOptions {
  fileName: string;
  contentType: string;
  ttlSeconds: number;
}

/** Where uploaded files are kept. Only the documents module uses it, after its access check. */
export interface Storage {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  /** A link that fetches the file without a session, for a short time. */
  signedDownload(key: string, options: DownloadOptions): Promise<string>;
  /** Only to clear up after an upload that failed. Saved documents are never removed. */
  remove(key: string): Promise<void>;
}

/** Tells the browser to save the file under its name, whatever script the name is in. */
export function attachment(fileName: string): string {
  const plain = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`;
}
