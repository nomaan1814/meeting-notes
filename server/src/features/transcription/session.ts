import { randomUUID } from 'node:crypto';

/** What the backend remembers about one open connection */
export class Session {
  readonly id = randomUUID().slice(0, 8);
  /** Chunks sent to the provider and not yet answered */
  inFlight = 0;
  open = true;
}
