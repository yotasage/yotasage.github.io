import { useCallback, useEffect, useRef, useState } from 'react';
import type { DatasetShell } from '../../lib/plotter/data/shell';
import type { RecentInfo } from '../../lib/plotter/storage/recent';
import type { PlotHostLink } from './usePlotHost';
import { waits } from '../../lib/plotter/waits';

/**
 * The start screen's recent files (X1) through the data core (`recent.*` jobs, lib/plotter/worker/recentJobs.ts):
 * the list (null until read, [] without storage), adding the file a dataset was just read from, opening an entry
 * (resolves the dataset's shell, as a file just read) and removing one or all.
 */
export function useRecentFiles(plotHost: PlotHostLink) {
  const [entries, setEntries] = useState<RecentInfo[] | null>(null);
  const [storage, setStorage] = useState(true);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const take = useCallback((list: RecentInfo[]) => {
    if (alive.current) setEntries(list);
    return list;
  }, []);

  const refresh = useCallback(async () => {
    try {
      take((await plotHost.job({ type: 'recent.list' }, 'recent')).entries);
    } catch (err) {
      if ((err as { code?: string }).code === 'store' && alive.current) setStorage(false);
      take([]);
    }
  }, [plotHost, take]);

  /** After a successful open: the file goes to the top of the list (quietly nothing without storage). */
  const add = useCallback(
    async (ds: DatasetShell, name: string, size: number) => {
      try {
        const r = await plotHost.job({ type: 'recent.add', datasetId: ds.id, name: name.slice(0, 200) || ds.name.slice(0, 200) || 'data', size, format: String(ds.source.format).slice(0, 40) || 'data' }, 'recent');
        take(r.entries);
      } catch {
        // No storage or the dataset was removed meanwhile: the list stays as it was.
      }
    },
    [plotHost, take]
  );

  /** Opens entry `id`: the dataset's shell; throws (and refreshes the list) when it is no longer stored. */
  const open = useCallback(
    async (id: string): Promise<DatasetShell> => {
      // O3b: read from the database as a file read (a wait without a share: one job of the core).
      const e = entries?.find((x) => x.id === id);
      const wait = waits.begin({ kind: 'load', name: e?.name ?? '', bytes: e?.size ?? 0 });
      try {
        const r = await plotHost.job({ type: 'recent.open', id }, 'recent');
        take(r.entries);
        return (await plotHost.job({ type: 'datasetShell', datasetId: r.opened as string }, 'datasetShell')).dataset;
      } catch (err) {
        void refresh();
        throw err;
      } finally {
        wait.end();
      }
    },
    [plotHost, take, refresh, entries]
  );

  const remove = useCallback(
    async (id: string | null) => {
      try {
        take((await plotHost.job({ type: 'recent.remove', id }, 'recent')).entries);
      } catch {
        void refresh();
      }
    },
    [plotHost, take, refresh]
  );

  return { entries, storage, refresh, add, open, remove };
}

export type RecentFiles = ReturnType<typeof useRecentFiles>;
