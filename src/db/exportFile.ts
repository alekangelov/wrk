import { toISODate } from '../domain/week';
import { exportData } from './backup';
import type { WrkDB } from './schema';

/**
 * Exports a JSON backup via the share sheet (iOS) or a download, then stamps `lastBackupAt`.
 * Returns false if the user cancelled the share sheet. Throws on real failures.
 */
export async function exportBackupFile(db: WrkDB): Promise<boolean> {
  const data = await exportData(db);
  const name = `wrk-backup-${toISODate(new Date())}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false;
    throw e;
  }
  await db.settings.update('main', { lastBackupAt: Date.now() });
  return true;
}
