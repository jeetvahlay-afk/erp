import { useCallback, useEffect, useState } from 'react';
import api, { asArray, getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';

export const usePersonalReminders = ({ userId = null, pollIntervalMs = 30000 } = {}) => {
  const [items, setItems] = useState([]);
  const [dueReminders, setDueReminders] = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const refreshDue = useCallback(async () => {
    if (!userId) {
      setDueReminders([]);
      setPendingCount(0);
      return;
    }
    try {
      const res = await api.get('/api/reminders/due');
      setDueReminders(asArray(res.data?.items));
      setPendingCount(Number(res.data?.pendingCount || 0));
    } catch {
      // Ignore silent background poll failures
    }
  }, [userId]);

  const refreshAll = useCallback(async () => {
    if (!userId) {
      setItems([]);
      setDueReminders([]);
      setPendingCount(0);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get('/api/reminders');
      const list = asArray(res.data?.items || res.data);
      setItems(list);
      if (res.data?.pendingCount !== undefined) {
        setPendingCount(Number(res.data.pendingCount || 0));
      }
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to load personal reminders'));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const createReminder = useCallback(
    async ({ remindAt, reason = '', description = '' }) => {
      setSaving(true);
      try {
        const res = await api.post('/api/reminders', {
          remindAt,
          reason: String(reason || '').trim(),
          description: String(description || '').trim(),
        });
        feedback.success('Personal reminder saved');
        await Promise.all([refreshAll(), refreshDue()]);
        return res.data;
      } catch (error) {
        feedback.error(getApiError(error, 'Unable to save reminder'));
        return null;
      } finally {
        setSaving(false);
      }
    },
    [refreshAll, refreshDue]
  );

  const dismissReminder = useCallback(
    async (id) => {
      setBusyAction(true);
      try {
        await api.patch(`/api/reminders/${id}/dismiss`);
        setDueReminders((prev) => prev.filter((item) => item._id !== id));
        setItems((prev) =>
          prev.map((item) =>
            item._id === id
              ? { ...item, status: 'dismissed', dismissedAt: new Date().toISOString() }
              : item
          )
        );
        setPendingCount((prev) => Math.max(0, prev - 1));
        return true;
      } catch (error) {
        feedback.error(getApiError(error, 'Unable to dismiss reminder'));
        return false;
      } finally {
        setBusyAction(false);
      }
    },
    []
  );

  const snoozeReminder = useCallback(
    async (id, minutes = 10) => {
      setBusyAction(true);
      try {
        const res = await api.patch(`/api/reminders/${id}/snooze`, { minutes });
        setDueReminders((prev) => prev.filter((item) => item._id !== id));
        setItems((prev) => prev.map((item) => (item._id === id ? res.data : item)));
        feedback.info(`Reminder snoozed for ${minutes} minutes`);
        return true;
      } catch (error) {
        feedback.error(getApiError(error, 'Unable to snooze reminder'));
        return false;
      } finally {
        setBusyAction(false);
      }
    },
    []
  );

  const deleteReminder = useCallback(
    async (id) => {
      setBusyAction(true);
      try {
        await api.delete(`/api/reminders/${id}`);
        setDueReminders((prev) => prev.filter((item) => item._id !== id));
        setItems((prev) => prev.filter((item) => item._id !== id));
        await refreshDue();
        return true;
      } catch (error) {
        feedback.error(getApiError(error, 'Unable to delete reminder'));
        return false;
      } finally {
        setBusyAction(false);
      }
    },
    [refreshDue]
  );

  useEffect(() => {
    if (!userId || !pollIntervalMs) return undefined;
    refreshDue();
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') refreshDue();
    }, pollIntervalMs);
    const onFocusOrVisible = () => {
      if (document.visibilityState !== 'hidden') {
        refreshDue();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [userId, pollIntervalMs, refreshDue]);

  return {
    items,
    dueReminders,
    pendingCount,
    loading,
    saving,
    busyAction,
    refreshAll,
    refreshDue,
    createReminder,
    dismissReminder,
    snoozeReminder,
    deleteReminder,
  };
};

export default usePersonalReminders;
