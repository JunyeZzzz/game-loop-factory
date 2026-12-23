// The site loads each entry module with the release chosen at page open. A worker
// and its JSON get the same revision. Unbundled development and Node use plain URLs.
// Blob modules cannot take a URL query. The loader forwards the same
// version as a fragment so packaged art and work data stay on this build.
const entry = new URL(import.meta.url);
const revision = (entry.protocol==='blob:' ? new URLSearchParams(entry.hash.slice(1)) : entry.searchParams).get('v');
export function published(path, version = revision) {
  if (!version || !path || /^(?:[a-z]+:|\/\/|#)/i.test(path)) return path;
  const [base, ...hash] = path.split('#');
  return base + (base.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(version) + (hash.length ? '#' + hash.join('#') : '');
}
