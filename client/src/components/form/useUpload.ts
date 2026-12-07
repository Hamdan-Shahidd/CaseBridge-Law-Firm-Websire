import { useRef, useState } from 'react';

/** The progress of one upload at a time, and the means to cancel it. */
export function useUpload() {
  const [sending, setSending] = useState<{ name: string; fraction: number } | null>(null);
  const controller = useRef<AbortController | null>(null);

  return {
    sending,
    /** Starts tracking; pass the returned options to the request. */
    start(name: string) {
      controller.current = new AbortController();
      setSending({ name, fraction: 0 });
      return {
        signal: controller.current.signal,
        onProgress: (fraction: number) => setSending({ name, fraction }),
      };
    },
    finish: () => setSending(null),
    cancel: () => controller.current?.abort(),
  };
}

/** True when the person cancelled, which needs no error message. */
export const wasCancelled = (error: unknown) =>
  error instanceof DOMException && error.name === 'AbortError';
