      export function createTopicMindmap({ meta: META, allNodes, nodeById, state, selectNode }) {
        const el = id => document.getElementById(id);
        const dialog = el('route-map');
        const stage = el('route-map-stage');
        const cards = el('route-map-nodes');
        const canvas = el('route-map-lines');
        const pen = canvas.getContext('2d');
        const count = el('route-map-count');
        const details = el('route-map-details');
        const layout = el('layout-mode');
        const rootNote = nodeById.get(META.rootId);
        const rootItem = {
          id: rootNote.id, name: META.shortTitle, note: rootNote, meta: 'Bản đồ chủ đề',
          children: META.tags.map(tag => {
            const notes = allNodes.filter(n => n.id !== rootNote.id && n.tags[0] === tag.id);
            const layers = META.layers.slice().reverse().map(layer => {
              const concepts = notes.filter(n => n.layer === layer.layer);
              return {
                id: `${tag.id}-l${layer.layer}`,
                name: `L${layer.layer} · ${layer.name.replace(/^[^:]+:\s*/, '')}`,
                meta: `${concepts.length} khái niệm`,
                children: concepts.map(n => ({ id: n.id, name: n.name, note: n, meta: `L${n.layer}` }))
              };
            });
            return { id: tag.id, name: tag.name, meta: `${notes.length} khái niệm`, color: tag.color,
              children: layers.filter(layer => layer.children.length) };
          })
        };
        const view = {
          zoom: 1, offsetX: 0, offsetY: 0, cardWidth: 224,
          openNodes: new Set([rootItem.id]), branch: null, selection: null
        };
        let nodes = [];
        let visible = new Map();
        let drag = null;

        function makeEntry(item, parent, index) {
          const firstLevel = parent && !parent.parent;
          const leftSide = firstLevel && index < Math.ceil(parent.item.children.length / 2);
          return {
            item, parent, branch: firstLevel ? item.id : parent?.branch,
            depth: parent ? parent.depth + 1 : 0,
            side: firstLevel ? (leftSide ? -1 : 1) : (parent?.side || 0),
            color: item.color || parent?.color || '#e5a875', children: [],
            x: 0, y: 0, card: null, nameButton: null
          };
        }

        function buildTree() {
          const root = makeEntry(rootItem, null, 0);
          visible = new Map([[rootItem.id, root]]);
          nodes = [root];
          for (let cursor = 0; cursor < nodes.length; cursor++) {
            const entry = nodes[cursor];
            if (!view.openNodes.has(entry.item.id)) continue;
            (entry.item.children || []).forEach((item, index) => {
              if (!entry.parent && view.branch && view.branch !== item.id) return;
              const child = makeEntry(item, entry, index);
              visible.set(item.id, child);
              entry.children.push(child);
              nodes.push(child);
            });
          }
          return root;
        }

        function layOut(root) {
          view.cardWidth = dialog.clientWidth < 690 ? 184 : 224;
          stage.style.setProperty('--route-card-width', `${view.cardWidth}px`);
          const rowSpacing = 108;
          const columnSpacing = view.cardWidth + (dialog.clientWidth < 690 ? 48 : 86);
          for (const side of [-1, 1]) {
            let parents = [root];
            // Pack each column independently so opening a deep branch leaves the overview in place.
            while (parents.length) {
              let minY = -Infinity;
              let totalShift = 0;
              const next = parents.flatMap(parent => {
                const children = parent.children.filter(entry => entry.side === side);
                children.forEach((entry, index) => {
                  const idealY = parent.y + (index - (children.length - 1) / 2) * rowSpacing;
                  entry.x = side * entry.depth * columnSpacing;
                  entry.y = Math.max(idealY, minY);
                  totalShift += entry.y - idealY;
                  minY = entry.y + rowSpacing;
                });
                return children;
              });
              if (next.length) {
                const shift = totalShift / next.length;
                next.forEach(entry => { entry.y -= shift; });
              }
              parents = next;
            }
          }
        }

        function screenPoint(point) {
          return {
            x: stage.clientWidth / 2 + view.offsetX + point.x * view.zoom,
            y: stage.clientHeight / 2 + view.offsetY + point.y * view.zoom
          };
        }

        function paint() {
          if (!dialog.open) return;
          const width = stage.clientWidth;
          const height = stage.clientHeight;
          const ratio = Math.min(window.devicePixelRatio || 1, 2);
          const pixelWidth = Math.round(width * ratio);
          const pixelHeight = Math.round(height * ratio);
          if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
            canvas.width = pixelWidth;
            canvas.height = pixelHeight;
          }
          pen.setTransform(ratio, 0, 0, ratio, 0, 0);
          pen.clearRect(0, 0, width, height);
          nodes.forEach(entry => {
            const point = screenPoint(entry);
            entry.card.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) translate(-50%, -50%) scale(${view.zoom})`;
            if (!entry.parent) return;
            const parent = entry.parent;
            const half = view.cardWidth / 2;
            const start = parent.x + entry.side * half;
            const end = entry.x - entry.side * half;
            const bend = (end - start) * 0.55;
            const a = screenPoint({ x: start, y: parent.y });
            const b = screenPoint({ x: end, y: entry.y });
            pen.beginPath();
            pen.moveTo(a.x, a.y);
            pen.bezierCurveTo(a.x + bend * view.zoom, a.y, b.x - bend * view.zoom, b.y, b.x, b.y);
            pen.strokeStyle = entry.color;
            pen.globalAlpha = 0.83;
            pen.lineWidth = entry.depth === 1 ? 2 : 1.4;
            pen.stroke();
          });
          pen.globalAlpha = 1;
        }

        function fitView(showEverything = false) {
          if (!nodes.length) return;
          const minX = Math.min(...nodes.map(p => p.x)) - view.cardWidth / 2;
          const maxX = Math.max(...nodes.map(p => p.x)) + view.cardWidth / 2;
          const minY = Math.min(...nodes.map(p => p.y)) - 44;
          const maxY = Math.max(...nodes.map(p => p.y)) + 44;
          view.zoom = Math.max(showEverything ? 0.07 : 0.68, Math.min(1.08,
            (stage.clientWidth - 36) / (maxX - minX),
            (stage.clientHeight - 36) / (maxY - minY)));
          view.offsetX = -(minX + maxX) * view.zoom / 2;
          view.offsetY = -(minY + maxY) * view.zoom / 2;
          paint();
        }

        function closeDetails() {
          details.hidden = true;
          view.selection = null;
          cards.querySelector('.is-selected')?.classList.remove('is-selected');
          paint();
        }

        function showDetails(entry) {
          const item = entry.item;
          view.selection = item.id;
          cards.querySelector('.is-selected')?.classList.remove('is-selected');
          entry.card.classList.add('is-selected');
          el('route-map-note-id').textContent = item.note ? `${item.note.id} · Lớp L${item.note.layer}` : item.meta;
          el('route-map-note-title').textContent = item.name;
          el('route-map-note-essence').textContent = item.note?.essence || '';
          el('route-map-note-open').hidden = !item.note;
          el('route-map-focus').hidden = !entry.branch || view.branch === entry.branch;
          details.hidden = false;
        }

        function activateCard(entry) {
          showDetails(entry);
          const point = screenPoint(entry);
          const margin = view.cardWidth * view.zoom / 2 + 8;
          if (point.x < margin || point.x > stage.clientWidth - margin || point.y < 50 || point.y > stage.clientHeight - 50) {
            view.offsetX = -entry.x * view.zoom;
            view.offsetY = -entry.y * view.zoom;
          }
          paint();
        }

        function makeCard(entry) {
          const card = document.createElement('div');
          card.className = 'route-map-node';
          card.classList.toggle('is-root', !entry.parent);
          card.classList.toggle('is-group', Boolean(entry.item.children?.length));
          card.classList.toggle('is-left', entry.side === -1);
          card.dataset.nodeId = entry.item.id;
          card.style.setProperty('--branch-color', entry.color);
          const name = document.createElement('button');
          name.type = 'button';
          name.className = 'route-map-node-name';
          name.title = entry.item.name;
          const meta = document.createElement('span');
          meta.className = 'route-map-node-meta';
          meta.textContent = entry.item.meta;
          const label = document.createElement('span');
          label.className = 'route-map-node-label';
          label.textContent = entry.item.name;
          name.append(meta, label);
          name.addEventListener('click', () => activateCard(entry));
          card.append(name);
          entry.card = card;
          entry.nameButton = name;
          if (entry.parent && entry.item.children?.length) {
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'route-map-node-toggle';
            const open = view.openNodes.has(entry.item.id);
            toggle.textContent = open ? '−' : '+';
            toggle.title = open ? 'Thu nhánh' : 'Bung nhánh';
            toggle.setAttribute('aria-label', `${toggle.title} ${entry.item.name}`);
            toggle.setAttribute('aria-expanded', String(open));
            toggle.addEventListener('click', () => {
              const before = entry;
              if (open) view.openNodes.delete(entry.item.id);
              else view.openNodes.add(entry.item.id);
              rebuild();
              const updated = visible.get(entry.item.id);
              const after = updated;
              view.offsetX += (before.x - after.x) * view.zoom;
              view.offsetY += (before.y - after.y) * view.zoom;
              const needsRoom = !open && updated.children.some(child => {
                const point = screenPoint(child);
                const marginX = view.cardWidth * view.zoom / 2 + 10;
                const marginY = 44 * view.zoom + 10;
                return point.x < marginX || point.x > stage.clientWidth - marginX ||
                  point.y < marginY || point.y > stage.clientHeight - marginY;
              });
              if (needsRoom) fitView();
              else paint();
              updated.card.querySelector('.route-map-node-toggle').focus({ preventScroll: true });
            });
            card.append(toggle);
          }
          return card;
        }

        function rebuild() {
          const root = buildTree();
          layOut(root);
          cards.replaceChildren(...nodes.map(makeCard));
          el('route-map-all').hidden = !view.branch;
          el('route-map-overview').hidden = !view.branch && view.openNodes.size === 1;
          const conceptCount = nodes.filter(entry => entry.item.note).length;
          count.textContent = conceptCount === 1 && !view.branch
            ? `${rootItem.children.length} chủ đề · ${allNodes.length} khái niệm`
            : `${root.children.length} chủ đề · ${conceptCount}/${allNodes.length} khái niệm đang hiện`;
          const selected = visible.get(view.selection);
          if (selected) showDetails(selected);
          else closeDetails();
          paint();
        }

        function zoomAt(factor, x, y) {
          const next = Math.max(0.07, Math.min(2.6, view.zoom * factor));
          const ratio = next / view.zoom;
          view.offsetX = x + (view.offsetX - x) * ratio;
          view.offsetY = y + (view.offsetY - y) * ratio;
          view.zoom = next;
          paint();
        }

        dialog.addEventListener('close', () => {
          if (!dialog.open) layout.value = state.layout;
        });
        el('route-map-close').addEventListener('click', () => dialog.close());
        el('route-map-fit').addEventListener('click', () => fitView(true));
        el('route-map-zoom-out').addEventListener('click', () => zoomAt(0.8, 0, 0));
        el('route-map-zoom-in').addEventListener('click', () => zoomAt(1.25, 0, 0));
        el('route-map-note-close').addEventListener('click', () => {
          const selected = visible.get(view.selection);
          closeDetails();
          selected?.nameButton.focus({ preventScroll: true });
        });
        el('route-map-note-open').addEventListener('click', () => {
          const selected = visible.get(view.selection)?.item.note;
          if (!selected) return;
          dialog.close();
          selectNode(selected, true);
        });
        el('route-map-focus').addEventListener('click', () => {
          view.branch = visible.get(view.selection).branch;
          view.openNodes.add(rootItem.id);
          rebuild();
          fitView();
          el('route-map-all').focus();
        });
        el('route-map-all').addEventListener('click', () => {
          view.branch = null;
          rebuild();
          fitView();
          el('route-map-fit').focus();
        });
        el('route-map-overview').addEventListener('click', () => {
          view.branch = null;
          view.openNodes = new Set([rootItem.id]);
          closeDetails();
          rebuild();
          fitView();
          el('route-map-fit').focus();
        });

        stage.addEventListener('wheel', event => {
          event.preventDefault();
          const rect = stage.getBoundingClientRect();
          zoomAt(Math.exp(-event.deltaY * 0.0015),
            event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2);
        }, { passive: false });
        stage.addEventListener('pointerdown', event => {
          if (event.target.closest('button') || event.button !== 0 || drag) return;
          drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
          stage.setPointerCapture(event.pointerId);
          stage.classList.add('dragging');
        });
        stage.addEventListener('pointermove', event => {
          if (drag?.id !== event.pointerId) return;
          const dx = event.clientX - drag.x;
          const dy = event.clientY - drag.y;
          drag.x = event.clientX;
          drag.y = event.clientY;
          view.offsetX += dx;
          view.offsetY += dy;
          paint();
        });
        stage.addEventListener('lostpointercapture', () => {
          drag = null;
          stage.classList.remove('dragging');
        });
        const panKeys = new Map([['ArrowLeft', [-40, 0]], ['ArrowRight', [40, 0]],
          ['ArrowUp', [0, -40]], ['ArrowDown', [0, 40]]]);
        stage.addEventListener('keydown', event => {
          if (event.target !== stage || !panKeys.has(event.key)) return;
          const [dx, dy] = panKeys.get(event.key);
          event.preventDefault();
          view.offsetX += dx;
          view.offsetY += dy;
          paint();
        });
        new ResizeObserver(paint).observe(stage);
        return () => {
          if (!dialog.open) dialog.showModal();
          rebuild();
          fitView();
        };
      }
