import { useCallback, useEffect, useRef, useState } from 'react';
import api, { getApiError } from '../lib/api';
import { useRuntimePerformanceConfig } from '../lib/runtimeConfig';

const useLiveData = (url, options = {}) => {
  const { liveRefreshIntervalMs, actionThrottleMs } = useRuntimePerformanceConfig();
  const { initialData = null, enabled = true, transform, interval } = options;
  const effectiveInterval = interval ?? liveRefreshIntervalMs;
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const abortControllerRef = useRef(null);
  const lastRefreshTimeRef = useRef(0);

  const fetchLatest = useCallback(async ({ isBackground = false, force = false } = {}) => {
    if (!enabled || !url) return;

    // Throttle manual user refreshes if called rapidly within actionThrottleMs, never lifecycle/URL fetches
    const now = Date.now();
    if (!isBackground && !force && now - lastRefreshTimeRef.current < actionThrottleMs) {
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
  }, [actionThrottleMs, enabled, transform, url]);

  const refresh = useCallback(
    (isBackground = false) => fetchLatest({ isBackground: Boolean(isBackground), force: false }),
    [fetchLatest]
  );

  useEffect(() => {
    fetchLatest({ isBackground: false, force: true });
    let timer = null;
    if (effectiveInterval && effectiveInterval > 0) {
      timer = window.setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        fetchLatest({ isBackground: true, force: true });
      }, effectiveInterval);
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchLatest({ isBackground: true, force: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timer) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [fetchLatest, effectiveInterval]);

  return { data, setData, loading, error, refresh };
};

export default useLiveData;
