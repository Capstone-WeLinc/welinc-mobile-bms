import axios from "axios";

/** A short reason for a failed request or step: "offline", "HTTP 403", or the error message. */
export function describeError(error: unknown): string {
  if (axios.isAxiosError(error)) return error.response ? `HTTP ${error.response.status}` : "offline (server not reachable)";
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * Logs a step that failed in a way the app already handles (offline, server down, a retry later),
 * so it shows in the Metro terminal but not as a yellow warning on the phone. Use console.warn only
 * for problems someone has to act on.
 */
export function logHandled(message: string, error?: unknown): void {
  console.info(error === undefined ? message : `${message} (${describeError(error)})`);
}
