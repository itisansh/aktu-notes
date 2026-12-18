import * as SQLite from 'expo-sqlite';
import { CatalogueSwrStore } from './catalogue-cache-model.ts';
import type { CatalogueSwrSqlStore } from './catalogue-cache-model.ts';

function adapter(db: SQLite.SQLiteDatabase): CatalogueSwrSqlStore {
  return {
    exec: sql => db.execAsync(sql),
    run: (sql, args = []) => db.runAsync(sql, args),
    first: (sql, args = []) => db.getFirstAsync(sql, args),
  };
}

let storePromise: Promise<CatalogueSwrStore> | undefined;

function getStore(): Promise<CatalogueSwrStore> {
  if (!storePromise) {
    storePromise = (async () => {
      const db = await SQLite.openDatabaseAsync('aktu-catalogue-swr.db');
      const store = new CatalogueSwrStore(adapter(db));
      await store.initialize();
      return store;
    })().catch(error => {
      storePromise = undefined;
      throw error;
    });
  }
  return storePromise;
}

export async function readCatalogueSwr<T>(cacheKey: string): Promise<T | null> {
  try {
    const store = await getStore();
    return await store.read<T>(cacheKey);
  } catch {
    return null;
  }
}

export async function writeCatalogueSwr(cacheKey: string, value: unknown): Promise<void> {
  try {
    const store = await getStore();
    await store.write(cacheKey, value);
  } catch {
    // Non-fatal: SWR cache write failures must never crash the UI.
  }
}

export async function clearCatalogueSwr(): Promise<void> {
  try {
    const store = await getStore();
    await store.clear();
  } catch {
    // Non-fatal: SWR cache clear failures must never crash the UI.
  }
}
