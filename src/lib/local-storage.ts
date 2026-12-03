function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function getStoredValues<T>(key: string, defaultValue: T): T {
  if (typeof window === "undefined") return defaultValue;

  const stored = localStorage.getItem(key);
  if (!stored) return defaultValue;

  try {
    const parsed: unknown = JSON.parse(stored);

    return isRecord(defaultValue) && isRecord(parsed)
      ? ({ ...defaultValue, ...parsed } as T)
      : (parsed as T);
  } catch {
    return defaultValue;
  }
}

export function setStoredValues<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;

  localStorage.setItem(key, JSON.stringify(value));
}
