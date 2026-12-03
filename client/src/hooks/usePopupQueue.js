import { useCallback, useMemo, useState } from 'react';
import { buildReminderPopupQueue } from '../utils/popupQueue';

const readDismissedFromStorage = (key) => {
  if (!key || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};

const writeDismissedToStorage = (key) => {
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Ignore storage quota errors
  }
};

export const usePopupQueue = ({
  userId,
  hrReminder,
  duePersonalReminders = [],
  paused = false,
} = {}) => {
  const [sessionDismissedKeys, setSessionDismissedKeys] = useState(() => new Set());

  const isDismissed = useCallback(
    (key) => Boolean(key && (sessionDismissedKeys.has(key) || readDismissedFromStorage(key))),
    [sessionDismissedKeys]
  );

  const queue = useMemo(
    () =>
      buildReminderPopupQueue({
        userId,
        hrReminder,
        duePersonalReminders,
        isDismissed,
      }),
    [userId, hrReminder, duePersonalReminders, isDismissed]
  );

  const dismissQueueItem = useCallback((item) => {
    if (!item?.dismissKey) return;
    writeDismissedToStorage(item.dismissKey);
    setSessionDismissedKeys((prev) => {
      const next = new Set(prev);
      next.add(item.dismissKey);
      return next;
    });
  }, []);

  const activePopup = paused ? null : queue[0] || null;

  return {
    queue,
    queueCount: queue.length,
    activePopup,
    dismissQueueItem,
  };
};

export default usePopupQueue;
