let sequence = 0;
export function newGuestOwner(): string {
  // Storage namespace only; never used as authentication or authorization.
  const time = Date.now().toString(16).padStart(12, '0');
  const counter = (++sequence).toString(16).padStart(8, '0');
  const random = Math.floor(Math.random() * 0x1000000000000).toString(16).padStart(12, '0');
  return 'guest-' + time + counter + random;
}
export class GuestSessions {
  private initialized?: Promise<void>;
  private cleanupOld: () => Promise<void>;
  private retire: (owner: string) => Promise<void>;
  constructor(cleanupOld: () => Promise<void>, retire: (owner: string) => Promise<void>) {
    this.cleanupOld = cleanupOld;
    this.retire = retire;
  }
  async begin(): Promise<{ owner: string; close(): Promise<void> }> {
    if (!this.initialized) this.initialized = this.cleanupOld().catch(error => {
      this.initialized = undefined;
      throw error;
    });
    await this.initialized;
    const owner = newGuestOwner();
    let closing: Promise<void> | undefined;
    return { owner, close: () => closing ||= this.retire(owner) };
  }
}
