import { escapeHTML } from './data.js';

export function createStudyTools({ state, nodeById, allNodes, allLinks, outgoingLinks, incomingLinks, layerColors, linkTypeColor,
  isNodeReady, refreshAppearance, selectNode, flyToNode, showToast, persistState, updateProgressUI, basicRoute = [], beforeStudyHighlight = () => {} }) {
      function computeLearningPath(targetId) {
        const needed = new Set();
        function collect(id) {
          if (needed.has(id)) return;
          needed.add(id);
          const n = nodeById.get(id);
          if (n && n.prereqs) n.prereqs.forEach(collect);
        }
        collect(targetId);

        const indeg = new Map();
        const adj = new Map();
        needed.forEach(id => { indeg.set(id, 0); adj.set(id, []); });
        needed.forEach(id => {
          const n = nodeById.get(id);
          (n.prereqs || []).forEach(p => {
            if (needed.has(p)) {
              adj.get(p).push(id);
              indeg.set(id, indeg.get(id) + 1);
            }
          });
        });

        const queue = Array.from(needed).filter(id => indeg.get(id) === 0)
          .sort((a, b) => nodeById.get(b).layer - nodeById.get(a).layer);
        const order = [];
        while (queue.length) {
          const u = queue.shift();
          order.push(u);
          adj.get(u).forEach(v => {
            indeg.set(v, indeg.get(v) - 1);
            if (indeg.get(v) === 0) {
              queue.push(v);
              queue.sort((a, b) => nodeById.get(b).layer - nodeById.get(a).layer);
            }
          });
        }

        highlightLearningPath(order, link => link.type === 'depends-on');
        renderLearningPath(order, 'topo');
        showToast(`Đã tính lộ trình ${order.length} bước từ vỏ L6 vào ${nodeById.get(targetId).id}`);
      }

      function showBasicRoute() {
        if (!basicRoute.length) return;
        highlightLearningPath(basicRoute, link => link.type !== 'branch');
        renderLearningPath(basicRoute, 'basic');
      }

      function highlightLearningPath(order, includeLink) {
        beforeStudyHighlight();
        state.highlightNodes = new Set(order);
        state.highlightLinks = new Set(allLinks.filter(l => {
          const s = typeof l.source === 'object' ? l.source.id : l.source;
          const t = typeof l.target === 'object' ? l.target.id : l.target;
          return includeLink(l) && state.highlightNodes.has(s) && state.highlightNodes.has(t);
        }));
        refreshAppearance();
      }

      function renderLearningPath(order, mode) {
        const out = document.getElementById('lpath-output');
        const isBasic = mode === 'basic';
        const heading = isBasic
          ? `Lộ trình cơ bản · <strong>${order.length}</strong> bước`
          : `Lộ trình từ vỏ ngoài → đích gồm <strong>${order.length}</strong> bước (đã tô sáng 3D):`;
        out.dataset.route = mode;
        out.innerHTML = `<div style="font-size:11.5px;color:var(--accent);margin-bottom:6px;">${heading}</div>` + order.map((id, i) => {
          const n = nodeById.get(id);
          const done = state.mastered[id];
          const status = done ? '✓ Đã hiểu' : (isBasic ? '' : (isNodeReady(n) ? '★ Sẵn sàng học' : 'Chờ bước trước'));
          return `<button type="button" class="path-step" data-jump="${id}">
            <span class="step-num" style="background:${done ? '#34d399' : layerColors[n.layer]};color:#0b0e14;">${i + 1}</span>
            <span style="flex:1;min-width:0;">
              <span style="display:block;font-size:11.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">[L${n.layer}] ${escapeHTML(n.name)}</span>
              <span class="path-step-status" style="display:block;font-size:10px;color:var(--muted);">${status}</span>
            </span>
          </button>`;
        }).join('');
        out.querySelectorAll('.path-step').forEach(el => {
          el.addEventListener('click', () => selectNode(nodeById.get(el.dataset.jump), true));
        });
        if (isBasic) updateBasicRouteProgress();
      }

      function updateBasicRouteProgress() {
        const out = document.getElementById('lpath-output');
        if (out.dataset.route !== 'basic') return;
        const nextId = basicRoute.find(id => !state.mastered[id]);
        for (const step of out.querySelectorAll('.path-step')) {
          const id = step.dataset.jump;
          const done = state.mastered[id];
          step.querySelector('.step-num').style.background = done ? '#34d399' : layerColors[nodeById.get(id).layer];
          step.querySelector('.path-step-status').textContent = done ? '✓ Đã hiểu' : id === nextId ? '★ Bước tiếp theo' : '';
        }
      }

      function computePathAB(startId, endId) {
        if (startId === endId) { showToast('Hãy chọn hai khái niệm khác nhau.'); return; }
        const visited = new Set([startId]);
        const parent = new Map();
        const q = [startId];
        let found = false;
        while (q.length) {
          const u = q.shift();
          if (u === endId) { found = true; break; }
          const rels = [...(outgoingLinks.get(u) || []), ...(incomingLinks.get(u) || [])];
          for (const l of rels) {
            const s = typeof l.source === 'object' ? l.source.id : l.source;
            const t = typeof l.target === 'object' ? l.target.id : l.target;
            const v = (s === u) ? t : s;
            if (!visited.has(v)) {
              visited.add(v);
              parent.set(v, { prev: u, link: l });
              q.push(v);
            }
          }
        }
        const out = document.getElementById('ab-output');
        if (!found) {
          out.innerHTML = '<div class="warn-box">Không tìm thấy đường nối giữa hai nút này.</div>';
          return;
        }
        const pathNodes = [], pathLinks = [];
        let cur = endId;
        while (cur !== startId) {
          pathNodes.unshift(cur);
          const info = parent.get(cur);
          pathLinks.unshift(info.link);
          cur = info.prev;
        }
        pathNodes.unshift(startId);

        beforeStudyHighlight();
        state.highlightNodes = new Set(pathNodes);
        state.highlightLinks = new Set(pathLinks);
        refreshAppearance();

        let html = `<div style="font-size:11.5px;color:var(--ok);margin-bottom:6px;">Cầu nối ngắn nhất: <strong>${pathLinks.length}</strong> bước</div>`;
        pathNodes.forEach((id, idx) => {
          const n = nodeById.get(id);
          html += `<div class="path-step" data-jump="${id}">
            <div class="step-num" style="background:${layerColors[n.layer]};color:#0b0e14;">${idx + 1}</div>
            <div style="font-size:11.5px;font-weight:600;">[L${n.layer}] ${escapeHTML(n.name)}</div>
          </div>`;
          if (idx < pathLinks.length) {
            const l = pathLinks[idx];
            html += `<div style="text-align:center;font-size:10.5px;color:${linkTypeColor[l.type]};margin:2px 0 4px;">↓ ${escapeHTML(l.type)} (${escapeHTML(l.label)})</div>`;
          }
        });
        out.innerHTML = html;
        out.querySelectorAll('.path-step').forEach(el => {
          el.addEventListener('click', () => selectNode(nodeById.get(el.dataset.jump), true));
        });
        flyToNode(nodeById.get(startId), 320);
      }

      function openFeynman(node) {
        if (!node) return;
        document.getElementById('feynman-node-name').textContent = `[L${node.layer}] ${node.name}`;
        document.getElementById('feynman-text').value = '';
        document.getElementById('feynman-answer').style.display = 'none';
        document.getElementById('btn-feynman-pass').style.display = 'none';
        document.getElementById('modal-feynman').classList.add('open');
      }

      const LEITNER_DAYS = [0, 1, 3, 7, 14, 30];
      function buildFlashcardQueue() {
        const filter = document.getElementById('fc-layer-filter').value;
        const now = Date.now();
        let pool = allNodes.filter(n => filter === 'all' || String(n.layer) === filter);
        pool.sort((a, b) => {
          const ra = state.leitner[a.id] || { box: 1, nextDue: 0 };
          const rb = state.leitner[b.id] || { box: 1, nextDue: 0 };
          const dueA = ra.nextDue <= now ? 0 : 1;
          const dueB = rb.nextDue <= now ? 0 : 1;
          if (dueA !== dueB) return dueA - dueB;
          return ra.box - rb.box || b.layer - a.layer;
        });
        state.fcQueue = pool;
        nextFlashcard();
      }
      function nextFlashcard() {
        if (!state.fcQueue.length) {
          document.getElementById('fc-question').textContent = 'Không có thẻ nào trong bộ lọc này.';
          return;
        }
        const n = state.fcQueue.shift();
        state.fcCurrent = n;
        const rec = state.leitner[n.id] || { box: 1, nextDue: 0 };
        document.getElementById('fc-status').textContent = `Còn ${state.fcQueue.length + 1} thẻ trong phiên • Hộp Leitner ${rec.box}/5`;
        document.getElementById('fc-box-badge').textContent = `Hộp ${rec.box} (ôn sau ${LEITNER_DAYS[rec.box]} ngày)`;
        document.getElementById('fc-node-label').textContent = `[L${n.layer}] ${escapeHTML(n.name)}`;
        document.getElementById('fc-question').textContent = n.quiz.question;
        document.getElementById('fc-answer').textContent = n.quiz.answer;
        document.getElementById('fc-answer').style.display = 'none';
        document.getElementById('btn-fc-reveal').style.display = 'inline-flex';
        document.getElementById('btn-fc-again').style.display = 'none';
        document.getElementById('btn-fc-good').style.display = 'none';
      }
      function rateFlashcard(remembered) {
        const n = state.fcCurrent;
        if (!n) return;
        const rec = state.leitner[n.id] || { box: 1, nextDue: 0 };
        const nextBox = remembered ? Math.min(5, rec.box + 1) : 1;
        state.leitner[n.id] = { box: nextBox, nextDue: Date.now() + LEITNER_DAYS[nextBox] * 86400000 };
        if (remembered && nextBox >= 3) state.mastered[n.id] = true;
        persistState();
        updateProgressUI();
        refreshAppearance();
        if (!remembered) state.fcQueue.push(n);
        nextFlashcard();
      }


  return { computeLearningPath, showBasicRoute, updateBasicRouteProgress, computePathAB, openFeynman, buildFlashcardQueue, rateFlashcard };
}
