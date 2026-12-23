// Self-contained player on a plain static host. Never retry a game
// which has already started. Keep the ordinary module entry for restricted browsers.
const version = new URL(import.meta.url).search;
const stage = message => {
  const el=document.getElementById('boot');
  if(el && !el.classList.contains('err'))el.textContent=message;
};
// Overlap the data for an explicit level with the engine. Only hint
// ordinary local files. Links carrying inline creations have no level file.
function preload(path) {
  const link=document.createElement('link');
  link.rel='preload'; link.as='fetch'; link.crossOrigin='anonymous';
  link.href=path+version;
  document.head.append(link);
}
preload('build.json');
const hash=new URLSearchParams(location.hash.slice(1));
const level=hash.get('level') || new URLSearchParams(location.search).get('level');
if(!hash.has('spec') && /^[a-zA-Z0-9_-]+$/.test(level || ''))preload('levels/'+level+'.json');

async function load(blob) {
  const url = URL.createObjectURL(blob);
  try { await import(version ? url + '#' + version.slice(1) : url); } finally { URL.revokeObjectURL(url); }
}

async function unpack() {
  if (!globalThis.DecompressionStream || !URL.createObjectURL) return;
  try {
    // Check the host's module policy before downloading the archive.
    await load(new Blob(['export {}'], { type: 'text/javascript' }));
    const integrity='ARCHIVE_INTEGRITY';
    stage('加载游戏程序 · ARCHIVE_SIZE MB');
    const key=version || '?asset='+encodeURIComponent(integrity.slice(-16));
    const response = await fetch('runtime.bin' + key, { integrity, mode:'same-origin', cache:'force-cache' });
    if (!response.ok) throw Error(String(response.status));
    stage('正在准备游戏环境…');
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const code = await new Response(stream).blob();
    return code.slice(0, code.size, 'text/javascript');
  } catch (error) {
    stage('正在加载兼容版本…');
    console.warn('无法使用压缩包，改用普通入口', error);
  }
}

const module = await unpack();
if (module) await load(module);
else await import('./main.js' + version);
