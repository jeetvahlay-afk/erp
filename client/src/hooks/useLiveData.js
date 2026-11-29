import { useCallback, useEffect, useRef, useState } from 'react';
import api, { getApiError } from '../lib/api';

const useLiveData = (url, options = {}) => {
  const { initialData = null, enabled = true, transform, interval = 12000 } = options;
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const abortControllerRef = useRef(null);
  const lastRefreshTimeRef = useRef(0);

  const fetchLatest = useCallback(async ({ isBackground = false, force = false } = {}) => {
    if (!enabled || !url) return;

    // Throttle manual user refreshes if called rapidly within 1000ms, never lifecycle/URL fetches
    const now = Date.now();
    if (!isBackground && !force && now - lastRefreshTimeRef.current < 1000) {
      return;
    }
    if (!isBackground) {
      lastRefreshTimeRef.current = now;
      setLoading(true);
    }
    setError('');

    // Cancel any active in-flight request to eliminate race conditions
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await api.get(url, { signal: controller.signal });
      if (abortControllerRef.current === controller) {
        setData(transform ? transform(response.data) : response.data);
      }
    } catch (requestError) {
      // Ignore cancellations cleanly without setting false error state
      if (
        requestError?.name === 'CanceledError' ||
        requestError?.code === 'ERR_CANCELED' ||
        controller.signal.aborted
      ) {
        return;
      }
      if (!isBackground) setError(getApiError(requestError, 'Unable to load live data'));
    } finally {
      if (!isBackground && abortControllerRef.current === controller && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [enabled, transform, url]);

  const refresh = useCallback(
    (isBackground = false) => fetchLatest({ isBackground: Boolean(isBackground), force: false }),
    [fetchLatest]
  );

  useEffect(() => {
    fetchLatest({ isBackground: false, force: true });
    let timer = null;
    if (interval && interval > 0) {
      timer = window.setInterval(() => fetchLatest({ isBackground: true, force: true }), interval);
    }
    return () => {
      if (timer) window.clearInterval(timer);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [fetchLatest, interval]);

  return { data, setData, loading, error, refresh };
};

export default useLiveData;
