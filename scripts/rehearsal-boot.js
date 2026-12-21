// Self-contained rehearsal export on a plain static host. Never retry a game
// which has already started. Keep the ordinary module entry for restricted browsers.
async function load(blob) {
  const url = URL.createObjectURL(blob);
  try { await import(url); } finally { URL.revokeObjectURL(url); }
}

async function unpack() {
  if (!globalThis.DecompressionStream || !URL.createObjectURL) return;
  try {
    // Check the host's module policy before downloading the archive.
    await load(new Blob(['export {}'], { type: 'text/javascript' }));
    const response = await fetch('runtime.bin', { integrity: 'ARCHIVE_INTEGRITY', mode: 'same-origin' });
    if (!response.ok) throw Error(String(response.status));
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const code = await new Response(stream).blob();
    return code.slice(0, code.size, 'text/javascript');
  } catch (error) {
    console.warn('无法使用压缩包，改用普通入口', error);
  }
}

const module = await unpack();
if (module) await load(module);
else await import('./main.js');
