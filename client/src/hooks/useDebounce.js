import { useEffect, useState } from 'react';
import { useRuntimePerformanceConfig } from '../lib/runtimeConfig';

/**
 * Custom hook to debounce a value by a specified delay (ms).
 * When `delay` is omitted, uses `searchDebounceMs` from database runtime settings.
 *
 * @template T
 * @param {T} value - The input value to debounce.
 * @param {number} [delay] - Debounce delay in milliseconds.
 * @returns {T} The debounced value.
 */
export function useDebounce(value, delay) {
  const { searchDebounceMs } = useRuntimePerformanceConfig();
  const effectiveDelay = delay ?? searchDebounceMs;
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedValue(value);
    }, effectiveDelay);

    return () => {
      clearTimeout(timer);
    };
  }, [value, effectiveDelay]);

  return debouncedValue;
}

export default useDebounce;
