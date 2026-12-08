import * as SQLite from 'expo-sqlite';
import { CalculatorHistoryStore } from './calculator-history-model';
import type {
  CalculatorHistoryEntry,
  CalculatorSqlStore,
  NewCalculatorHistoryEntry
} from './calculator-history-model';

function adapter(db: SQLite.SQLiteDatabase): CalculatorSqlStore {
  return {
    exec: (sql) => db.execAsync(sql),
    run: (sql, args = []) => db.runAsync(sql, args),
    all: <T = Record<string, unknown>>(sql: string, args = []) => db.getAllAsync<T>(sql, args)
  };
}

let storePromise: Promise<CalculatorHistoryStore> | undefined;

function getStore(): Promise<CalculatorHistoryStore> {
  if (!storePromise) {
    storePromise = (async () => {
      const db = await SQLite.openDatabaseAsync('aktu-notes-calculator.db');
      const store = new CalculatorHistoryStore(adapter(db));
      await store.initialize();
      return store;
    })().catch((error) => {
      storePromise = undefined;
      throw error;
    });
  }
  return storePromise;
}

export async function loadCalculatorHistory(): Promise<CalculatorHistoryEntry[]> {
  try {
    return await (await getStore()).listEntries();
  } catch {
    return [];
  }
}

export async function saveCalculatorHistory(
  entry: NewCalculatorHistoryEntry
): Promise<CalculatorHistoryEntry[]> {
  try {
    return await (await getStore()).saveEntry(entry);
  } catch {
    return [];
  }
}

export async function clearCalculatorHistory(): Promise<void> {
  try {
    await (await getStore()).clearHistory();
  } catch {
    // Non-fatal local storage cleanup.
  }
}
