/** Sends errors the page could not handle to the local log file. Nothing leaves the computer. */
export function logPageError(error: unknown, context = ''): void {
  const message = (error instanceof Error ? error.message : String(error)) || 'Unknown error';
  const stack = error instanceof Error ? (error.stack ?? '') : '';
  void window.api.app
    .logError({ message: message.slice(0, 500), detail: `${stack}\n${context}`.trim().slice(0, 4000) })
    .catch(() => undefined); // Logging must never cause another error.
}

export function watchPageErrors(): void {
  window.addEventListener('error', (event) => logPageError(event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) => logPageError(event.reason, 'Unhandled promise rejection'));
}
