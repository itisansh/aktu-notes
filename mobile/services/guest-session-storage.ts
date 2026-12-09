import { downloads } from './downloads';
import { GuestSessions } from './guest-session';
const sessions = new GuestSessions(
  async () => (await downloads()).clearGuestSessions(),
  async owner => (await downloads()).retireGuestSession(owner)
);
export function beginGuestLibrarySession() { return sessions.begin(); }
