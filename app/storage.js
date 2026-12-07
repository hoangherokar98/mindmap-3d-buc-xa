import { isRecord, LAYOUTS } from './data.js';

const storagePrefix = 'mindmap-web:v1:';
const bounded = (value, fallback, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback;

export function cleanSession(data, input = {}) {
  const settings = isRecord(input.settings) ? input.settings : {};
  const progress = isRecord(input.progress) ? input.progress : {};
  const knownNodes = new Map(data.nodes.map(node => [node.id, node]));
  const topics = new Set(data.meta.tags.map(tag => tag.id));
  const keep = (value, keys) => Array.isArray(value) ? [...new Set(value.filter(key => keys.has(key)))] : [...keys];
  const layers = new Set(data.meta.layers.map(layer => layer.layer));
  const types = new Set(data.meta.linkTypes.map(type => type.type));
  const filterSettings = value => ({
    localMode: bool(value.localMode, false), localDepth: bounded(value.localDepth, 2, 1, 4),
    localNodeId: knownNodes.has(value.localNodeId) ? value.localNodeId : data.meta.rootId,
    depthDir: value.depthDir === 'outward' ? 'outward' : 'inward', depthVal: bounded(value.depthVal, 6, 0, 6),
    activeLayers: keep(value.activeLayers, layers), activeTags: keep(value.activeTags, topics),
    activeLinkTypes: keep(value.activeLinkTypes, types)
  });
  const layout = LAYOUTS.includes(settings.layout) ? settings.layout : data.meta.defaultLayout;
  const savedViews = isRecord(settings.views) ? settings.views : {};
  const views = Object.fromEntries(LAYOUTS.map(mode => [mode, filterSettings(
    isRecord(savedViews[mode]) ? savedViews[mode] : mode === layout ? settings : {}
  )]));
  const branch = isRecord(settings.branch) ? settings.branch : {};
  const scopes = [];
  if (Array.isArray(branch.scopes)) {
    for (const item of branch.scopes) {
      if (!Array.isArray(item) || !topics.has(item[0])) continue;
      const [tag, selected] = item;
      if (selected === null) scopes.push([tag, null]);
      else if (Array.isArray(selected)) {
        const value = selected.filter(piece => data.meta.branchLayout === 'tree'
          ? knownNodes.get(piece)?.branch === tag : Number.isInteger(piece) && piece >= 1 && piece <= 6);
        if (value.length) scopes.push([tag, [...new Set(value)]]);
      }
    }
  }
  const mastered = Array.isArray(progress.mastered)
    ? progress.mastered
    : Object.keys(isRecord(progress.mastered) ? progress.mastered : {}).filter(id => progress.mastered[id] === true);
  const records = Object.entries(isRecord(progress.leitner) ? progress.leitner : {}).filter(([id, item]) =>
    knownNodes.has(id) && isRecord(item) && Number.isFinite(item.nextDue) && item.nextDue >= 0);
  return {
    settings: {
      layout,
      showShells: bool(settings.showShells, true), showParticles: bool(settings.showParticles, true),
      showCardLabels: bool(settings.showCardLabels, true), gapMode: bool(settings.gapMode, false),
      ...views[layout], views,
      explainLevel: ['beginner','student','expert'].includes(settings.explainLevel) ? settings.explainLevel : 'student',
      sidebarClosed: bool(settings.sidebarClosed, false),
      branch: {
        scopes, crossLinks: bool(branch.crossLinks, false),
        spread: bounded(branch.spread, data.meta.branchLayout === 'tree' ? 55 : 18, 0, 100),
        topicSpread: bounded(branch.topicSpread, 70, 0, 100),
        mainOnly: bool(branch.mainOnly, false),
        collapsed: Array.isArray(branch.collapsed) ? [...new Set(branch.collapsed.filter(id => knownNodes.has(id)))] : []
      }
    },
    progress: {
      mastered: Object.fromEntries(mastered.filter(id => knownNodes.has(id)).map(id => [id, true])),
      leitner: Object.fromEntries(records.map(([id, item]) => [id, { box: bounded(item.box, 1, 1, 5), nextDue: item.nextDue }]))
    }
  };
}

export function readSession(data) {
  try {
    const saved = JSON.parse(localStorage.getItem(storagePrefix + data.id) || '{}');
    return cleanSession(data, isRecord(saved) ? saved : {});
  } catch {
    return cleanSession(data);
  }
}

export function writeSession(data, session) {
  localStorage.setItem(storagePrefix + data.id, JSON.stringify(session));
}

let opening;
function openLibrary() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('mindmap-web-library', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('datasets', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function useLibrary(mode, callback) {
  const db = await openLibrary();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('datasets', mode);
    const request = callback(transaction.objectStore('datasets'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || new Error('Không thể lưu bộ dữ liệu.'));
    transaction.onerror = () => reject(transaction.error);
  });
}

export const getImportedDataset = id => useLibrary('readonly', store => store.get(id));
export const listImportedDatasets = () => useLibrary('readonly', store => store.getAll());
export const addImportedDataset = data => useLibrary('readwrite', store => store.add(data));
