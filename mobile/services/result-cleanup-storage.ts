import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { clearLegacyResultDetails } from './result-cleanup';
async function execute(database: string, sql: string) {
  const db = await SQLite.openDatabaseAsync(database, { useNewConnection: true });
  try { await db.execAsync(sql); }
  finally { await db.closeAsync(); }
}
export function clearSavedResultDetails(): Promise<boolean> {
  return clearLegacyResultDetails({
    removeDob: key => SecureStore.deleteItemAsync(key),
    removeRecentRolls: sql => execute('aktu-notes-results.db', sql),
    removeRollPreference: async sql => {
      const db = await SQLite.openDatabaseAsync('aktu-notes-prefs.db', { useNewConnection: true });
      try {
        await db.execAsync('CREATE TABLE IF NOT EXISTS prefs (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
        await db.execAsync(sql);
      } finally { await db.closeAsync(); }
    }
  });
}
