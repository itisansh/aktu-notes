import { accountId, documentName, GUEST_ACCOUNT_ID, isGuestAccountId, LibraryError, readableMaterial } from './types.ts';
import type { LocalDocument, ReadableMaterial } from './types.ts';
import type { LibraryRepository } from './library-repository.ts';

export const MAX_READER_CACHE_FILES = 6;
export const MAX_READER_CACHE_BYTES = 60 * 1024 * 1024;
export const READER_CACHE_META_FILE = '.reader-cache.json';

const PDF_FILE_RE = /^[a-f\d]{24}-[a-f\d]{64}\.pdf$/;
const PART_FILE_RE = /^[a-f\d]{24}-[a-f\d]{64}\.pdf\.part$/;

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
  readText?(path: string): Promise<string>;
  writeText?(path: string, content: string): Promise<void>;
}

type CacheMetaEntry = { name: string; seq: number; size: number; active: boolean; protected: boolean };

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
  private cacheAccess = new Map<string, number>();
  private cacheSeq = new Map<string, number>();
  private cacheLoaded = new Set<string>();
  private cacheDirty = new Set<string>();
  private activeReaders = new Set<string>();
  private cacheLocks = new Map<string, Promise<unknown>>();

  constructor(files: PrivateFiles, store: LibraryRepository, fresh: (id: string, signal: AbortSignal) => Promise<ReadableMaterial>) {
    this.files = files; this.store = store; this.fresh = fresh;
  }
  private root(owner: string, cache = false) {
    return `${cache ? this.files.cache : this.files.documents}/aktu-notes/accounts/${accountId(owner)}`;
  }
  private path(owner: string, material: ReadableMaterial, cache = false) { return `${this.root(owner, cache)}/${documentName(material)}`; }
  private metaPath(owner: string) { return `${this.root(owner, true)}/${READER_CACHE_META_FILE}`; }
  private key(owner: string, material: ReadableMaterial) { return `${accountId(owner)}:${documentName(material)}`; }
  private entryKey(user: string, name: string) { return `${user}:${name}`; }
  private available(owner: string, signal?: AbortSignal, generation?: number) {
    if (this.retiredGuests.has(accountId(owner)) || this.clearing.has(accountId(owner)) || signal?.aborted || (generation !== undefined && generation !== (this.generations.get(accountId(owner)) || 0))) throw new LibraryError('Download cancelled.');
  }
  private isStale(user: string, generation?: number) {
    return this.retiredGuests.has(user) || this.clearing.has(user) || (generation !== undefined && generation !== (this.generations.get(user) || 0));
  }
  private withCacheLock<T>(user: string, action: () => Promise<T>): Promise<T> {
    const previous = this.cacheLocks.get(user) || Promise.resolve();
    const next = previous.catch(() => {}).then(action);
    const tail = next.catch(() => {}).then(() => {
      if (this.cacheLocks.get(user) === tail) this.cacheLocks.delete(user);
    });
    this.cacheLocks.set(user, tail);
    return next;
  }
  private clearCacheState(user: string) {
    const prefix = `${user}:`;
    for (const key of this.cacheAccess.keys()) if (key.startsWith(prefix)) this.cacheAccess.delete(key);
    for (const key of this.activeReaders) if (key.startsWith(prefix)) this.activeReaders.delete(key);
    this.cacheSeq.delete(user);
    this.cacheLoaded.delete(user);
    this.cacheDirty.delete(user);
  }
  private async ensureCacheMetaLoaded(user: string) {
    if (this.cacheLoaded.has(user)) return;
    this.cacheLoaded.add(user);
    if (!this.files.readText) return;
    const metaFile = this.metaPath(user);
    if (!await this.files.exists(metaFile)) return;
    try {
      const raw = await this.files.readText(metaFile);
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.cacheDirty.add(user);
        return;
      }
      const record = parsed as Record<string, unknown>;
      let maxSeq = this.cacheSeq.get(user) || 0;
      if (typeof record.seq === 'number' && Number.isFinite(record.seq) && record.seq >= 0) {
        maxSeq = Math.max(maxSeq, Math.floor(record.seq));
      } else if (record.seq !== undefined) {
        this.cacheDirty.add(user);
      }
      if (record.entries && typeof record.entries === 'object' && !Array.isArray(record.entries)) {
        for (const [name, value] of Object.entries(record.entries as Record<string, unknown>)) {
          if (!PDF_FILE_RE.test(name) || typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
            this.cacheDirty.add(user);
            continue;
          }
          const key = this.entryKey(user, name);
          const seq = Math.floor(value);
          this.cacheAccess.set(key, Math.max(this.cacheAccess.get(key) || 0, seq));
          if (seq > maxSeq) maxSeq = seq;
        }
      } else if (record.entries !== undefined) {
        this.cacheDirty.add(user);
      }
      if (maxSeq > 0) this.cacheSeq.set(user, maxSeq);
    } catch {
      this.cacheDirty.add(user);
    }
  }
  private recordCacheAccess(user: string, name: string) {
    const nextSeq = (this.cacheSeq.get(user) || 0) + 1;
    this.cacheSeq.set(user, nextSeq);
    this.cacheAccess.set(this.entryKey(user, name), nextSeq);
    this.cacheDirty.add(user);
  }
  private async persistCacheMeta(user: string, generation?: number) {
    if (!this.files.writeText || !this.cacheDirty.has(user) || this.isStale(user, generation)) return;
    const cacheRoot = this.root(user, true);
    if (!await this.files.exists(cacheRoot)) {
      this.cacheDirty.delete(user);
      return;
    }
    const prefix = `${user}:`;
    const entries: Record<string, number> = {};
    let count = 0;
    for (const [key, seq] of this.cacheAccess.entries()) {
      if (!key.startsWith(prefix)) continue;
      const name = key.slice(prefix.length);
      if (!PDF_FILE_RE.test(name)) continue;
      entries[name] = seq;
      count++;
    }
    const metaFile = this.metaPath(user);
    try {
      if (count === 0) {
        if (await this.files.exists(metaFile)) await this.files.remove(metaFile);
      } else {
        await this.files.writeText(metaFile, JSON.stringify({ seq: this.cacheSeq.get(user) || 0, entries }));
      }
      this.cacheDirty.delete(user);
    } catch {
      // Metadata persistence is best-effort and must not block reading or cleanup.
    }
  }
  private async pruneReaderCacheInternal(user: string, protectedFileName?: string, generation?: number): Promise<string[]> {
    if (this.isStale(user, generation)) return [];
    const cacheRoot = this.root(user, true);
    if (!await this.files.exists(cacheRoot)) return [];
    await this.ensureCacheMetaLoaded(user);
    if (this.isStale(user, generation)) return [];
    const names = await this.files.list(cacheRoot);
    const live = new Set<string>();
    const entries: CacheMetaEntry[] = [];
    for (const name of names) {
      if (!PDF_FILE_RE.test(name)) continue;
      const filePath = `${cacheRoot}/${name}`;
      if (!await this.files.exists(filePath)) continue;
      const size = await this.files.size(filePath);
      const key = this.entryKey(user, name);
      live.add(name);
      entries.push({
        name,
        seq: this.cacheAccess.get(key) || 0,
        size,
        active: this.activeReaders.has(key),
        protected: protectedFileName !== undefined && name === protectedFileName
      });
    }
    const prefix = `${user}:`;
    for (const key of this.cacheAccess.keys()) {
      if (!key.startsWith(prefix)) continue;
      if (!live.has(key.slice(prefix.length))) {
        this.cacheAccess.delete(key);
        this.cacheDirty.add(user);
      }
    }
    entries.sort((a, b) => a.seq - b.seq || a.name.localeCompare(b.name));
    let remainingCount = entries.length;
    let remainingBytes = entries.reduce((sum, entry) => sum + entry.size, 0);
    const overLimit = () => remainingCount > MAX_READER_CACHE_FILES || remainingBytes > MAX_READER_CACHE_BYTES;
    const evictedSet = new Set<string>();
    // Pass 1: evict oldest inactive, unprotected cached files first.
    for (const entry of entries) {
      if (!overLimit()) break;
      if (entry.protected || entry.active) continue;
      evictedSet.add(entry.name);
      remainingCount--;
      remainingBytes -= entry.size;
    }
    // Pass 2: if still over limit, evict oldest unprotected files even if un-released.
    for (const entry of entries) {
      if (!overLimit()) break;
      if (evictedSet.has(entry.name) || entry.protected) continue;
      evictedSet.add(entry.name);
      remainingCount--;
      remainingBytes -= entry.size;
    }
    // Pass 3: if the protected file alone exceeds the byte limit, evict it too.
    if (remainingCount === 1 && remainingBytes > MAX_READER_CACHE_BYTES && protectedFileName) {
      const solo = entries.find(entry => !evictedSet.has(entry.name) && entry.name === protectedFileName);
      if (solo) {
        evictedSet.add(solo.name);
        remainingCount--;
        remainingBytes -= solo.size;
      }
    }
    if (this.isStale(user, generation)) return [];
    const evicted: string[] = [];
    for (const name of evictedSet) {
      await this.files.remove(`${cacheRoot}/${name}`);
      const key = this.entryKey(user, name);
      this.cacheAccess.delete(key);
      this.activeReaders.delete(key);
      this.cacheDirty.add(user);
      evicted.push(name);
    }
    await this.persistCacheMeta(user, generation);
    return evicted;
  }
  async pruneReaderCache(owner: string, protectedFileName?: string): Promise<string[]> {
    const user = accountId(owner);
    if (this.isStale(user)) return [];
    const generation = this.generations.get(user) || 0;
    return this.withCacheLock(user, () => this.pruneReaderCacheInternal(user, protectedFileName, generation));
  }
  private async markCacheActive(user: string, name: string, generation: number) {
    await this.withCacheLock(user, async () => {
      if (this.isStale(user, generation)) return;
      await this.ensureCacheMetaLoaded(user);
      if (this.isStale(user, generation)) return;
      this.activeReaders.add(this.entryKey(user, name));
      this.recordCacheAccess(user, name);
      await this.pruneReaderCacheInternal(user, name, generation);
    });
  }
  private async evictCacheEntry(user: string, name: string, generation?: number) {
    await this.withCacheLock(user, async () => {
      const key = this.entryKey(user, name);
      this.activeReaders.delete(key);
      this.cacheAccess.delete(key);
      this.cacheDirty.add(user);
      if (this.isStale(user, generation)) return;
      await this.files.remove(`${this.root(user, true)}/${name}`);
      await this.persistCacheMeta(user, generation);
    });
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
      const generation = this.generations.get(user) || 0;
      const pending = (async () => {
        await this.files.mkdir(this.root(user)); await this.files.mkdir(this.root(user, true));
        const downloads = await this.store.list(user, 'downloads');
        const expected = new Set(downloads.map(item => documentName(item.material)));
        const permanentRoot = this.root(user, false);
        for (const name of await this.files.list(permanentRoot)) {
          if ((PDF_FILE_RE.test(name) || PART_FILE_RE.test(name)) && !expected.has(name)) await this.files.remove(`${permanentRoot}/${name}`);
        }
        const cacheRoot = this.root(user, true);
        for (const name of await this.files.list(cacheRoot)) {
          if (PART_FILE_RE.test(name)) await this.files.remove(`${cacheRoot}/${name}`);
        }
        await this.withCacheLock(user, () => this.pruneReaderCacheInternal(user, undefined, generation));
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
    const user = accountId(owner);
    const name = documentName(material);
    const generation = this.generations.get(user) || 0;
    await this.initialize(user);
    this.available(user, undefined, generation);
    const permanent = this.path(user, material);
    const cached = this.path(user, material, true);
    if (await this.verify(permanent, material)) { this.available(user, undefined, generation); return permanent; }
    if (await this.files.exists(cached)) {
      if (await this.verify(cached, material)) {
        this.available(user, undefined, generation);
        await this.markCacheActive(user, name, generation);
        this.available(user, undefined, generation);
        return cached;
      }
      await this.evictCacheEntry(user, name, generation);
    }
    this.available(user, undefined, generation);
    if (!online) throw new LibraryError('This PDF is not downloaded. Connect to download it first.');
    const key = this.entryKey(user, name);
    const running = this.jobs.get(key);
    if (running) return running.promise;
    const controller = new AbortController();
    const promise = (async () => {
      const part = `${cached}.part`;
      try {
        await this.space(material.size);
        this.available(user, controller.signal, generation);
        const latest = await this.fresh(material._id, controller.signal);
        if (latest.contentHash !== material.contentHash) throw new LibraryError('This PDF has a new version. Open it from Browse.');
        this.available(user, controller.signal, generation);
        await this.files.download(material, part, controller.signal, progress);
        this.available(user, controller.signal, generation);
        if (!await this.verify(part, material)) throw new LibraryError('The PDF could not be verified. Please download it again.');
        await this.files.remove(cached);
        this.available(user, controller.signal, generation);
        await this.files.move(part, cached);
        await this.store.remember(user, material);
        await this.markCacheActive(user, name, generation);
        this.available(user, controller.signal, generation);
        return cached;
      } finally {
        await this.files.remove(part);
        this.jobs.delete(key);
      }
    })();
    this.jobs.set(key, { owner: user, signal: controller, promise });
    return promise;
  }
  async save(owner: string, material: ReadableMaterial, progress: (value: number) => void = () => {}, keepReaderCache = false): Promise<string> {
    readableMaterial(material);
    const user = accountId(owner);
    const name = documentName(material);
    this.available(user);
    const generation = this.generations.get(user) || 0;
    const key = this.entryKey(user, name);
    const running = this.saves.get(key);
    if (running) return running.promise;
    const promise = (async () => {
      const target = this.path(user, material);
      const cached = this.path(user, material, true);
      const part = `${target}.part`;
      const wasActive = this.activeReaders.has(key);
      let source: string | undefined;
      let copied = false;
      let saved = false;
      try {
        const existing = (await this.list(user)).find(item => documentName(item.material) === name);
        if (existing && await this.verify(target, material)) { this.available(user, undefined, generation); return target; }
        source = await this.readable(user, material, true, progress);
        const old = (await this.store.list(user, 'downloads')).filter(item => item.material._id === material._id && item.material.contentHash !== material.contentHash);
        this.available(user, undefined, generation);
        if (source !== target) {
          await this.space(material.size);
          await this.files.copy(source, part);
          this.available(user, undefined, generation);
          if (!await this.verify(part, material)) throw new LibraryError('Could not save the PDF. Please try again.');
          await this.files.remove(target);
          await this.files.move(part, target); copied = true;
        }
        this.available(user, undefined, generation);
        await this.store.markOffline(user, material); saved = true;
        for (const item of old) await this.files.remove(this.path(user, item.material));
        if (!keepReaderCache) await this.evictCacheEntry(user, name, generation);
        return target;
      } finally {
        await this.files.remove(part);
        if (copied && !saved) await this.files.remove(target);
        if (!saved && !wasActive && source === cached) this.activeReaders.delete(key);
        this.saves.delete(key);
      }
    })();
    this.saves.set(key, { owner: user, promise });
    return promise;
  }
  async remove(owner: string, material: ReadableMaterial) {
    const key = this.key(owner, material);
    this.jobs.get(key)?.signal.abort();
    await this.saves.get(key)?.promise.catch(() => {});
    await this.files.remove(this.path(owner, material));
    await this.store.removeOffline(owner, material);
  }
  async release(owner: string, input: ReadableMaterial) {
    const user = accountId(owner);
    const name = documentName(readableMaterial(input));
    const key = this.entryKey(user, name);
    this.activeReaders.delete(key);
    if (this.isStale(user)) return;
    const generation = this.generations.get(user) || 0;
    await this.withCacheLock(user, async () => {
      if (this.isStale(user, generation)) return;
      const cacheRoot = this.root(user, true);
      if (!await this.files.exists(cacheRoot)) return;
      const cached = `${cacheRoot}/${name}`;
      if (await this.files.exists(cached)) {
        await this.ensureCacheMetaLoaded(user);
        this.recordCacheAccess(user, name);
      } else {
        this.cacheAccess.delete(key);
        this.cacheDirty.add(user);
      }
      await this.pruneReaderCacheInternal(user, name, generation);
    });
  }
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
      await this.cacheLocks.get(user)?.catch(() => {});
      for (const cache of [false, true]) await this.files.remove(this.root(user, cache));
      await this.store.clearAccount(user);
    } finally {
      this.clearCacheState(user);
      this.initialized.delete(user);
      this.clearing.delete(user);
    }
  }
}
