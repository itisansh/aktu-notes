/**
 * Executes a fetch request with a hard timeout and optional external AbortSignal propagation.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  options: {
    signal?: AbortSignal;
    fetcher?: typeof fetch;
    timeoutMessage?: string;
  } = {}
): Promise<Response> {
  const { signal, fetcher = fetch, timeoutMessage } = options;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const requestPromise = fetcher(url, { ...init, signal: controller.signal });

  try {
    if (timeoutMessage) {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error(timeoutMessage));
        }, timeoutMs);
      });
      return await Promise.race([timeoutPromise, requestPromise]);
    }
    timer = setTimeout(abort, timeoutMs);
    return await requestPromise;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/**
 * Reads and parses JSON from a Response, returning null if the body is empty or non-JSON.
 */
export async function readJsonSafe<T = unknown>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
