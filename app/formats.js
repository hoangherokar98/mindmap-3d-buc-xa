export function downloadFile(contents, filename, mimeType = 'application/json') {
  const blob = contents instanceof Blob ? contents : new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportDataset(data, session) {
  const contents = { ...data, settings: session.settings, userProgress: session.progress };
  downloadFile(JSON.stringify(contents, null, 2), `${data.id}.json`);
}

let zipLibrary;
function loadZip() {
  if (globalThis.JSZip) return Promise.resolve(globalThis.JSZip);
  zipLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../vendor/jszip-3.10.1.min.js', import.meta.url).href;
    script.onload = () => resolve(globalThis.JSZip);
    script.onerror = () => {
      zipLibrary = null;
      script.remove();
      reject(new Error('Không thể tải thư viện ZIP.'));
    };
    document.head.append(script);
  });
  return zipLibrary;
}

export async function exportVault(data) {
  const JSZip = await loadZip();
  const { meta, nodes, links } = data;
  const names = new Map(nodes.map((node, index) => [node.id, `${String(index + 1).padStart(4, '0')} - ${node.name.replace(/[\\/:*?"<>|\[\]#^\r\n]/g, '-').slice(0, 90).trim()}`]));
  const outgoing = new Map(nodes.map(node => [node.id, []]));
  const incoming = new Map(nodes.map(node => [node.id, []]));
  const wiki = id => `[[${names.get(id)}]]`;
  for (const link of links) {
    outgoing.get(link.source).push(`- ${wiki(link.target)} · ${link.type}${link.label ? ` · ${link.label}` : ''}`);
    incoming.get(link.target).push(`- ${wiki(link.source)} · ${link.type}`);
  }
  const bullets = list => list.join('\n') || '—';
  const zip = new JSZip();
  for (const node of nodes) {
    const yaml = ['---', `id: ${JSON.stringify(node.id)}`, `layer: L${node.layer}`, `tags: ${JSON.stringify(node.conceptTags)}`,
      `needs_verification: ${node.needsVerification}`, '---'].join('\n');
    const sections = [yaml, `# ${node.name}`, node.en, node.essence, `## Định nghĩa\n${node.definition}`,
      `## Công thức\n${node.formula}`, `## Ví dụ\n${node.example}`, `## Hiểu lầm\n${node.misconception}`,
      `## Giải thích\n- Người mới: ${node.explain.beginner}\n- Sinh viên: ${node.explain.student}\n- Chuyên gia: ${node.explain.expert}`,
      `## Tự kiểm tra\n${node.quiz.question}\n\n${node.quiz.answer}`,
      `## Tiên quyết\n${bullets(node.prereqs.map(id => '- ' + wiki(id)))}`,
      `## Liên kết đi\n${bullets(outgoing.get(node.id))}`, `## Liên kết tới đây\n${bullets(incoming.get(node.id))}`];
    zip.file(`L${node.layer}/${names.get(node.id)}.md`, sections.filter(Boolean).join('\n\n'));
  }
  const index = [`# ${meta.domain}`, ...meta.layers.map(layer =>
    `## ${layer.short} · ${layer.name}\n${bullets(nodes.filter(node => node.layer === layer.layer).map(node => '- ' + wiki(node.id)))}`)];
  zip.file('00_Ban_do_tong_quan.md', index.join('\n\n'));
  downloadFile(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), `${data.id}-obsidian.zip`);
}
