const palette = ['#ff3b5c', '#ff7a2f', '#ffb830', '#4ade80', '#22d3ee', '#60a5fa', '#818cf8'];
const layerNames = ['Tâm: Bài toán chính', 'Tiền tuyến', 'Hệ thống', 'Định luật', 'Cơ chế', 'Đại lượng', 'Nền tảng'];
export const LAYOUTS = ['concentric', 'snowflake', 'signal', 'cluster', 'free'];

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const text = (value, fallback = '') => typeof value === 'string' && value.trim() ? value : fallback;
const color = (value, fallback) => /^#[a-f\d]{6}$/i.test(value) ? value : fallback;
const list = value => Array.isArray(value) ? value : [];
const safeKey = value => typeof value === 'string' && /^[\p{L}\p{N}_-][\p{L}\p{N}_.:-]{0,79}$/u.test(value) &&
  !Object.hasOwn(Object.prototype, value) && value !== 'prototype';

export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function checkPrerequisites(nodes, byId) {
  const walking = new Set();
  const visited = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    check(!walking.has(id), `Điều kiện tiên quyết tạo vòng lặp tại ${id}.`);
    walking.add(id);
    for (const prereq of byId.get(id).prereqs) visit(prereq);
    walking.delete(id);
    visited.add(id);
  }
  for (const node of nodes) visit(node.id);
}

export function normalizeDataset(input, fallbackId = 'mindmap') {
  check(isRecord(input) && Array.isArray(input.nodes), 'Tệp dữ liệu cần có mảng nodes.');
  check(input.schemaVersion == null || input.schemaVersion === 1, 'Phiên bản dữ liệu này chưa được hỗ trợ.');
  check(input.nodes.length > 0 && input.nodes.length <= 1200, 'Dataset cần có từ 1 đến 1.200 nút.');
  check(input.links == null || (Array.isArray(input.links) && input.links.length <= 18000), 'Mảng links phải có tối đa 18.000 liên kết.');
  const meta = isRecord(input.meta) ? input.meta : {};
  const id = text(input.id, fallbackId);
  check(safeKey(id), 'Mã dataset không hợp lệ. Hãy dùng chữ, số, dấu gạch hoặc dấu chấm.');
  const rawBranches = list(input.branches);
  const tree = meta.branchLayout === 'tree' || (!meta.branchLayout && rawBranches.length > 0);
  const tags = new Map();
  const labels = new Map();

  function addTag(tag) {
    const label = text(tag.name, tag.id);
    check(safeKey(tag.id) && !tags.has(tag.id), `Mã chủ đề không hợp lệ hoặc bị trùng: ${tag.id}.`);
    tags.set(tag.id, { id: tag.id, name: label, color: color(tag.color, palette[(tags.size + 2) % palette.length]) });
    labels.set(label, tag.id);
  }
  for (const tag of list(meta.tags).length ? meta.tags : rawBranches) {
    check(isRecord(tag), 'Chủ đề phải là một đối tượng.');
    addTag(tag);
  }
  function tagId(label) {
    if (tags.has(label)) return label;
    if (labels.has(label)) return labels.get(label);
    let tag = safeKey(label) ? label : '';
    if (!tag) {
      let suffix = tags.size + 1;
      while (tags.has(`topic-${suffix}`)) suffix++;
      tag = `topic-${suffix}`;
    }
    addTag({ id: tag, name: label });
    return tag;
  }

  const byId = new Map();
  const nodes = input.nodes.map((item, index) => {
    check(isRecord(item) && safeKey(item.id) && !byId.has(item.id), `Nút số ${index + 1} có mã không hợp lệ hoặc bị trùng.`);
    check(text(item.name) && Number.isInteger(item.layer) && item.layer >= 0 && item.layer <= 6,
      `Nút ${item.id} cần có tên và lớp từ 0 đến 6.`);
    check(item.prereqs == null || Array.isArray(item.prereqs), `Danh sách tiên quyết của ${item.id} phải là mảng.`);
    const authoredTags = list(item.tags).filter(label => text(label));
    const conceptTags = (Array.isArray(item.conceptTags) ? item.conceptTags : authoredTags).filter(label => text(label));
    const branch = tree && item.layer ? text(item.branch, authoredTags[0]) : text(item.branch);
    const nodeTags = tree ? (item.layer ? [tagId(branch || 'Chủ đề chung')] : [])
      : [...new Set((authoredTags.length ? authoredTags : ['Chủ đề chung']).map(tagId))];
    const explain = isRecord(item.explain) ? item.explain : isRecord(item.levels) ? item.levels : {};
    const quiz = isRecord(item.quiz) ? item.quiz : {};
    const node = {
      id: item.id, name: item.name, layer: item.layer, tags: nodeTags, conceptTags,
      en: text(item.en), branch: tree && item.layer ? nodeTags[0] : branch,
      parentId: item.parentId ?? null,
      signalStage: Number.isInteger(item.signalStage) ? item.signalStage : null,
      essence: text(item.essence), definition: text(item.definition), formula: text(item.formula),
      example: text(item.example), misconception: text(item.misconception),
      prereqs: [...new Set(list(item.prereqs))],
      explain: Object.fromEntries(['beginner','student','expert'].map(level => [level, text(explain[level], text(item.essence))])),
      quiz: { question: text(quiz.question), answer: text(quiz.answer) },
      needsVerification: Boolean(item.needsVerification ?? item.unverified),
      ux: item.ux, uy: item.uy, uz: item.uz, degree: 0
    };
    byId.set(node.id, node);
    return node;
  });
  const cores = nodes.filter(node => node.layer === 0);
  check(cores.length === 1, 'Dataset cần đúng một nút tâm có layer bằng 0.');
  const root = cores[0];
  if (!tags.size) tagId('Chủ đề chung');
  if (tree) root.tags = [...tags.keys()];
  for (const node of nodes) {
    for (const prereq of node.prereqs) check(typeof prereq === 'string' && byId.has(prereq), `Nút ${node.id} trỏ tới tiên quyết chưa có: ${prereq}.`);
    if (!tree || !node.layer) continue;
    const parent = byId.get(node.parentId);
    check(parent && parent.layer < node.layer && (!parent.layer || parent.branch === node.branch),
      `Rễ cây cần nút cha của ${node.id} ở lớp thấp hơn và cùng nhánh.`);
  }
  checkPrerequisites(nodes, byId);
  const basicRoute = meta.basicRoute ?? [];
  check(Array.isArray(basicRoute) && new Set(basicRoute).size === basicRoute.length,
    'Lộ trình cơ bản phải là danh sách mã nút không trùng.');
  for (const step of basicRoute) {
    check(typeof step === 'string' && byId.has(step), 'Lộ trình cơ bản có mã nút chưa tồn tại.');
  }

  const typeMap = new Map();
  const types = Array.isArray(meta.linkTypes) ? meta.linkTypes : Object.entries(isRecord(input.linkTypes) ? input.linkTypes : {})
    .map(([type, properties]) => ({ type, name: properties?.label, color: properties?.color }));
  function linkType(type, settings = {}) {
    check(safeKey(type), `Mã loại liên kết không hợp lệ: ${type}.`);
    if (!typeMap.has(type)) typeMap.set(type, { type, name: text(settings.name, type), color: color(settings.color, '#60a5fa') });
    return type;
  }
  for (const item of types) {
    check(isRecord(item), 'Loại liên kết phải là một đối tượng.');
    linkType(item.type, item);
  }
  if (tree) linkType('branch', { name: 'Nhánh con', color: '#64748b' });
  const links = list(input.links).map((link, index) => {
    check(isRecord(link) && byId.has(link.source) && byId.has(link.target), `Liên kết số ${index + 1} trỏ tới nút chưa có.`);
    return { source: link.source, target: link.target, type: linkType(text(link.type, 'related-to')), label: text(link.label) };
  });
  for (const link of links) {
    byId.get(link.source).degree++;
    byId.get(link.target).degree++;
  }
  const layerInputs = list(meta.layers).length ? meta.layers : list(input.layers);
  const layers = palette.map((fallback, layer) => {
    const item = layerInputs.find(entry => isRecord(entry) && (entry.layer ?? entry.id) === layer);
    return { layer, short: `L${layer}`, name: text(item?.name, layerNames[layer]), color: color(item?.color, fallback), desc: text(item?.desc) };
  });
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (const layer of layers) {
    const members = nodes.filter(node => node.layer === layer.layer);
    members.forEach((node, index) => {
      if ([node.ux, node.uy, node.uz].every(value => Number.isFinite(value) && Math.abs(value) <= 1.01)) return;
      const y = 1 - 2 * (index + 0.5) / members.length;
      const angle = goldenAngle * index + layer.layer * 0.37;
      const radius = Math.sqrt(1 - y * y);
      [node.ux, node.uy, node.uz] = node.layer ? [radius * Math.cos(angle), y, radius * Math.sin(angle)] : [0, 0, 0];
    });
  }

  const title = text(meta.title, text(meta.domain, text(input.title, 'Mindmap kiến thức')));
  return {
    schemaVersion: 1, id,
    meta: {
      title, domain: text(meta.domain, title), shortTitle: text(meta.shortTitle, title), rootId: root.id,
      defaultLayout: LAYOUTS.includes(meta.defaultLayout) ? meta.defaultLayout : tree ? 'snowflake' : 'concentric',
      branchLayout: tree ? 'tree' : 'snowflake',
      axisLabel: text(meta.axisLabel, 'Trục Z: 7 lớp kiến thức (L6 → L0)'),
      signalStages: list(meta.signalStages).filter(stage => text(stage)),
      basicRoute: [...basicRoute],
      layers, tags: [...tags.values()], linkTypes: [...typeMap.values()]
    },
    nodes, links
  };
}
