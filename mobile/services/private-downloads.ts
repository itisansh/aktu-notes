import { accountId, documentName, GUEST_ACCOUNT_ID, isGuestAccountId, LibraryError, readableMaterial } from './types.ts';
import type { LocalDocument, ReadableMaterial } from './types.ts';
import type { LibraryRepository } from './library-repository.ts';

export interface PrivateFiles {
  documents: string; cache: string;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  list(path: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  size(path: string): Promise<number>;
  hash(path: string): Promise<string>;
  freeSpace(): Promise<number>;
  download(material: ReadableMaterial, destination: string, signal: AbortSignal, progress: (fraction: number) => void): Promise<void>;
}

export class PrivateDownloads {
  private files: PrivateFiles;
  private store: LibraryRepository;
  private fresh: (id: string, signal: AbortSignal) => Promise<ReadableMaterial>;
  private jobs = new Map<string, { owner: string; signal: AbortController; promise: Promise<string> }>();
  private saves = new Map<string, { owner: string; promise: Promise<string> }>();
  private clearing = new Set<string>();
  private retiredGuests = new Set<string>();
  private initialized = new Map<string, Promise<void>>();
  private generations = new Map<string, number>();

  constructor(files: PrivateFiles, store: LibraryRepository, fresh: (id: string, signal: AbortSignal) => Promise<ReadableMaterial>) {
    this.files = files; this.store = store; this.fresh = fresh;
  }
  private root(owner: string, cache = false) {
    return `${cache ? this.files.cache : this.files.documents}/aktu-notes/accounts/${accountId(owner)}`;
  }
  private path(owner: string, material: ReadableMaterial, cache = false) { return `${this.root(owner, cache)}/${documentName(material)}`; }
  private key(owner: string, material: ReadableMaterial) { return `${accountId(owner)}:${documentName(material)}`; }
  private available(owner: string, signal?: AbortSignal, generation?: number) {
    if (this.retiredGuests.has(accountId(owner)) || this.clearing.has(accountId(owner)) || signal?.aborted || (generation !== undefined && generation !== (this.generations.get(accountId(owner)) || 0))) throw new LibraryError('Download cancelled.');
  }
  private async verify(path: string, material: ReadableMaterial): Promise<boolean> {
    return await this.files.exists(path) && await this.files.size(path) === material.size && await this.files.hash(path) === material.contentHash;
  }
  private async space(size: number) {
    if (await this.files.freeSpace() < size + 20 * 1024 * 1024) throw new LibraryError('Not enough phone storage. Remove a download and try again.');
  }
  async initialize(owner: string) {
    const user = accountId(owner);
    this.available(user);
    if (!this.initialized.has(user)) {
      const pending = (async () => {
        await this.files.mkdir(this.root(user)); await this.files.mkdir(this.root(user, true));
        const downloads = await this.store.list(user, 'downloads');
        const expected = new Set(downloads.map(item => documentName(item.material)));
        for (const cache of [false, true]) {
          const root = this.root(user, cache);
          for (const name of await this.files.list(root)) {
            if (/^[a-f\d]{24}-[a-f\d]{64}\.pdf(?:\.part)?$/.test(name) && (cache || !expected.has(name))) await this.files.remove(`${root}/${name}`);
          }
        }
      })().catch(error => { this.initialized.delete(user); throw error; });
      this.initialized.set(user, pending);
    }
    await this.initialized.get(user);
  }
  async list(owner: string): Promise<LocalDocument[]> {
    await this.initialize(owner);
    const entries = await this.store.list(owner, 'downloads');
    const ready: LocalDocument[] = [];
    for (const item of entries) {
      if (await this.files.exists(this.path(owner, item.material))) ready.push(item);
      else await this.store.removeOffline(owner, item.material);
    }
    return ready;
  }
  async readable(owner: string, input: ReadableMaterial, online: boolean, progress: (value: number) => void = () => {}): Promise<string> {
    const material = readableMaterial(input);
    const generation = this.generations.get(accountId(owner)) || 0;
    await this.initialize(owner);
    this.available(owner, undefined, generation);
    const permanent = this.path(owner, material);
    const cached = this.path(owner, material, true);
    if (await this.verify(permanent, material)) { this.available(owner, undefined, generation); return permanent; }
    if (await this.verify(cached, material)) { this.available(owner, undefined, generation); return cached; }
    this.available(owner, undefined, generation);
    if (!online) throw new LibraryError('This PDF is not downloaded. Connect to download it first.');
    const key = this.key(owner, material);
    const running = this.jobs.get(key);
    if (running) return running.promise;
    const controller = new AbortController();
    const promise = (async () => {
      const part = `${cached}.part`;
      try {
        await this.space(material.size);
        this.available(owner, controller.signal, generation);
        const latest = await this.fresh(material._id, controller.signal);
        if (latest.contentHash !== material.contentHash) throw new LibraryError('This PDF has a new version. Open it from Browse.');
        this.available(owner, controller.signal, generation);
        await this.files.download(material, part, controller.signal, progress);
        this.available(owner, controller.signal, generation);
        if (!await this.verify(part, material)) throw new LibraryError('The PDF could not be verified. Please download it again.');
        await this.files.remove(cached);
        this.available(owner, controller.signal, generation);
        await this.files.move(part, cached);
        await this.store.remember(owner, material);
        return cached;
      } finally {
        await this.files.remove(part);
        this.jobs.delete(key);
      }
    })();
    this.jobs.set(key, { owner: accountId(owner), signal: controller, promise });
    return promise;
  }
  async save(owner: string, material: ReadableMaterial, progress: (value: number) => void = () => {}, keepReaderCache = false): Promise<string> {
    readableMaterial(material); this.available(owner);
    const generation = this.generations.get(accountId(owner)) || 0;
    const key = this.key(owner, material);
    const running = this.saves.get(key);
    if (running) return running.promise;
    const promise = (async () => {
      const target = this.path(owner, material);
      const part = `${target}.part`;
      let copied = false;
      let saved = false;
      try {
        const existing = (await this.list(owner)).find(item => documentName(item.material) === documentName(material));
        if (existing && await this.verify(target, material)) { this.available(owner, undefined, generation); return target; }
        const source = await this.readable(owner, material, true, progress);
        const old = (await this.store.list(owner, 'downloads')).filter(item => item.material._id === material._id && item.material.contentHash !== material.contentHash);
        this.available(owner, undefined, generation);
        if (source !== target) {
          await this.space(material.size);
          await this.files.copy(source, part);
          this.available(owner, undefined, generation);
          if (!await this.verify(part, material)) throw new LibraryError('Could not save the PDF. Please try again.');
          await this.files.remove(target);
          await this.files.move(part, target); copied = true;
        }
        this.available(owner, undefined, generation);
        await this.store.markOffline(owner, material); saved = true;
        for (const item of old) await this.files.remove(this.path(owner, item.material));
        if (!keepReaderCache) await this.files.remove(this.path(owner, material, true));
        return target;
      } finally {
        await this.files.remove(part);
        if (copied && !saved) await this.files.remove(target);
        this.saves.delete(key);
      }
    })();
    this.saves.set(key, { owner: accountId(owner), promise });
    return promise;
  }
  async remove(owner: string, material: ReadableMaterial) {
    const key = this.key(owner, material);
    this.jobs.get(key)?.signal.abort();
    await this.saves.get(key)?.promise.catch(() => {});
    await this.files.remove(this.path(owner, material));
    await this.store.removeOffline(owner, material);
  }
  async release(owner: string, material: ReadableMaterial) { await this.files.remove(this.path(owner, material, true)); }
  cancel(owner: string) { for (const job of this.jobs.values()) if (job.owner === accountId(owner)) job.signal.abort(); }
  async retireGuestSession(owner: string) {
    if (!isGuestAccountId(owner)) throw new LibraryError('Only guest sessions can be retired.');
    this.retiredGuests.add(owner);
    this.store.retireGuest(owner);
    await this.clearAccount(owner);
  }
  // Run once before the first new guest session. Never remove signed-in account folders.
  async clearGuestSessions() {
    const owners = new Set([GUEST_ACCOUNT_ID, ...await this.store.guestOwners()]);
    for (const base of [this.files.documents, this.files.cache]) {
      const root = base + '/aktu-notes/accounts';
      if (await this.files.exists(root)) {
        for (const name of await this.files.list(root)) if (isGuestAccountId(name)) owners.add(name);
      }
    }
    for (const owner of owners) await this.retireGuestSession(owner);
  }
  async clearAccount(owner: string) {
    const user = accountId(owner);
    this.generations.set(user, (this.generations.get(user) || 0) + 1);
    this.clearing.add(user); this.cancel(user);
    try {
      await this.initialized.get(user)?.catch(() => {});
      await Promise.allSettled([...this.jobs.values(), ...this.saves.values()].filter(job => job.owner === user).map(job => job.promise));
      for (const cache of [false, true]) await this.files.remove(this.root(user, cache));
      await this.store.clearAccount(user);
    } finally { this.initialized.delete(user); this.clearing.delete(user); }
  }
}
