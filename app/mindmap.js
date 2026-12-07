import { escapeHTML } from './data.js';
import { createGraph } from './graph.js';
import { createTopicMindmap } from './topic-map.js';
import { createStudyTools } from './study.js';
import { exportDataset, exportVault, downloadFile } from './formats.js';

export function mountMindmap(DATA, { session, createBranchLayout, save }) {

      const META = DATA.meta;
      const R_STEP = 122;
      const saved = session.progress;
      const settings = session.settings;

      // Pre-index nodes & adjacency
      const nodeById = new Map();
      const neighbors = new Map();
      const outgoingLinks = new Map();
      const incomingLinks = new Map();
      const layerColors = META.layers.map(l => l.color);
      const linkTypeColor = Object.fromEntries(META.linkTypes.map(lt => [lt.type, lt.color]));
      const tagColor = Object.fromEntries(META.tags.map(t => [t.id, t.color]));
      const tagName = Object.fromEntries(META.tags.map(t => [t.id, t.name]));

      const allNodes = DATA.nodes.map(n => {
        const copy = Object.assign({}, n);
        const rad = copy.layer * R_STEP;
        copy.x = copy.ux * rad;
        copy.y = copy.uy * rad;
        copy.z = copy.uz * rad;
        copy.vx = 0; copy.vy = 0; copy.vz = 0;
        if (copy.layer === 0) {
          copy.fx = 0; copy.fy = 0; copy.fz = 0;
        }
        nodeById.set(copy.id, copy);
        neighbors.set(copy.id, new Set());
        outgoingLinks.set(copy.id, []);
        incomingLinks.set(copy.id, []);
        return copy;
      });

      const allLinks = DATA.links.map(l => {
        const copy = Object.assign({}, l);
        neighbors.get(l.source).add(l.target);
        neighbors.get(l.target).add(l.source);
        outgoingLinks.get(l.source).push(copy);
        incomingLinks.get(l.target).push(copy);
        return copy;
      });

      const state = {
        ...settings,
        pinnedGraphNodeId: null,
        linkPinId: null,
        activeLayers: new Set(settings.activeLayers),
        activeLinkTypes: new Set(settings.activeLinkTypes),
        activeTags: new Set(settings.activeTags),
        hoveredNode: null,
        selectedNode: null,
        highlightNodes: new Set(),
        highlightLinks: new Set(),
        mastered: saved.mastered || {},
        leitner: saved.leitner || {},
        fcQueue: [],
        fcCurrent: null,
        diving: false
      };

      function showToast(msg) {
        const el = document.getElementById('toast');
        el.textContent = msg;
        el.classList.add('show');
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
      }

      function isNodeReady(n) {
        if (state.mastered[n.id]) return false;
        if (!n.prereqs || n.prereqs.length === 0) return true;
        return n.prereqs.every(pid => !!state.mastered[pid]);
      }

      function getMissingPrereqs(n) {
        if (!n.prereqs) return [];
        return n.prereqs.filter(pid => !state.mastered[pid]);
      }

      function getFilteredGraph() {
        let allowedByLocal = null;
        const localAnchor = state.linkPinId || state.selectedNode?.id;
        if (state.localMode && localAnchor) {
          allowedByLocal = new Set([localAnchor]);
          let frontier = [localAnchor];
          for (let step = 0; step < state.localDepth; step++) {
            const next = [];
            frontier.forEach(uid => {
              const nbrs = neighbors.get(uid);
              if (nbrs) nbrs.forEach(vid => {
                if (!allowedByLocal.has(vid)) {
                  allowedByLocal.add(vid);
                  next.push(vid);
                }
              });
            });
            frontier = next;
          }
        }

        const visibleNodes = allNodes.filter(n => {
          if (!state.activeLayers.has(n.layer)) return false;
          if (state.depthDir === 'inward') {
            if (n.layer < 6 - state.depthVal) return false;
          } else {
            if (n.layer > state.depthVal) return false;
          }
          if (state.layout === 'snowflake') {
            if (!branch.includes(n)) return false;
          } else if (!n.tags.some(t => state.activeTags.has(t))) return false;
          if (allowedByLocal && !allowedByLocal.has(n.id)) return false;
          return true;
        });

        const visSet = new Set(visibleNodes.map(n => n.id));
        const visibleLinks = allLinks.filter(l => {
          const s = typeof l.source === 'object' ? l.source.id : l.source;
          const t = typeof l.target === 'object' ? l.target.id : l.target;
          return visSet.has(s) && visSet.has(t) && state.activeLinkTypes.has(l.type);
        });

        return { nodes: visibleNodes, links: visibleLinks };
      }

      function getNodeColor(n) {
        if (state.gapMode) {
          if (state.mastered[n.id]) return '#34d399';
          if (isNodeReady(n)) return '#38bdf8';
          return '#7f1d1d';
        }
        if (state.mastered[n.id]) return '#34d399';
        return state.layout === 'snowflake' && n.layer ? tagColor[n.tags[0]] : layerColors[n.layer];
      }

      function formatTooltipHtml(n) {
        return `<div style="background:rgba(15,19,28,0.95);border:1px solid ${layerColors[n.layer]};padding:6px 9px;border-radius:7px;max-width:260px;font-family:Inter,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.6);">
          <div style="font-size:10px;color:${layerColors[n.layer]};font-weight:700;">L${n.layer} • ${n.id} ${state.mastered[n.id] ? '✓ Đã hiểu' : (isNodeReady(n) ? '★ Sẵn sàng' : '')}</div>
          <div style="font-size:12px;font-weight:600;color:#f8fafc;margin:2px 0;">${escapeHTML(n.name)}</div>
          <div style="font-size:11px;color:#94a3b8;">${escapeHTML(n.essence.slice(0, 110))}${n.essence.length > 110 ? '…' : ''}</div>
        </div>`;
      }


      // =========================================================================
      // Crisp Dark Glowing Pill-Card 3D Sprite Builder (Obsidian / Mindmap Card Style)
      // =========================================================================
      const spriteTexCache = new Map();

      function shortNodeTitle(name) {
        let s = name.replace(/\s*\([^)]{14,}\)/g, '').trim();
        if (s.length > 26) s = s.slice(0, 24).trim() + '…';
        return s;
      }

      function createPillSpriteTexture(n, borderColor, isFocused, isDimmed) {
        const snowflakeCore = state.layout === 'snowflake' && n.layer === 0;
        const key = `${n.id}|${snowflakeCore ? 1 : 0}|${borderColor}|${isFocused ? 1 : 0}|${isDimmed ? 1 : 0}|${state.mastered[n.id] ? 1 : 0}`;
        if (spriteTexCache.has(key)) return spriteTexCache.get(key);

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const dpr = 2;
        const label = snowflakeCore ? META.shortTitle : shortNodeTitle(n.name);
        const prefix = `L${n.layer}`;
        const isCore = (n.layer === 0);

        const fontSize = isCore ? 20 : 16;
        ctx.font = `600 ${fontSize * dpr}px Inter, -apple-system, sans-serif`;
        const textW = ctx.measureText(label).width / dpr;
        const padX = isCore ? 20 : 15;
        const badgeW = 30;
        const w = Math.max(isCore ? 230 : 145, Math.min(310, textW + padX * 2 + badgeW + 14));
        const h = isCore ? 50 : 38;
        const glowPad = 12;

        canvas.width = Math.ceil((w + glowPad * 2) * dpr);
        canvas.height = Math.ceil((h + glowPad * 2) * dpr);
        ctx.scale(dpr, dpr);

        const x = glowPad, y = glowPad, r = h / 2;

        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.lineTo(x + r, y + h);
        ctx.arcTo(x, y + h, x, y + r, r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();

        ctx.save();
        if (!isDimmed) {
          ctx.shadowColor = borderColor;
          ctx.shadowBlur = isFocused || isCore ? 16 : 8;
        }
        ctx.fillStyle = isFocused
          ? 'rgba(13, 30, 52, 0.97)'
          : (isDimmed ? 'rgba(10, 14, 22, 0.42)' : 'rgba(10, 17, 30, 0.93)');
        ctx.fill();
        ctx.restore();

        ctx.lineWidth = isFocused || isCore ? 2.6 : 1.7;
        ctx.strokeStyle = isDimmed ? 'rgba(71, 85, 105, 0.35)' : borderColor;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x + 16, y + h / 2, isCore ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = isDimmed ? 'rgba(100,116,139,0.4)' : borderColor;
        ctx.fill();

        ctx.font = `700 ${fontSize - 3}px JetBrains Mono, monospace`;
        ctx.fillStyle = isDimmed ? 'rgba(148,163,184,0.35)' : borderColor;
        ctx.textBaseline = 'middle';
        ctx.fillText(prefix, x + 26, y + h / 2 + 0.5);

        ctx.font = `600 ${fontSize}px Inter, -apple-system, sans-serif`;
        ctx.fillStyle = isDimmed ? 'rgba(148,163,184,0.35)' : '#f8fafc';
        const maxTextW = w - (padX + badgeW + 18);
        ctx.fillText(label, x + 50, y + h / 2 + 0.5, maxTextW);

        if (state.mastered[n.id]) {
          ctx.font = '700 13px Inter, sans-serif';
          ctx.fillStyle = '#34d399';
          ctx.fillText('✓', x + w - 18, y + h / 2 + 0.5);
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        const entry = { tex, aspect: (w + glowPad * 2) / (h + glowPad * 2), anchorX: (glowPad + 16) / (w + glowPad * 2), isCore };
        if (spriteTexCache.size > 1200) spriteTexCache.clear();
        spriteTexCache.set(key, entry);
        return entry;
      }

      function makeNodeCardSprite(n) {
        const col = getNodeColor(n);
        const entry = createPillSpriteTexture(n, col, n.layer === 0, false);
        const mat = new THREE.SpriteMaterial({
          map: entry.tex,
          transparent: true,
          depthWrite: false,
          opacity: 0.98
        });
        const sprite = new THREE.Sprite(mat);
        const snowflakeCard = state.layout === 'snowflake';
        if (snowflakeCard) sprite.center.set(entry.anchorX, 0.5);
        const baseH = snowflakeCard ? (n.layer === 0 ? 32 : 20) : (n.layer === 0 ? 48 : Math.max(27, Math.min(35, 25 + n.degree * 0.55)));
        sprite.scale.set(baseH * entry.aspect, baseH, 1);
        sprite.userData.node = n;
        sprite.userData.baseH = baseH;
        return sprite;
      }

      // =========================================================================
      // Pure THREE.js 3D Force Graph Fallback Engine (auto-activates if 3d-force-graph CDN unavailable)
      // =========================================================================
      const rootNote = nodeById.get(META.rootId);
      const branch = createBranchLayout({
        meta: META, allNodes, nodeById, tagColor, state, getGraph: () => Graph,
        updateGraphData, resetCamera, refreshAppearance, selectNode, releasePin
      }, settings.branch);
      branch.kind = META.branchLayout;

      const container = document.getElementById('graph-container');
      const Graph = createGraph(container, { state, nodeById, linkTypeColor, branch,
        getNodeColor, makeNodeCardSprite, createPillSpriteTexture, formatTooltipHtml,
        refreshAppearance, releasePin, syncSettings: scheduleSave, setShellFocus });
      Graph.onNodeHover(node => {
        if (state.hoveredNode === node) return;
        state.hoveredNode = node || null;
        refreshAppearance();
      }).onNodeClick(selectNode);

      // Custom 3D spherical concentric force + alternate layouts
      function applyLayoutForces() {
        const mode = state.layout;
        allNodes.forEach(n => {
          if (n.layer === 0 && mode === 'concentric') {
            n.fx = 0; n.fy = 0; n.fz = 0;
          } else {
            n.fx = undefined; n.fy = undefined; n.fz = undefined;
          }
        });

        Graph.d3Force('customLayout', function (alpha) {
          const nodes = Graph.graphData().nodes;
          if (mode === 'concentric') {
            const kRadial = 0.55 * alpha;
            const kAngular = 0.18 * alpha;
            for (let i = 0; i < nodes.length; i++) {
              const n = nodes[i];
              if (n.layer === 0) {
                n.x = 0; n.y = 0; n.z = 0;
                n.vx = 0; n.vy = 0; n.vz = 0;
                continue;
              }
              const targetR = n.layer * R_STEP;
              const x = n.x || n.ux * targetR;
              const y = n.y || n.uy * targetR;
              const z = n.z || n.uz * targetR;
              const r = Math.sqrt(x * x + y * y + z * z) || 1;
              const dr = (targetR - r) / r;
              n.vx += x * dr * kRadial;
              n.vy += y * dr * kRadial;
              n.vz += z * dr * kRadial;
              const tx = n.ux * targetR, ty = n.uy * targetR, tz = n.uz * targetR;
              n.vx += (tx - x) * kAngular;
              n.vy += (ty - y) * kAngular;
              n.vz += (tz - z) * kAngular;
            }
          } else if (mode === 'signal') {
            const kZ = 0.45 * alpha;
            const kSec = 0.08 * alpha;
            for (let i = 0; i < nodes.length; i++) {
              const n = nodes[i];
              const targetZ = META.signalStages.length && n.signalStage !== null ? (n.signalStage - 2.5) * 145 : (3 - n.layer) * 145;
              n.vz += (targetZ - (n.z || 0)) * kZ;
              const secIdx = META.tags.findIndex(t => t.id === n.tags[0]);
              const ang = (secIdx / META.tags.length) * Math.PI * 2;
              const radXY = 140 + n.layer * 28;
              n.vx += (Math.cos(ang) * radXY - (n.x || 0)) * kSec;
              n.vy += (Math.sin(ang) * radXY - (n.y || 0)) * kSec;
            }
          } else if (mode === 'cluster') {
            const kC = 0.22 * alpha;
            for (let i = 0; i < nodes.length; i++) {
              const n = nodes[i];
              const secIdx = META.tags.findIndex(t => t.id === n.tags[0]);
              const ang = (secIdx / META.tags.length) * Math.PI * 2;
              const cx = Math.cos(ang) * 320;
              const cy = ((secIdx % 2) ? 90 : -90);
              const cz = Math.sin(ang) * 320;
              n.vx += (cx - (n.x || 0)) * kC;
              n.vy += (cy - (n.y || 0)) * kC;
              n.vz += (cz - (n.z || 0)) * kC;
            }
          }
        });

        updateShellWireframes();
        Graph.d3ReheatSimulation();
      }

      // Concentric Translucent Shell Wireframes
      const shellGroup = new THREE.Group();
      Graph.scene().add(shellGroup);

      function buildShellWireframes() {
        while (shellGroup.children.length) shellGroup.remove(shellGroup.children[0]);
        for (let k = 1; k <= 6; k++) {
          const geo = new THREE.SphereGeometry(k * R_STEP, 28, 18);
          const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(layerColors[k]),
            wireframe: true,
            transparent: true,
            opacity: 0.065,
            depthWrite: false
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.layer = k;
          shellGroup.add(mesh);
        }
        const coreGeo = new THREE.SphereGeometry(24, 24, 24);
        const coreMat = new THREE.MeshBasicMaterial({
          color: 0xff3b5c, transparent: true, opacity: 0.16, depthWrite: false
        });
        const coreHalo = new THREE.Mesh(coreGeo, coreMat);
        coreHalo.userData.layer = 0;
        shellGroup.add(coreHalo);
      }
      buildShellWireframes();

      function updateShellWireframes() {
        const show = state.showShells && state.layout === 'concentric';
        shellGroup.visible = show;
        if (!show) return;
        shellGroup.children.forEach(mesh => {
          const k = mesh.userData.layer;
          let vis = state.activeLayers.has(k);
          if (state.depthDir === 'inward') {
            if (k < 6 - state.depthVal) vis = false;
          } else {
            if (k > state.depthVal) vis = false;
          }
          mesh.visible = vis;
        });
      }

      function setShellFocus(focused) {
        for (const { material, userData } of shellGroup.children) {
          material.opacity = userData.layer === 0 ? (focused ? 0.05 : 0.16) : (focused ? 0.016 : 0.065);
        }
      }

      function refreshAppearance() { Graph.refresh(); }

      function updateGraphData() {
        const snowflakeActive = state.layout === 'snowflake';
        if (!snowflakeActive) releasePin();
        branch.place(snowflakeActive);
        const title = document.getElementById('brand-layout-description');
        if (snowflakeActive) {
          title.textContent = branch.scope.topics.size
            ? branch.scope.topics.size + ' chủ đề đã chọn · Toàn cảnh để hiện lại tất cả'
            : (META.branchLayout === 'tree' ? 'Rễ cây 3D' : 'Bông tuyết 3D') + ' · Kéo để xoay';
        } else {
          title.textContent = document.getElementById('layout-mode').selectedOptions[0].textContent;
        }
        branch.sync();
        let g = getFilteredGraph();
        if (state.linkPinId && !g.nodes.some(node => node.id === state.linkPinId)) {
          clearLinkPin();
          if (state.localMode) g = getFilteredGraph();
        }
        branch.update(g.nodes);
        Graph.graphData(g);
        syncLinkPin();
        applyLayoutForces();
        updateProgressUI();
      }

      function releasePin() {
        if (!state.pinnedGraphNodeId) return false;
        if (state.selectedNode?.id === state.pinnedGraphNodeId) {
          state.selectedNode = null;
          document.getElementById('right-panel').classList.remove('open');
        }
        state.pinnedGraphNodeId = null;
        state.hoveredNode = null;
        return true;
      }

      function syncLinkPin() {
        const status = document.getElementById('link-pin-status');
        const button = document.getElementById('btn-pin-links');
        const pinned = nodeById.get(state.linkPinId);
        const selectedIsPinned = Boolean(pinned && pinned.id === state.selectedNode?.id);
        status.hidden = !pinned;
        const label = document.getElementById('link-pin-label');
        label.textContent = pinned ? 'Đang ghim ' + pinned.name : '';
        label.title = pinned?.name || '';
        button.textContent = selectedIsPinned ? 'Bỏ ghim liên kết' : 'Ghim liên kết';
        button.setAttribute('aria-pressed', String(selectedIsPinned));
        button.classList.toggle('active', selectedIsPinned);
        button.disabled = !state.selectedNode || !Graph.graphData().nodes.includes(state.selectedNode);
      }

      function clearLinkPin() {
        if (!state.linkPinId) return false;
        state.linkPinId = null;
        syncLinkPin();
        return true;
      }

      function updateLinkPinAppearance() {
        if (state.localMode) updateGraphData();
        else refreshAppearance();
      }

      function unpinLinks() {
        if (clearLinkPin()) updateLinkPinAppearance();
      }

      function toggleLinkPin(node) {
        if (node?.id === state.linkPinId) {
          unpinLinks();
        } else if (node && Graph.graphData().nodes.includes(node)) {
          state.pinnedGraphNodeId = null;
          state.linkPinId = node.id;
          syncLinkPin();
          updateLinkPinAppearance();
        }
      }

      function resetCamera(clearFilters = true) {
        if (clearFilters !== false) unpinLinks();
        if (state.layout === 'snowflake') {
          if (releasePin()) refreshAppearance();
          if (clearFilters !== false && branch.clear()) updateGraphData();
          const view = branch.home();
          Graph.cameraPosition(view, { x: 0, y: 0, z: 0 }, 850);
          return;
        }
        Graph.cameraPosition({ x: 0, y: 180, z: 980 }, { x: 0, y: 0, z: 0 }, 1100);
      }

      function flyToNode(node, dist = 170) {
        const x = node.x || 0, y = node.y || 0, z = node.z || 0;
        const norm = Math.hypot(x, y, z) || 1;
        const ratio = (norm + dist) / norm;
        const camPos = (norm < 10)
          ? { x: 0, y: 40, z: dist }
          : { x: x * ratio, y: y * ratio + 20, z: z * ratio };
        Graph.cameraPosition(camPos, { x, y, z }, 900);
      }

      function diveIntoCore() {
        if (state.diving) return;
        state.diving = true;
        if (state.layout !== 'concentric') {
          switchLayout('concentric');
        }
        showToast('Đang lặn từ Vỏ nền tảng L6 xuyên qua các lớp vào Tâm L0...');
        const waypoints = [
          { pos: { x: 180, y: 120, z: 760 }, look: { x: 0, y: 0, z: 0 }, ms: 1000, msg: 'Vỏ L6: Nguyên lý gốc & Khái niệm cơ bản' },
          { pos: { x: 120, y: 80, z: 540 }, look: { x: 0, y: 0, z: 0 }, ms: 900, msg: 'Lớp L5–L4: Đại lượng, Đơn vị & Vi tố' },
          { pos: { x: 65, y: 45, z: 320 }, look: { x: 0, y: 0, z: 0 }, ms: 900, msg: 'Lớp L3–L2: Định luật & Hệ thống' },
          { pos: { x: 25, y: 18, z: 145 }, look: { x: 0, y: 0, z: 0 }, ms: 1000, msg: 'Lõi L1 → Tâm L0: Bài toán tối thượng!' }
        ];
        let delay = 0;
        waypoints.forEach((wp, idx) => {
          setTimeout(() => {
            Graph.cameraPosition(wp.pos, wp.look, wp.ms);
            showToast(wp.msg);
            if (idx === waypoints.length - 1) {
              setTimeout(() => {
                state.diving = false;
                selectNode(rootNote, false);
              }, wp.ms);
            }
          }, delay);
          delay += wp.ms + 120;
        });
      }

      function selectNode(node, fly = true) {
        state.selectedNode = node;
        if (fly) flyToNode(node);
        if (state.localMode) updateGraphData();
        else refreshAppearance();
        renderNotePanel(node);
        if (compact.matches) setFiltersOpen(false);
        document.getElementById('right-panel').classList.add('open');
      }

      function renderNotePanel(n) {
        if (!n) return;
        syncLinkPin();
        const lMeta = META.layers[n.layer];
        document.getElementById('note-id-line').textContent = `${n.id} • ${lMeta.short} (${lMeta.name}) • ${META.signalStages[n.signalStage] || tagName[n.branch] || ""}`;
        document.getElementById('note-title').textContent = n.name;
        const englishTitle = document.getElementById('note-english-title');
        englishTitle.textContent = n.en || '';
        const collapseButton = document.getElementById('pwr-collapse-note');
        collapseButton.hidden = state.layout !== 'snowflake' || !branch.canCollapse(n);
        collapseButton.textContent = branch.isCollapsed?.(n) ? 'Mở rộng nhánh' : 'Thu gọn nhánh';

        const badgesEl = document.getElementById('note-badges');
        badgesEl.innerHTML = '';
        const lBadge = document.createElement('span');
        lBadge.className = 'badge';
        lBadge.style.borderColor = lMeta.color;
        lBadge.style.color = lMeta.color;
        lBadge.textContent = lMeta.short;
        badgesEl.appendChild(lBadge);

        (n.conceptTags.length ? n.conceptTags : n.tags).forEach(tid => {
          const tb = document.createElement('span');
          tb.className = 'badge';
          tb.style.color = tagColor[tid] || '#cbd5e1';
          tb.textContent = '#' + (tagName[tid] || tid);
          badgesEl.appendChild(tb);
        });

        if (n.needsVerification) {
          const vb = document.createElement('span');
          vb.className = 'badge';
          vb.style.borderColor = '#fbbf24';
          vb.style.color = '#fde68a';
          vb.textContent = '⚠ Tiền tuyến — Cần kiểm chứng cập nhật';
          badgesEl.appendChild(vb);
        }

        const btnM = document.getElementById('btn-toggle-mastered');
        if (state.mastered[n.id]) {
          btnM.className = 'btn sm success';
          btnM.textContent = '✓ Đã hiểu (Bỏ đánh dấu)';
        } else {
          btnM.className = 'btn sm';
          btnM.textContent = '○ Đánh dấu Đã hiểu';
        }

        const missing = getMissingPrereqs(n);
        let statusHtml = '';
        if (!state.mastered[n.id]) {
          if (missing.length > 0) {
            statusHtml = `<div class="gap-alert">⚠ <strong>Cảnh báo lỗ hổng nền tảng:</strong> Bạn chưa đánh dấu "Đã hiểu" ${missing.length} kiến thức tiên quyết bên ngoài (${missing.slice(0, 3).map(id => nodeById.get(id).id).join(', ')}${missing.length > 3 ? '…' : ''}). Hãy học từ vỏ vào tâm!</div>`;
          } else {
            statusHtml = `<div class="ready-alert">★ <strong>Sẵn sàng học ngay!</strong> Bạn đã nắm đủ mọi điều kiện tiên quyết của nút này.</div>`;
          }
        }

        const outL = outgoingLinks.get(n.id) || [];
        const inL = incomingLinks.get(n.id) || [];

        const prereqHtml = (n.prereqs && n.prereqs.length)
          ? n.prereqs.map(pid => {
              const p = nodeById.get(pid);
              const done = state.mastered[pid];
              return `<button class="wikilink" data-jump="${pid}">
                <span>${done ? '✓' : '○'} <strong style="color:${layerColors[p.layer]}">L${p.layer}</strong> ${escapeHTML(p.name)}</span>
                <span class="wl-tag">cần trước</span>
              </button>`;
            }).join('')
          : '<div style="font-size:12px;color:var(--muted);">Nút gốc vỏ ngoài L6 — không yêu cầu điều kiện tiên quyết.</div>';

        const backlinksHtml = inL.length
          ? inL.map(l => {
              const sid = typeof l.source === 'object' ? l.source.id : l.source;
              const s = nodeById.get(sid);
              return `<button class="wikilink" data-jump="${sid}">
                <span><strong style="color:${layerColors[s.layer]}">L${s.layer}</strong> ${escapeHTML(s.name)}</span>
                <span class="wl-tag" style="color:${linkTypeColor[l.type]}">${escapeHTML(l.label)}</span>
              </button>`;
            }).join('')
          : '<div style="font-size:12px;color:var(--muted);">Đây là nút Tâm tối thượng L0.</div>';

        const otherOut = outL.filter(l => l.type !== 'depends-on');
        const otherHtml = otherOut.length
          ? `<div class="note-block"><h4>Liên kết ngữ nghĩa khác (${otherOut.length})</h4><div class="wikilink-list">` +
            otherOut.map(l => {
              const tid = typeof l.target === 'object' ? l.target.id : l.target;
              const t = nodeById.get(tid);
              return `<button class="wikilink" data-jump="${tid}">
                <span><strong style="color:${layerColors[t.layer]}">L${t.layer}</strong> ${escapeHTML(t.name)}</span>
                <span class="wl-tag" style="color:${linkTypeColor[l.type]}">${escapeHTML(l.type)}: ${escapeHTML(l.label)}</span>
              </button>`;
            }).join('') + `</div></div>`
          : '';

        const body = document.getElementById('note-body');
        body.innerHTML = `
          ${statusHtml}
          <div class="essence-box">
            <div class="essence-label">Bản chất (Vì sao tồn tại &amp; thực sự là gì)</div>
            <div>${escapeHTML(n.essence)}</div>
          </div>
          <div class="note-block">
            <h4>Định nghĩa chính xác</h4>
            <div>${escapeHTML(n.definition)}</div>
          </div>
          <div class="note-block">
            <h4>Công thức / Đại lượng / Đơn vị</h4>
            <div class="formula-box">${escapeHTML(n.formula)}</div>
          </div>
          <div class="note-block">
            <h4>Ví dụ cụ thể</h4>
            <div>${escapeHTML(n.example)}</div>
          </div>
          <div class="note-block">
            <h4>Hiểu lầm phổ biến</h4>
            <div class="warn-box">${escapeHTML(n.misconception)}</div>
          </div>
          <div class="note-block">
            <h4>Giải thích 3 cấp độ</h4>
            <div class="level-tabs">
              <div class="level-tab ${state.explainLevel==='beginner'?'active':''}" data-lvl="beginner">Người mới</div>
              <div class="level-tab ${state.explainLevel==='student'?'active':''}" data-lvl="student">Sinh viên</div>
              <div class="level-tab ${state.explainLevel==='expert'?'active':''}" data-lvl="expert">Chuyên gia</div>
            </div>
            <div id="explain-text" style="background:rgba(255,255,255,0.03);padding:9px 10px;border-radius:7px;border:1px solid var(--border);font-size:12.5px;">
              ${escapeHTML(n.explain[state.explainLevel])}
            </div>
          </div>
          <div class="note-block">
            <h4>Câu hỏi tự kiểm tra</h4>
            <div style="background:rgba(255,255,255,0.03);padding:9px 10px;border-radius:7px;border:1px solid var(--border);">
              <div style="font-weight:600;margin-bottom:6px;">${escapeHTML(n.quiz.question)}</div>
              <button id="btn-inline-ans" class="btn sm">👁 Hiện đáp án</button>
              <div id="inline-ans-box" style="display:none;margin-top:8px;padding-top:8px;border-top:1px solid var(--border);color:#a7f3d0;">
                ${escapeHTML(n.quiz.answer)}
              </div>
            </div>
          </div>
          <div class="note-block">
            <h4>Điều kiện tiên quyết (Cần học trước từ vỏ ngoài — ${n.prereqs.length})</h4>
            <div class="wikilink-list">${prereqHtml}</div>
          </div>
          ${otherHtml}
          <div class="note-block">
            <h4>Backlinks (Nút dẫn vào lõi &amp; liên kết tới đây — ${inL.length})</h4>
            <div class="wikilink-list">${backlinksHtml}</div>
          </div>
        `;

        body.querySelectorAll('.level-tab').forEach(tab => {
          tab.addEventListener('click', () => {
            state.explainLevel = tab.dataset.lvl;
            body.querySelectorAll('.level-tab').forEach(t => t.classList.toggle('active', t === tab));
            document.getElementById('explain-text').textContent = n.explain[state.explainLevel];
          });
        });
        const btnAns = document.getElementById('btn-inline-ans');
        if (btnAns) {
          btnAns.addEventListener('click', () => {
            const box = document.getElementById('inline-ans-box');
            const open = box.style.display === 'block';
            box.style.display = open ? 'none' : 'block';
            btnAns.textContent = open ? '👁 Hiện đáp án' : 'Ẩn đáp án';
          });
        }
        body.querySelectorAll('.wikilink[data-jump]').forEach(btn => {
          btn.addEventListener('click', () => {
            const target = nodeById.get(btn.dataset.jump);
            if (target) selectNode(target, true);
          });
        });
      }

      function buildStaticUI() {
        const lf = document.getElementById('layer-filters');
        lf.innerHTML = '';
        META.layers.slice().reverse().forEach(l => {
          const row = document.createElement('div');
          row.className = 'layer-row';
          row.dataset.layer = l.layer;
          row.innerHTML = `
            <span class="chip-dot" style="background:${l.color};box-shadow:0 0 6px ${l.color}"></span>
            <div class="layer-bar-wrap">
              <div class="layer-bar-label">
                <span><strong>${escapeHTML(l.short)}</strong> ${escapeHTML(l.name.replace(/^[^:]+:\s*/, ''))}</span>
                <span id="lpct-${l.layer}" style="color:var(--muted);">0%</span>
              </div>
              <div class="progress-track"><div id="lbar-${l.layer}" class="progress-fill" style="width:0%;background:${l.color};"></div></div>
            </div>
          `;
          row.addEventListener('click', () => {
            if (state.activeLayers.has(l.layer)) state.activeLayers.delete(l.layer);
            else state.activeLayers.add(l.layer);
            row.classList.toggle('off', !state.activeLayers.has(l.layer));
            updateGraphData();
          });
          lf.appendChild(row);
        });

        const ltf = document.getElementById('link-type-filters');
        ltf.innerHTML = '';
        META.linkTypes.forEach(lt => {
          const c = document.createElement('div');
          c.className = 'chip';
          c.dataset.ltype = lt.type;
          c.innerHTML = `<span class="chip-dot" style="background:${lt.color}"></span>${escapeHTML(lt.type)}`;
          c.addEventListener('click', () => {
            if (state.activeLinkTypes.has(lt.type)) state.activeLinkTypes.delete(lt.type);
            else state.activeLinkTypes.add(lt.type);
            c.classList.toggle('off', !state.activeLinkTypes.has(lt.type));
            updateGraphData();
          });
          ltf.appendChild(c);
        });

        const tf = document.getElementById('tag-filters');
        tf.innerHTML = '';
        META.tags.forEach(t => {
          const c = document.createElement('div');
          c.className = 'chip';
          c.dataset.tag = t.id;
          c.innerHTML = `<span class="chip-dot" style="background:${t.color}"></span>${escapeHTML(t.name)}`;
          c.addEventListener('click', () => {
            if (state.activeTags.has(t.id)) state.activeTags.delete(t.id);
            else state.activeTags.add(t.id);
            c.classList.toggle('off', !state.activeTags.has(t.id));
            updateGraphData();
          });
          tf.appendChild(c);
        });

        const bnav = document.getElementById('bottom-nav');
        bnav.innerHTML = '';
        META.layers.slice().reverse().forEach(l => {
          const p = document.createElement('div');
          p.className = 'shell-pill';
          p.innerHTML = `<span class="chip-dot" style="background:${l.color}"></span>${escapeHTML(l.short)}`;
          p.title = `Bay tới lớp ${escapeHTML(l.short)}: ${escapeHTML(l.name)}`;
          p.addEventListener('click', () => {
            const dist = l.layer === 0 ? 150 : l.layer * R_STEP + 190;
            Graph.cameraPosition({ x: dist * 0.25, y: dist * 0.2, z: dist }, { x: 0, y: 0, z: 0 }, 900);
            showToast(`Đang quan sát ${escapeHTML(l.name)}`);
          });
          bnav.appendChild(p);
        });

        const sortedForSelect = allNodes.slice().sort((a, b) => a.layer - b.layer || a.id.localeCompare(b.id));
        const optHtml = sortedForSelect.map(n => `<option value="${n.id}">[L${n.layer}] ${escapeHTML(n.name)}</option>`).join('');
        document.getElementById('path-target-select').innerHTML = optHtml;
        document.getElementById('path-target-select').value = rootNote.id;
        document.getElementById('ab-start').innerHTML = optHtml;
        document.getElementById('ab-start').value = sortedForSelect.at(-1).id;
        document.getElementById('ab-end').innerHTML = optHtml;
        document.getElementById('ab-end').value = rootNote.id;

        const degs = allNodes.map(n => n.degree);
        const orphanCount = degs.filter(degree => degree === 0).length;
        const prerequisiteCoverage = new Set(allNodes.flatMap(node => node.prereqs.filter(id => nodeById.get(id)?.layer === node.layer + 1)));
        const upperLayerNodes = allNodes.filter(node => node.layer > 0).length;
        document.getElementById('graph-audit-box').innerHTML = `
          <div>• Tổng số nút nguyên tử: <strong style="color:#f8fafc">${allNodes.length}</strong> (7 lớp L0–L6)</div>
          <div>• Tổng số liên kết có hướng: <strong style="color:#f8fafc">${allLinks.length}</strong> (${META.linkTypes.length} loại quan hệ)</div>
          <div>• Nút mồ côi: <strong>${orphanCount}</strong></div>
          <div>• Bậc kết nối: min <strong>${Math.min(...degs)}</strong>, max <strong>${Math.max(...degs)}</strong>, TB <strong>${(degs.reduce((a,b)=>a+b,0)/degs.length).toFixed(2)}</strong></div>
          <div>• Có vai trò tiên quyết cho lớp kế trên: <strong>${prerequisiteCoverage.size}/${upperLayerNodes}</strong></div>
        `;
      }

      function updateProgressUI() {
        const total = allNodes.length;
        const mCount = Object.keys(state.mastered).filter(id => state.mastered[id]).length;
        const rCount = allNodes.filter(isNodeReady).length;
        const now = Date.now();
        const dueCount = allNodes.filter(n => {
          const rec = state.leitner[n.id];
          return !rec || rec.nextDue <= now;
        }).length;

        document.getElementById('stat-mastered').textContent = Math.round((mCount / total) * 100) + '%';
        document.getElementById('stat-ready').textContent = rCount;
        document.getElementById('stat-due').textContent = dueCount;
        updateBasicRouteProgress();

        for (let k = 0; k <= 6; k++) {
          const inLayer = allNodes.filter(n => n.layer === k);
          const done = inLayer.filter(n => state.mastered[n.id]).length;
          const pct = inLayer.length ? Math.round((done / inLayer.length) * 100) : 0;
          const pctEl = document.getElementById(`lpct-${k}`);
          const barEl = document.getElementById(`lbar-${k}`);
          if (pctEl) pctEl.textContent = `${done}/${inLayer.length} (${pct}%)`;
          if (barEl) barEl.style.width = pct + '%';
        }
      }

      function normalizeVN(str) {
        return str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
      }
      function fuzzyScore(query, text) {
        const q = normalizeVN(query.trim());
        const t = normalizeVN(text);
        if (!q) return 0;
        if (t.includes(q)) return 100 - t.indexOf(q) * 0.1;
        let qi = 0, score = 0;
        for (let ti = 0; ti < t.length && qi < q.length; ti++) {
          if (t[ti] === q[qi]) { score += 2; qi++; }
        }
        return qi === q.length ? score : 0;
      }

      const searchInput = document.getElementById('search-input');
      const searchResults = document.getElementById('search-results');
      searchInput.addEventListener('input', () => {
        const q = searchInput.value.trim();
        if (!q) { searchResults.classList.remove('open'); return; }
        const matches = allNodes
          .map(n => ({ n, s: Math.max(fuzzyScore(q, n.name) * 1.5, fuzzyScore(q, n.id) * 1.4, fuzzyScore(q, n.essence), fuzzyScore(q, n.formula)) }))
          .filter(x => x.s > 0)
          .sort((a, b) => b.s - a.s)
          .slice(0, 12);

        if (!matches.length) {
          searchResults.innerHTML = '<div style="padding:10px;color:var(--muted);font-size:12px;">Không tìm thấy nút phù hợp.</div>';
        } else {
          searchResults.innerHTML = matches.map(({ n }) => `
            <div class="search-item" data-id="${n.id}">
              <span class="chip-dot" style="background:${layerColors[n.layer]};margin-top:4px;"></span>
              <div>
                <div style="font-weight:600;font-size:12px;color:#f8fafc;">[L${n.layer}] ${escapeHTML(n.name)}</div>
                <div style="font-size:11px;color:var(--muted);">${escapeHTML(n.essence.slice(0, 80))}…</div>
              </div>
            </div>
          `).join('');
          searchResults.querySelectorAll('.search-item').forEach(el => {
            el.addEventListener('click', () => {
              const target = nodeById.get(el.dataset.id);
              searchResults.classList.remove('open');
              searchInput.value = '';
              if (target) selectNode(target, true);
            });
          });
        }
        searchResults.classList.add('open');
      });
      document.addEventListener('click', e => {
        if (!e.target.closest('.search-wrap')) searchResults.classList.remove('open');
      });

      const openTopicMindmap = createTopicMindmap({ meta: META, allNodes, nodeById, state, selectNode });
      const { computeLearningPath, showBasicRoute, updateBasicRouteProgress, computePathAB, openFeynman, buildFlashcardQueue, rateFlashcard } = createStudyTools({
        state, nodeById, allNodes, allLinks, outgoingLinks, incomingLinks, layerColors, linkTypeColor, basicRoute: META.basicRoute,
        isNodeReady, refreshAppearance, selectNode, flyToNode, showToast, persistState, updateProgressUI, beforeStudyHighlight: unpinLinks
      });

      // Wire up all UI event listeners
      const compact = window.matchMedia('(max-width: 768px)');
      function setFiltersOpen(open) {
        document.getElementById('left-panel').classList.toggle('collapsed', !open);
        document.getElementById('btn-toggle-left').setAttribute('aria-expanded', String(open));
        if (open && compact.matches) document.getElementById('right-panel').classList.remove('open');
      }
      document.getElementById('btn-toggle-left').addEventListener('click', () => {
        setFiltersOpen(document.getElementById('left-panel').classList.contains('collapsed'));
      });
      document.getElementById('btn-close-right').addEventListener('click', () => {
        document.getElementById('right-panel').classList.remove('open');
      });
      document.getElementById('btn-reset-cam').addEventListener('click', resetCamera);
      document.getElementById('btn-dive-core').addEventListener('click', diveIntoCore);
      document.getElementById('btn-pin-links').addEventListener('click', () => toggleLinkPin(state.selectedNode));
      document.getElementById('btn-unpin-links').addEventListener('click', unpinLinks);
      document.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
            event.target.closest?.('input, textarea, select, [contenteditable]') ||
            document.querySelector('dialog[open], .modal-backdrop.open')) return;
        if (event.key === 'Escape') {
          unpinLinks();
        } else if (event.key.toLowerCase() === 'g') {
          const node = state.hoveredNode || (document.getElementById('right-panel').classList.contains('open') ? state.selectedNode : null);
          if (node) toggleLinkPin(node);
          else if (state.linkPinId) unpinLinks();
        }
      });

      const tabs = Array.from(document.querySelectorAll('.panel-tab'));
      tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => {
          tabs.forEach(item => {
            const active = item === tab;
            item.classList.toggle('active', active);
            item.setAttribute('aria-selected', String(active));
            item.tabIndex = active ? 0 : -1;
            document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
          });
        });
        tab.addEventListener('keydown', event => {
          const offset = { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: tabs.length - 1 - index }[event.key];
          if (offset === undefined) return;
          event.preventDefault();
          const next = tabs[(index + offset + tabs.length) % tabs.length];
          next.click();
          next.focus();
        });
      });

      function snapshotView() {
        const { depthDir, depthVal, localDepth, localMode } = state;
        return { depthDir, depthVal, localDepth, localMode, localNodeId: state.selectedNode?.id ?? settings.views[state.layout].localNodeId,
          activeLayers: [...state.activeLayers], activeLinkTypes: [...state.activeLinkTypes], activeTags: [...state.activeTags] };
      }

      function switchLayout(layout) {
        settings.views[state.layout] = snapshotView();
        releasePin();
        clearLinkPin();
        state.hoveredNode = null;
        state.layout = layout;
        const view = settings.views[layout];
        Object.assign(state, view, { activeLayers: new Set(view.activeLayers), activeTags: new Set(view.activeTags),
          activeLinkTypes: new Set(view.activeLinkTypes) });
        state.selectedNode = state.localMode ? nodeById.get(view.localNodeId) || rootNote : null;
        document.getElementById('right-panel').classList.remove('open');
        syncFilterControls();
        updateDepthLabel();
        updateGraphData();
      }

      document.getElementById('layout-mode').addEventListener('change', e => {
        const layout = e.target.value;
        if (layout === 'mindmap-2d') { openTopicMindmap(); return; }
        const resetView = state.layout === 'snowflake' || layout === 'snowflake';
        switchLayout(layout);
        if (resetView) resetCamera(false);
        if (state.layout === 'signal') showToast(META.axisLabel);
      });
      document.getElementById('chk-shells').addEventListener('change', e => {
        state.showShells = e.target.checked;
        updateShellWireframes();
      });
      document.getElementById('chk-particles').addEventListener('change', e => {
        state.showParticles = e.target.checked;
        refreshAppearance();
      });
      document.getElementById('chk-card-labels').addEventListener('change', e => {
        state.showCardLabels = e.target.checked;
        updateGraphData();
      });

      function updateDepthLabel() {
        const v = state.depthVal;
        document.getElementById('depth-label').textContent = state.depthDir === 'inward' ? `L${6 - v} – L6` : `L0 – L${v}`;
      }
      let pendingFilters = 0;
      function applySliderFilters() {
        if (pendingFilters) return;
        pendingFilters = requestAnimationFrame(() => {
          pendingFilters = 0;
          updateGraphData();
        });
      }
      document.getElementById('depth-dir').addEventListener('change', e => {
        state.depthDir = e.target.value;
        updateDepthLabel();
        updateGraphData();
      });
      document.getElementById('depth-slider').addEventListener('input', e => {
        state.depthVal = parseInt(e.target.value, 10);
        updateDepthLabel();
        applySliderFilters();
      });

      document.getElementById('chk-local').addEventListener('change', e => {
        state.localMode = e.target.checked;
        if (state.localMode && !state.selectedNode) state.selectedNode = rootNote;
        document.getElementById('local-depth-val').textContent = state.localMode ? `${state.localDepth} bước` : 'Tắt';
        updateGraphData();
      });
      document.getElementById('local-depth').addEventListener('input', e => {
        state.localDepth = parseInt(e.target.value, 10);
        if (state.localMode) {
          document.getElementById('local-depth-val').textContent = `${state.localDepth} bước`;
          applySliderFilters();
        }
      });

      document.getElementById('btn-all-layers').addEventListener('click', () => {
        state.activeLayers = new Set([0, 1, 2, 3, 4, 5, 6]);
        document.querySelectorAll('.layer-row').forEach(r => r.classList.remove('off'));
        updateGraphData();
      });
      document.getElementById('btn-all-links').addEventListener('click', () => {
        state.activeLinkTypes = new Set(META.linkTypes.map(t => t.type));
        document.querySelectorAll('#link-type-filters .chip').forEach(c => c.classList.remove('off'));
        updateGraphData();
      });
      document.getElementById('btn-all-tags').addEventListener('click', () => {
        state.activeTags = new Set(META.tags.map(t => t.id));
        document.querySelectorAll('#tag-filters .chip').forEach(c => c.classList.remove('off'));
        updateGraphData();
      });

      document.getElementById('chk-gap-mode').addEventListener('change', e => {
        state.gapMode = e.target.checked;
        refreshAppearance();
      });
      document.getElementById('btn-reset-progress').addEventListener('click', () => {
        state.mastered = {};
        state.leitner = {};
        persistState();
        updateProgressUI();
        refreshAppearance();
        if (state.selectedNode) renderNotePanel(state.selectedNode);
        showToast('Đã đặt lại toàn bộ tiến độ học tập.');
      });

      document.getElementById('btn-toggle-mastered').addEventListener('click', () => {
        if (!state.selectedNode) return;
        const id = state.selectedNode.id;
        state.mastered[id] = !state.mastered[id];
        persistState();
        updateProgressUI();
        refreshAppearance();
        renderNotePanel(state.selectedNode);
        showToast(state.mastered[id] ? `✓ Đã đánh dấu hiểu: ${id}` : `Đã bỏ đánh dấu: ${id}`);
      });
      document.getElementById('btn-feynman').addEventListener('click', () => openFeynman(state.selectedNode));
      document.getElementById('btn-path-to-this').addEventListener('click', () => {
        if (!state.selectedNode) return;
        document.getElementById('path-target-select').value = state.selectedNode.id;
        document.querySelector('.panel-tab[data-tab="learn"]').click();
        setFiltersOpen(true);
        computeLearningPath(state.selectedNode.id);
      });

      document.getElementById('btn-calc-lpath').addEventListener('click', () => {
        computeLearningPath(document.getElementById('path-target-select').value);
      });
      document.getElementById('basic-route-controls').hidden = !META.basicRoute?.length;
      document.getElementById('btn-basic-route').addEventListener('click', showBasicRoute);
      document.getElementById('btn-clear-highlight').addEventListener('click', () => {
        state.highlightNodes.clear();
        state.highlightLinks.clear();
        const learningPath = document.getElementById('lpath-output');
        learningPath.innerHTML = '';
        delete learningPath.dataset.route;
        document.getElementById('ab-output').innerHTML = '';
        if (clearLinkPin()) updateLinkPinAppearance();
        else refreshAppearance();
      });
      document.getElementById('btn-calc-ab').addEventListener('click', () => {
        computePathAB(document.getElementById('ab-start').value, document.getElementById('ab-end').value);
      });

      document.getElementById('btn-close-feynman').addEventListener('click', () => {
        document.getElementById('modal-feynman').classList.remove('open');
      });
      document.getElementById('btn-feynman-compare').addEventListener('click', () => {
        const n = state.selectedNode;
        if (!n) return;
        const box = document.getElementById('feynman-answer');
        box.innerHTML = `
          <div class="essence-box"><div class="essence-label">Bản chất chuẩn</div><div>${escapeHTML(n.essence)}</div></div>
          <div style="font-size:12px;color:#cbd5e1;margin-bottom:6px;"><strong>Giải thích người mới:</strong> ${escapeHTML(n.explain.beginner)}</div>
          <div class="warn-box"><strong>Tránh hiểu lầm:</strong> ${escapeHTML(n.misconception)}</div>
        `;
        box.style.display = 'block';
        document.getElementById('btn-feynman-pass').style.display = 'inline-flex';
      });
      document.getElementById('btn-feynman-pass').addEventListener('click', () => {
        if (!state.selectedNode) return;
        state.mastered[state.selectedNode.id] = true;
        persistState();
        updateProgressUI();
        refreshAppearance();
        renderNotePanel(state.selectedNode);
        document.getElementById('modal-feynman').classList.remove('open');
        showToast('Xuất sắc! Đã ghi nhận bạn đã nắm vững khái niệm này.');
      });

      document.getElementById('btn-flashcards').addEventListener('click', () => {
        document.getElementById('modal-flashcards').classList.add('open');
        buildFlashcardQueue();
      });
      document.getElementById('btn-close-fc').addEventListener('click', () => {
        document.getElementById('modal-flashcards').classList.remove('open');
      });
      document.getElementById('fc-layer-filter').addEventListener('change', buildFlashcardQueue);
      document.getElementById('btn-fc-reveal').addEventListener('click', () => {
        document.getElementById('fc-answer').style.display = 'block';
        document.getElementById('btn-fc-reveal').style.display = 'none';
        document.getElementById('btn-fc-again').style.display = 'inline-flex';
        document.getElementById('btn-fc-good').style.display = 'inline-flex';
      });
      document.getElementById('btn-fc-again').addEventListener('click', () => rateFlashcard(false));
      document.getElementById('btn-fc-good').addEventListener('click', () => rateFlashcard(true));

      document.getElementById('btn-export-obsidian').addEventListener('click', async () => {
        try { await exportVault(DATA); showToast('Đã xuất kho ghi chú Obsidian.'); }
        catch { showToast('Không xuất được tệp Obsidian.'); }
      });
      document.getElementById('btn-export-json').addEventListener('click', () => exportDataset(DATA, currentSession()));
      document.getElementById('btn-export-settings').addEventListener('click', () => {
        const backup = { format: 'mindmap-settings', version: 1, datasetId: DATA.id, ...currentSession() };
        downloadFile(JSON.stringify(backup, null, 2), DATA.id + '-settings.json');
      });

      window.addEventListener('resize', () => {
        Graph.width(window.innerWidth).height(window.innerHeight);
      });

      // Boot
      document.getElementById('pwr-collapse-note').addEventListener('click', () => {
        const node = state.selectedNode;
        if (!node || state.layout !== 'snowflake') return;
        branch.toggle?.(node);
        renderNotePanel(node);
      });
      function currentSession() {
        const { layout, showShells, showParticles, showCardLabels, gapMode, explainLevel } = state;
        const view = snapshotView();
        return {
          settings: { layout, showShells, showParticles, showCardLabels, gapMode, explainLevel, ...view,
            views: { ...settings.views, [layout]: view },
            sidebarClosed: document.getElementById('left-panel').classList.contains('collapsed'),
            branch: { ...branch.settings(), crossLinks: branch.scope.crossLinks,
              scopes: [...branch.scope.topics].map(([id, choices]) => [id, choices === null ? null : [...choices]]) } },
          progress: { mastered: state.mastered, leitner: state.leitner }
        };
      }
      let saveTimer;
      let lastSaved;
      function persistState() {
        clearTimeout(saveTimer);
        const session = currentSession();
        const snapshot = JSON.stringify(session);
        if (snapshot === lastSaved) return;
        try {
          save(session);
          lastSaved = snapshot;
        } catch { showToast('Trình duyệt không lưu được phiên này. Hãy tải bản sao lưu.'); }
      }
      function scheduleSave() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(persistState, 160);
      }
      function syncFilterControls() {
        const byId = id => document.getElementById(id);
        for (const [id, key] of Object.entries({ 'layout-mode':'layout', 'depth-dir':'depthDir', 'depth-slider':'depthVal', 'local-depth':'localDepth' })) {
          byId(id).value = state[key];
        }
        for (const [id, key] of Object.entries({ 'chk-shells':'showShells', 'chk-particles':'showParticles', 'chk-card-labels':'showCardLabels',
          'chk-local':'localMode', 'chk-gap-mode':'gapMode' })) byId(id).checked = state[key];
        byId('local-depth-val').textContent = state.localMode ? state.localDepth + ' bước' : 'Tắt';
        for (const [selector, dataKey, active] of [ ['.layer-row','layer',state.activeLayers],
          ['#tag-filters .chip','tag',state.activeTags], ['#link-type-filters .chip','ltype',state.activeLinkTypes] ]) {
          document.querySelectorAll(selector).forEach(item => item.classList.toggle('off', !active.has(dataKey === 'layer' ? Number(item.dataset[dataKey]) : item.dataset[dataKey])));
        }
        const cross = byId('snowflake-cross');
        cross.setAttribute('aria-pressed', String(branch.scope.crossLinks));
        cross.textContent = branch.scope.crossLinks ? 'Ẩn liên kết chéo' : 'Hiện mọi liên kết';
      }

      buildStaticUI();
      setFiltersOpen(!settings.sidebarClosed && !compact.matches);
      if (state.localMode) state.selectedNode = nodeById.get(settings.localNodeId) || rootNote;
      syncFilterControls();
      updateDepthLabel();
      updateGraphData();
      setTimeout(() => resetCamera(false), 150);
      const watched = '#left-panel, #btn-reset-cam, #btn-toggle-left, #btn-dive-core, #pwr-collapse-note, .level-tab';
      for (const eventName of ['click', 'input', 'change']) {
        document.addEventListener(eventName, event => { if (event.target.closest(watched)) scheduleSave(); });
      }
      window.addEventListener('pagehide', persistState);
      return { currentSession, flush: persistState };

}
