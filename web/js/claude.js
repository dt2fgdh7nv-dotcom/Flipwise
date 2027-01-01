// Capabilities provided when the page runs on claude.ai. Anywhere else they resolve to null.
const cache = new Map();
export function capability(name) {
  if (!cache.has(name)) {
    const pending = window.claude?.use ? window.claude.use(name).catch(() => null) : Promise.resolve(null);
    cache.set(name, pending);
  }
  return cache.get(name);
}
