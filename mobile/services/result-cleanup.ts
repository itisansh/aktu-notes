// Legacy keys are retained only to erase values saved by older app versions.
export const LEGACY_RESULT_DOB_KEY = 'aktu_notes_result_dob_v1';
export const LEGACY_RESULT_ROLL_SQL = 'DROP TABLE IF EXISTS recent_rolls';
export const LEGACY_RESULT_PREF_SQL = "DELETE FROM prefs WHERE key = 'rollNumber'";
export interface LegacyResultStorage {
  removeDob(key: string): Promise<unknown>;
  removeRecentRolls(sql: string): Promise<unknown>;
  removeRollPreference(sql: string): Promise<unknown>;
}
export async function clearLegacyResultDetails(storage: LegacyResultStorage): Promise<boolean> {
  const results = await Promise.allSettled([
    Promise.resolve().then(() => storage.removeDob(LEGACY_RESULT_DOB_KEY)),
    Promise.resolve().then(() => storage.removeRecentRolls(LEGACY_RESULT_ROLL_SQL)),
    Promise.resolve().then(() => storage.removeRollPreference(LEGACY_RESULT_PREF_SQL))
  ]);
  return results.every(result => result.status === 'fulfilled');
}
