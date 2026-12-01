// Bound connection setup, while letting a healthy audio response stream to completion.
export async function fetchStream(url, options = {}) {
  const timeout = new AbortController();
  const timer = setTimeout(
    () =>
      timeout.abort(
        Error("Источник не ответил за 20 секунд. Попробуй ещё раз."),
      ),
    20000,
  );
  try {
    return await fetch(url, {
      ...options,
      signal: options.signal
        ? AbortSignal.any([options.signal, timeout.signal])
        : timeout.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
