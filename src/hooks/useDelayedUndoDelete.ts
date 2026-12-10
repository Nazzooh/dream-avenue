import { useCallback } from 'react';
import { toast } from 'sonner';

const UNDO_WINDOW_MS = 5_000;

type PendingDelete = {
  timer: number;
  toastId: string | number;
  cancel: () => void;
};

// Keep pending deletes alive if the user changes admin sections during the undo window.
const pendingDeletes = new Map<string, PendingDelete>();

export function useDelayedUndoDelete() {
  const schedule = useCallback((key: string, label: string, remove: () => Promise<unknown>) => {
    if (pendingDeletes.has(key)) return;

    const cancel = () => {
      const pending = pendingDeletes.get(key);
      if (!pending) return;
      window.clearTimeout(pending.timer);
      pendingDeletes.delete(key);
      toast.dismiss(pending.toastId);
      toast.success(`Deletion cancelled for ${label}`);
    };

    const toastId = toast(`“${label}” will be deleted in 5 seconds`, {
      duration: UNDO_WINDOW_MS + 1_000,
      action: { label: 'Undo', onClick: cancel },
    });

    const timer = window.setTimeout(async () => {
      pendingDeletes.delete(key);
      toast.dismiss(toastId);
      try {
        await remove();
      } catch {
        // The mutation hook owns error reporting and query invalidation.
      }
    }, UNDO_WINDOW_MS);

    pendingDeletes.set(key, { timer, toastId, cancel });
  }, []);

  return { schedule };
}
