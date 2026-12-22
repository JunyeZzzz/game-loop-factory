// Used by the local draft build. Import through the same work-file path as
// the editor. The URL never supplies data, a storage key or a destination.
import { createWork, parseWork, workList } from '../platform/src/works.js';

const status = document.getElementById('draft');
try {
  const file = new URL(status.dataset.file, location.href);
  const key = 'glf-preview:' + file.pathname;
  let id = localStorage.getItem(key);
  if (!workList(localStorage).some(w => w.id === id)) {
    const response = await fetch(file);
    if (!response.ok) throw new Error('作品暂时没有加载成功，请刷新重试。');
    const snapshot = parseWork(await response.text());
    if (snapshot.why) throw new Error(snapshot.why);
    const saved = createWork(localStorage, snapshot.base, snapshot.name, snapshot.game,
      { imported: true, build: snapshot.build });
    if (saved.why) throw new Error(saved.why);
    id = saved.work.id;
    localStorage.setItem(key, id);
  }
  location.replace('./?p=' + encodeURIComponent(id));
} catch (error) {
  status.textContent = '没能打开创作台。' + error.message;
}
