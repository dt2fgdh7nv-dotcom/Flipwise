// Capabilities provided when the page runs on claude.ai. Anywhere else they resolve to null,
// except downloads: a normal web page (or the single HTML file) can save files by itself.
const cache = new Map();

const browserDownloads = {
  async save({ filename, data }) {
    const url = URL.createObjectURL(data);
    const link = Object.assign(document.createElement("a"), { href: url, download: filename });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return { status: "saved" };
  },
};

export function capability(name) {
  if (!cache.has(name)) {
    const pending = window.claude?.use
      ? window.claude.use(name).catch(() => null)
      : Promise.resolve(name === "downloads" ? browserDownloads : null);
    cache.set(name, pending);
  }
  return cache.get(name);
}
