import { isRecord, normalizeDataset } from './data.js';
import { addImportedDataset, cleanSession, getImportedDataset, listImportedDatasets, readSession, writeSession } from './storage.js';
import { mountMindmap } from './mindmap.js';

const id = name => document.getElementById(name);

async function getJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Không đọc được ' + url);
  return response.json();
}

async function readFile(file) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Tệp JSON phải nhỏ hơn 8 MB.');
  try {
    return JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Tệp không phải JSON hợp lệ.');
  }
}

function openDataset(datasetId) {
  const url = new URL(location.href);
  url.searchParams.set('data', datasetId);
  if (url.href === location.href) location.reload();
  else location.assign(url);
}

function setBrand(data) {
  const { meta } = data;
  document.title = meta.title + ' · Mindmap 3D';
  document.querySelector('.brand-title').textContent = meta.shortTitle + ' 3D';
  id('route-map-domain').textContent = meta.title;
  id('btn-snowflake-index').textContent = `Danh mục ${data.nodes.length}`;
  id('snowflake-index-title').nextElementSibling.textContent = `${data.nodes.length} khái niệm · ${meta.tags.length} chủ đề`;
  const layout = id('layout-mode');
  const branchName = meta.branchLayout === 'tree' ? 'Rễ cây' : 'Bông tuyết';
  layout.querySelector('[value="snowflake"]').textContent = 'Mindmap 3D: ' + branchName;
  layout.querySelector('[value="signal"]').textContent = meta.axisLabel;
  id('graph-audit-box').closest('section, .section').setAttribute('aria-label', 'Thống kê dữ liệu');
  id('link-type-filters').previousElementSibling.querySelector('span').textContent = `Loại liên kết (${meta.linkTypes.length})`;
  id('tag-filters').previousElementSibling.querySelector('span').textContent = `Cụm chủ đề (${meta.tags.length})`;
}

async function bindLibrary(data, catalog, currentSession) {
  const panel = id('data-library');
  const select = id('dataset-select');
  const status = id('library-status');
  const info = id('dataset-info');
  const builtinIds = new Set(catalog.datasets.map(entry => entry.id));
  const addOption = (key, title) => select.append(new Option(title, key));
  for (const entry of catalog.datasets) addOption(entry.id, entry.title);
  try {
    for (const saved of await listImportedDatasets()) addOption(saved.id, saved.meta.title + ' · Tệp nhập');
  } catch {
    status.textContent = 'Trình duyệt đang chặn kho dữ liệu cục bộ.';
  }
  select.value = data.id;
  info.textContent = `Đang mở ${data.meta.title} · ${data.nodes.length} nút · ${data.links.length} liên kết`;
  id('btn-library').addEventListener('click', () => panel.showModal());
  id('select-dataset').addEventListener('click', () => { if (select.value && select.value !== data.id) openDataset(select.value); });

  function bindFile(buttonId, inputId, handle) {
    const input = id(inputId);
    id(buttonId).addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      status.textContent = 'Đang đọc tệp…';
      try { await handle(await readFile(file)); }
      catch (error) { status.textContent = error.message || 'Không thể đọc tệp.'; }
    });
  }

  bindFile('btn-import-dataset', 'import-dataset', async raw => {
    if (raw?.format === 'mindmap-settings') throw new Error('Đây là bản sao lưu. Hãy dùng nút Khôi phục bản sao lưu.');
    const newId = 'import-' + crypto.randomUUID();
    const imported = normalizeDataset(raw, newId);
    if (builtinIds.has(imported.id) || await getImportedDataset(imported.id)) imported.id = newId;
    await addImportedDataset(imported);
    const restored = cleanSession(imported, { settings: raw.settings, progress: raw.userProgress });
    try { writeSession(imported, restored); }
    catch { status.textContent = 'Đã nhập kiến thức, nhưng trình duyệt không lưu được thiết đặt và tiến độ đi kèm.'; return; }
    openDataset(imported.id);
  });

  bindFile('btn-import-settings', 'import-settings', async raw => {
    if (raw?.format !== 'mindmap-settings' || raw.version !== 1 || !isRecord(raw.settings)) {
      throw new Error('Tệp này không phải bản sao lưu thiết đặt của web.');
    }
    if (raw.datasetId !== data.id) throw new Error('Hãy mở đúng bộ dữ liệu đã dùng để tạo bản sao lưu.');
    if (!confirm('Áp dụng bản sao lưu sẽ thay thiết đặt và tiến độ đang lưu của bộ dữ liệu này. Tiếp tục?')) {
      status.textContent = 'Đã hủy khôi phục.';
      return;
    }
    const restored = cleanSession(data, { settings: raw.settings, progress: raw.progress ?? currentSession().progress });
    writeSession(data, restored);
    // Do not overwrite the restored backup when the existing page is unloaded.
    window.dispatchEvent(new Event('mindmap-session-restored'));
    openDataset(data.id);
  });
}

async function boot() {
  const startup = id('startup-message');
  try {
    const catalog = await getJSON('data/catalog.json');
    const requested = new URL(location.href).searchParams.get('data') || catalog.defaultId;
    let source;
    const builtIn = catalog.datasets.find(entry => entry.id === requested);
    if (builtIn) source = await getJSON('data/' + builtIn.file);
    else source = await getImportedDataset(requested);
    if (!source) throw new Error('Bộ dữ liệu này chưa được nhập trên trình duyệt này.');
    const data = normalizeDataset(source, requested);
    const session = readSession(data);
    setBrand(data);
    const topbar = document.querySelector('.topbar');
    const positionPanels = () => document.documentElement.style.setProperty('--panel-top', `${Math.ceil(topbar.getBoundingClientRect().bottom + 8)}px`);
    new ResizeObserver(positionPanels).observe(topbar);
    positionPanels();
    let restoring = false;
    const createBranchLayout = data.meta.branchLayout === 'tree'
      ? (await import('./branch-roots.js')).createRootLayout
      : (await import('./branch-snowflake.js')).createSnowflakeLayout;
    const app = mountMindmap(data, { session, createBranchLayout, save(value) { if (!restoring) writeSession(data, value); } });
    window.addEventListener('mindmap-session-restored', () => { restoring = true; });
    await bindLibrary(data, catalog, app.currentSession);
    startup.hidden = true;
  } catch (error) {
    startup.textContent = `Không thể mở mindmap. ${error.message}`;
    const link = document.createElement('a');
    link.href = './';
    link.textContent = 'Mở bộ mặc định';
    startup.append(' ', link);
    console.error(error);
  }
}

boot();
