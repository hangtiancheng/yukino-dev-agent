// Also recognize messages persisted before GitHub errors were normalized.
export function syncMessageKey(message: string) {
  if (/rate limit|\b429\b/i.test(message)) {
    return "syncLimited";
  }
  if (/\b403\b|forbidden/i.test(message)) {
    return "syncDenied";
  }
  return "syncIncomplete";
}
