import { accountId, isGuestAccountId, LibraryError, readableMaterial } from './types.ts';
import type { LocalDocument, ReadableMaterial } from './types.ts';

export type SqlValue = string | number | null;
export interface SqlStore {
  exec(sql: string): Promise<void>;
  run(sql: string, args?: SqlValue[]): Promise<unknown>;
  all<T>(sql: string, args?: SqlValue[]): Promise<T[]>;
  transaction(action: (store: SqlStore) => Promise<void>): Promise<void>;
}
type StoredDocument = { metadata: string; offline: number; page: number; last_read: number; bookmark_count: number };

export class LibraryRepository {
  constructor(privateStore: SqlStore) { this.store = privateStore; }
  private store: SqlStore;
  private retiredGuests = new Set<string>();
  retireGuest(owner: string) {
    if (!isGuestAccountId(owner)) throw Error('Only guest sessions can be retired.');
    this.retiredGuests.add(accountId(owner));
  }
  async guestOwners(): Promise<string[]> {
    await this.writes.catch(() => {});
    return (await this.store.all<{ owner: string }>('SELECT DISTINCT owner FROM documents'))
      .map(row => row.owner).filter(isGuestAccountId);
  }
  private writes: Promise<unknown> = Promise.resolve();
  private write<T>(action: () => Promise<T>): Promise<T> {
    const next = this.writes.catch(() => {}).then(action);
    this.writes = next;
    return next;
  }

  async initialize() {
    await this.store.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    const [version] = await this.store.all<{ user_version: number }>('PRAGMA user_version');
    if (version.user_version > 2) throw Error('Update the app to open this library.');
    await this.store.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        owner TEXT NOT NULL, id TEXT NOT NULL, hash TEXT NOT NULL, metadata TEXT NOT NULL,
        offline INTEGER NOT NULL DEFAULT 0 CHECK(offline IN (0,1)),
        page INTEGER NOT NULL DEFAULT 1 CHECK(page >= 1), last_read INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(owner,id,hash)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_offline_version ON documents(owner,id) WHERE offline=1;
      CREATE INDEX IF NOT EXISTS idx_docs_owner_last_read ON documents(owner, last_read DESC);
      CREATE TABLE IF NOT EXISTS bookmarks (
        owner TEXT NOT NULL, id TEXT NOT NULL, hash TEXT NOT NULL, page INTEGER NOT NULL CHECK(page >= 1),
        PRIMARY KEY(owner,id,hash,page),
        FOREIGN KEY(owner,id,hash) REFERENCES documents(owner,id,hash) ON DELETE CASCADE
      );
    `);
    if (version.user_version < 2) {
      await this.store.transaction(async db => {
        await db.exec(`
          ALTER TABLE documents ADD COLUMN saved INTEGER NOT NULL DEFAULT 0 CHECK(saved IN (0,1));
          UPDATE documents SET saved=1 WHERE EXISTS(
            SELECT 1 FROM bookmarks b WHERE b.owner=documents.owner AND b.id=documents.id AND b.hash=documents.hash
          );
          PRAGMA user_version = 2;
        `);
      });
    }
  }
  private async rememberRow(owner: string, input: ReadableMaterial) {
    if (this.retiredGuests.has(accountId(owner))) return;
    const material = readableMaterial(input);
    await this.store.run(`INSERT INTO documents(owner,id,hash,metadata) VALUES(?,?,?,?)
      ON CONFLICT(owner,id,hash) DO UPDATE SET metadata=excluded.metadata`,
    [accountId(owner), material._id, material.contentHash, JSON.stringify(material)]);
  }
  async remember(owner: string, input: ReadableMaterial) { await this.write(() => this.rememberRow(owner, input)); }
  async list(owner: string, kind: 'downloads' | 'saved' | 'recent' | 'all' = 'all'): Promise<LocalDocument[]> {
    await this.writes.catch(() => {});
    const where =
      kind === 'downloads'
        ? 'AND d.offline=1'
        : kind === 'saved'
          ? 'AND d.saved=1'
          : kind === 'recent'
            ? 'AND d.last_read > 0'
            : '';
    const rows = await this.store.all<StoredDocument>(`SELECT d.metadata,d.offline,d.page,d.last_read,
      (SELECT COUNT(*) FROM bookmarks b WHERE b.owner=d.owner AND b.id=d.id AND b.hash=d.hash) AS bookmark_count
      FROM documents d WHERE d.owner=? ${where} ORDER BY d.last_read DESC,d.id`, [accountId(owner)]);
    return rows.flatMap(row => {
      try { return [{ material: readableMaterial(JSON.parse(row.metadata)), offline: row.offline === 1, page: row.page, lastRead: row.last_read, bookmarkCount: row.bookmark_count }]; }
      catch { return []; }
    });
  }
  async listReadingProgress(owner: string): Promise<Array<{ material: ReadableMaterial; page: number }>> {
    await this.writes.catch(() => {});
    const rows = await this.store.all<{ metadata: string; page: number }>(
      'SELECT metadata, page FROM documents WHERE owner=? AND page > 1 ORDER BY last_read DESC',
      [accountId(owner)]
    );
    return rows.flatMap(row => {
      try { return [{ material: readableMaterial(JSON.parse(row.metadata)), page: row.page }]; }
      catch { return []; }
    });
  }
  async markOffline(owner: string, material: ReadableMaterial) {
    await this.write(async () => {
      await this.rememberRow(owner, material);
      await this.store.transaction(async db => {
      await db.run('UPDATE documents SET offline=0 WHERE owner=? AND id=?', [accountId(owner), material._id]);
      await db.run('UPDATE documents SET offline=1 WHERE owner=? AND id=? AND hash=?', [accountId(owner), material._id, material.contentHash]);
      });
    });
  }
  async removeOffline(owner: string, material: ReadableMaterial) {
    await this.write(() => this.store.run('UPDATE documents SET offline=0 WHERE owner=? AND id=? AND hash=?', [accountId(owner), material._id, material.contentHash]));
  }
  async setSaved(owner: string, material: ReadableMaterial, saved: boolean) {
    if (isGuestAccountId(owner)) throw new LibraryError('Sign in to save a note.');
    await this.write(async () => {
      await this.rememberRow(owner, material);
      await this.store.run('UPDATE documents SET saved=? WHERE owner=? AND id=? AND hash=?',
        [saved ? 1 : 0, accountId(owner), material._id, material.contentHash]);
    });
  }
  async savePage(owner: string, material: ReadableMaterial, page: number) {
    if (!Number.isInteger(page) || page < 1 || page > material.pageCount) return;
    await this.write(async () => {
      await this.rememberRow(owner, material);
      await this.store.run('UPDATE documents SET page=?,last_read=? WHERE owner=? AND id=? AND hash=?', [page, Date.now(), accountId(owner), material._id, material.contentHash]);
    });
  }
  async dismissRecent(owner: string, material: ReadableMaterial): Promise<void> {
    await this.write(() =>
      this.store.run('UPDATE documents SET last_read = 0 WHERE owner=? AND id=? AND hash=?', [
        accountId(owner),
        material._id,
        material.contentHash
      ])
    );
  }
  async page(owner: string, material: ReadableMaterial): Promise<number> {
    await this.writes.catch(() => {});
    const [row] = await this.store.all<{ page: number }>('SELECT page FROM documents WHERE owner=? AND id=? AND hash=?', [accountId(owner), material._id, material.contentHash]);
    return Math.max(1, Math.min(row?.page || 1, material.pageCount));
  }
  async bookmarks(owner: string, material: ReadableMaterial): Promise<number[]> {
    await this.writes.catch(() => {});
    return (await this.store.all<{ page: number }>('SELECT page FROM bookmarks WHERE owner=? AND id=? AND hash=? ORDER BY page', [accountId(owner), material._id, material.contentHash])).map(row => row.page);
  }
  async toggleBookmark(owner: string, material: ReadableMaterial, page: number) {
    if (!Number.isInteger(page) || page < 1 || page > material.pageCount) throw Error('Invalid page');
    await this.write(async () => {
      if (this.retiredGuests.has(accountId(owner))) return;
      await this.rememberRow(owner, material);
      await this.store.transaction(async db => {
      const existing = await db.all('SELECT page FROM bookmarks WHERE owner=? AND id=? AND hash=? AND page=?', [accountId(owner), material._id, material.contentHash, page]);
      await db.run(existing.length ? 'DELETE FROM bookmarks WHERE owner=? AND id=? AND hash=? AND page=?' : 'INSERT INTO bookmarks(owner,id,hash,page) VALUES(?,?,?,?)', [accountId(owner), material._id, material.contentHash, page]);
      });
    });
  }
  async clearAccount(owner: string) {
    // Account-scoped rows only. SQLite cascades that account's bookmarks.
    await this.write(() => this.store.run('DELETE FROM documents WHERE owner=?', [accountId(owner)]));
  }
}
