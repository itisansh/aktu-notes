import * as SQLite from 'expo-sqlite';
import { ResultHistoryStore } from './result-history-model';
import type { ResultSqlStore } from './result-history-model';

function adapter(db: SQLite.SQLiteDatabase): ResultSqlStore {
  return {
    exec: (sql) => db.execAsync(sql),
    run: (sql, args = []) => db.runAsync(sql, args),
    all: <T = Record<string, unknown>>(sql: string, args = []) => db.getAllAsync<T>(sql, args)
  };
}

let storePromise: Promise<ResultHistoryStore> | undefined;

function getStore(): Promise<ResultHistoryStore> {
  if (!storePromise) {
    storePromise = (async () => {
      const db = await SQLite.openDatabaseAsync('aktu-notes-results.db');
      const store = new ResultHistoryStore(adapter(db));
      await store.initialize();
      return store;
    })().catch((error) => {
      storePromise = undefined;
      throw error;
    });
  }
  return storePromise;
}

export async function loadRecentRolls(): Promise<string[]> {
  try {
    return await (await getStore()).listRecentRolls();
  } catch {
    return [];
  }
}

export async function saveRecentRoll(rollNo: string): Promise<string[]> {
  try {
    return await (await getStore()).saveRecentRoll(rollNo);
  } catch {
    return [];
  }
}

export async function clearRecentRolls(): Promise<void> {
  try {
    await (await getStore()).clearRecentRolls();
  } catch {
    // Non-fatal local storage cleanup.
  }
}
