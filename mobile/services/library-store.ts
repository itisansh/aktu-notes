import * as SQLite from 'expo-sqlite';
import { LibraryRepository } from './library-repository.ts';
import type { SqlStore } from './library-repository.ts';

function adapter(db: SQLite.SQLiteDatabase): SqlStore {
  return {
    exec: sql => db.execAsync(sql),
    run: (sql, args = []) => db.runAsync(sql, args),
    all: (sql, args = []) => db.getAllAsync(sql, args),
    transaction: action => db.withExclusiveTransactionAsync(tx => action(adapter(tx)))
  };
}
let pending: Promise<LibraryRepository> | undefined;
export function libraryStore(): Promise<LibraryRepository> {
  if (!pending) pending = (async () => {
    const db = await SQLite.openDatabaseAsync('aktu-notes-library.db');
    const repository = new LibraryRepository(adapter(db));
    await repository.initialize();
    return repository;
  })().catch(error => { pending = undefined; throw error; });
  return pending;
}
