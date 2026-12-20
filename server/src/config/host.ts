const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

/** The backend has no login, so say so when it listens beyond this computer */
export function warnIfNotLoopback(host: string, logger: { warn(message: string): void }): void {
  if (LOOPBACK.has(host)) return;
  logger.warn(
    `Listening on ${host} with no authentication: anyone who can reach this address can use the Groq key.`,
  );
}
