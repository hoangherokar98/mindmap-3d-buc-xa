import { makeGraphHoverBrief, graphHoverNeighborhood, indexConcentricBranches, concentricHoverTrail } from './hover.js';
import { createParticles } from './particles.js';

      export function createGraph(el, { state, nodeById, neighbors, linkTypeColor, branch,
  getNodeColor, getLinkColor, makeNodeCardSprite, createPillSpriteTexture, formatTooltipHtml, refreshAppearance, releasePin, syncSettings }) {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1, 8000);
        camera.position.set(0, 180, 980);

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        el.appendChild(renderer.domElement);

        scene.add(new THREE.AmbientLight(0xffffff, 0.72));
        const dirLight = new THREE.DirectionalLight(0xffffff, 0.75);
        dirLight.position.set(400, 600, 500);
        scene.add(dirLight);
        const coreLight = new THREE.PointLight(0xff3b5c, 1.4, 900);
        coreLight.position.set(0, 0, 0);
        scene.add(coreLight);

        const nodesGroup = new THREE.Group();
        const snowflakeGroup = new THREE.Group();
          function positionRootBrief(width, height, mouseX, mouseY) {
    camera.updateMatrixWorld(true);
    const gap = 20;
    const rect = id => document.getElementById(id).getBoundingClientRect();
    const top = Math.ceil(document.querySelector('.topbar').getBoundingClientRect().bottom) + gap;
    const drawer = document.getElementById('left-panel');
    const note = document.getElementById('right-panel');
    const left = !drawer.classList.contains('collapsed') ? Math.ceil(rect('left-panel').right) + gap : gap;
    const right = note.classList.contains('open') ? Math.floor(rect('right-panel').left) - gap : window.innerWidth - gap;
    const hasRoom = right - left >= width;
    const minX = hasRoom ? left : gap;
    const maxX = Math.max(minX, (hasRoom ? right : window.innerWidth - gap) - width);
    const maxY = Math.max(top, window.innerHeight - gap - height);
    const view = new THREE.Vector3();
    const point = new THREE.Vector3();
    const cards = [];
    let cluster = null;

    function record(world, scale, anchor) {
      view.copy(world).applyMatrix4(camera.matrixWorldInverse);
      if (view.z >= -camera.near) return;
      point.copy(world).project(camera);
      const x = (point.x + 1) * window.innerWidth / 2;
      const y = (1 - point.y) * window.innerHeight / 2;
      const unit = window.innerHeight * camera.projectionMatrix.elements[5] / (-2 * view.z);
      const w = scale ? scale.x * unit : 0;
      const h = scale ? scale.y * unit : 0;
      const card = {
        left: Math.max(gap, x - w * anchor - gap), right: Math.min(window.innerWidth - gap, x + w * (1 - anchor) + gap),
        top: Math.max(top, y - h / 2 - gap), bottom: Math.min(window.innerHeight - gap, y + h / 2 + gap)
      };
      if (card.left >= card.right || card.top >= card.bottom) return;
      if (scale) cards.push(card);
      if (!cluster) cluster = { ...card };
      else {
        cluster.left = Math.min(cluster.left, card.left);
        cluster.right = Math.max(cluster.right, card.right);
        cluster.top = Math.min(cluster.top, card.top);
        cluster.bottom = Math.max(cluster.bottom, card.bottom);
      }
    }

    for (const mesh of nodeMeshes.values()) {
      if (mesh.visible) record(mesh.position, mesh.isSprite ? mesh.scale : null, mesh.center?.x ?? 0.5);
    }
    for (const sprite of topicSprites) if (sprite.visible) record(sprite.position, sprite.scale, sprite.center.x);
    
    const blockers = ['left-panel', 'right-panel', 'bottom-nav'].map(rect).filter(bounds => bounds.width && bounds.height);
    blockers.push({ left: mouseX - 18, right: mouseX + 18, top: mouseY - 18, bottom: mouseY + 18 });
    const xs = [minX, maxX, mouseX - width / 2];
    const ys = [top, maxY, mouseY - height / 2];
    if (cluster) {
      xs.push(cluster.left - width - gap, cluster.right + gap);
      ys.push(cluster.top - height - gap, cluster.bottom + gap);
    }
    const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
      Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

    let best = { left: minX, top };
    let minScore = Infinity;
    for (const x of xs) {
      for (const y of ys) {
        const l = THREE.MathUtils.clamp(x, minX, maxX);
        const t = THREE.MathUtils.clamp(y, top, maxY);
        const box = { left: l, right: l + width, top: t, bottom: t + height };
        const covered = cards.reduce((sum, card) => sum + overlap(box, card), 0);
        const blocked = blockers.reduce((sum, blocker) => sum + overlap(box, blocker), 0);
        const distance = Math.hypot(l + width / 2 - mouseX, t + height / 2 - mouseY);
        const score = distance + 12 * blocked + 5 * covered + (cluster ? overlap(box, cluster) : 0);
        if (score < minScore) {
          best = { left: l, top: t };
          minScore = score;
        }
      }
    }
    return best;
  }

        const hoverBrief = makeGraphHoverBrief(positionRootBrief);
        let hoverPreview = null;
        let renderedLinks = [];
        const topicSprites = [];
        let snowflakePose = null;
        let spread = 0;
        let spreadFrame = 0;
        let newSnowflakePose = false;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        scene.add(snowflakeGroup);
        const linksGroup = new THREE.Group();
        const particlesGroup = new THREE.Group();
        scene.add(linksGroup);
        scene.add(particlesGroup);
        scene.add(nodesGroup);

        let curData = { nodes: [], links: [] };
        let visibleIds = new Set();
        let concentricRoutes = new Map();
        let nodeMeshes = new Map();
        let lineSegments = null;
        let particles = null;
        let linesDirty = true;
        let drawnLayout;
        let drawnCardLabels;
        let lastFrame = 0;
        const endpoint = id => typeof id === 'object' ? id : nodeById.get(id);
        const pointScale = () => window.innerHeight * renderer.getPixelRatio() * camera.projectionMatrix.elements[5] * 1.7;
        let simAlpha = 1.0;
        let customForceFn = null;
        let onHoverCb = null;
        let onClickCb = null;
        const tooltipEl = document.getElementById('custom-tooltip');

        // Spherical orbit camera controller
        let target = new THREE.Vector3(0, 0, 0);
        let spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
        let camAnim = null;
        let isDragging = false, dragBtn = 0, prevX = 0, prevY = 0, downX = 0, downY = 0;

        renderer.domElement.addEventListener('pointerdown', e => {
          isDragging = true; dragBtn = e.button;
          prevX = downX = e.clientX; prevY = downY = e.clientY;
          camAnim = null;
        });
        window.addEventListener('pointerup', e => {
          if (isDragging && e.button === 0 && e.target === renderer.domElement && Math.hypot(e.clientX - downX, e.clientY - downY) < 5) {
            const hit = raycastNode(e.clientX, e.clientY);
            if (hit?.snowflakeTopic) {
              branch.select(hit.snowflakeTopic);
              syncSettings();
            } else if (hit && onClickCb) {
              const snowflakeActive = state.layout === 'snowflake';
              if (snowflakeActive) {
                state.pinnedGraphNodeId = hit.id;
                hoverBrief.move(null);
              }
              onClickCb(hit, !snowflakeActive);
            } else if (state.layout === 'snowflake' && releasePin()) refreshAppearance();
          }
          isDragging = false;
        });
        renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
        function applyGraphHover(hit, x, y) {
          const node = hit?.snowflakeTopic ? null : hit;
          if (onHoverCb) onHoverCb(node);
          el.style.cursor = hit ? 'pointer' : 'default';
          if (state.layout === 'snowflake') {
            tooltipEl.style.display = 'none';
            hoverBrief.move(node, x, y);
          } else if (node) {
            tooltipEl.innerHTML = formatTooltipHtml(node);
            tooltipEl.style.display = 'block';
            tooltipEl.style.left = Math.min(window.innerWidth - 280, x + 14) + 'px';
            tooltipEl.style.top = Math.min(window.innerHeight - 120, y + 14) + 'px';
          } else tooltipEl.style.display = 'none';
        }
        renderer.domElement.addEventListener('pointerdown', () => hoverBrief.move(null));
        renderer.domElement.addEventListener('pointerleave', () => applyGraphHover(null));
        window.addEventListener('pointermove', e => {
          if (isDragging) {
            applyGraphHover(null);
            const dx = e.clientX - prevX, dy = e.clientY - prevY;
            prevX = e.clientX; prevY = e.clientY;
            if (dragBtn === 2) {
              const panSpeed = spherical.radius * 0.0012;
              const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
              const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
              target.addScaledVector(right, -dx * panSpeed).addScaledVector(up, dy * panSpeed);
            } else {
              spherical.theta -= dx * 0.0055;
              spherical.phi = Math.max(0.08, Math.min(Math.PI - 0.08, spherical.phi - dy * 0.0055));
            }
            camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(spherical));
            camera.lookAt(target);
          } else {
            const hit = e.target === renderer.domElement ? raycastNode(e.clientX, e.clientY) : null;
            applyGraphHover(hit, e.clientX, e.clientY);
          }
        });
        el.addEventListener('wheel', e => {
          e.preventDefault();
          camAnim = null;
          spherical.radius = Math.max(70, Math.min(2400, spherical.radius * (1 + e.deltaY * 0.001)));
          camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(spherical));
          camera.lookAt(target);
        }, { passive: false });

        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2();
        function raycastNode(cx, cy) {
          mouse.x = (cx / window.innerWidth) * 2 - 1;
          mouse.y = -(cy / window.innerHeight) * 2 + 1;
          raycaster.setFromCamera(mouse, camera);
          const meshes = Array.from(nodeMeshes.values()).filter(mesh => mesh.visible);
          if (snowflakeGroup.visible) meshes.push(...topicSprites.filter(sprite => sprite.visible));
          const hit = raycaster.intersectObjects(meshes, false)[0]?.object;
          return hit?.userData.topic ? { snowflakeTopic: hit.userData.topic } : hit?.userData.node || null;
        }

        const sphereGeo = new THREE.SphereGeometry(1, 16, 12);
        function rebuildScene() {
          visibleIds = new Set(curData.nodes.map(node => node.id));
          if (state.layout === 'concentric') {
            concentricRoutes = indexConcentricBranches(curData.nodes, curData.links, branch.kind === 'tree' ? 'branch' : 'depends-on');
          }
          const reuseNodes = drawnLayout === state.layout && drawnCardLabels === state.showCardLabels;
          for (const [id, mesh] of nodeMeshes) {
            if (reuseNodes && visibleIds.has(id)) continue;
            mesh.material.dispose();
            nodesGroup.remove(mesh);
            nodeMeshes.delete(id);
          }
          drawnLayout = state.layout;
          drawnCardLabels = state.showCardLabels;
          if (lineSegments) { lineSegments.geometry.dispose(); lineSegments.material.dispose(); }
          linksGroup.clear();
          particles?.dispose();
          particlesGroup.clear();
          snowflakePose = branch.paint(snowflakeGroup, curData.nodes);
          newSnowflakePose = Boolean(snowflakePose);
          topicSprites.length = 0;
          snowflakeGroup.traverse(object => { if (object.isSprite) topicSprites.push(object); });
          curData.nodes.forEach(n => {
            let m = nodeMeshes.get(n.id);
            if (m) {
              m.position.set(n.x || 0, n.y || 0, n.z || 0);
              return;
            }
            const snowflakeMode = state.layout === 'snowflake';
            if (state.showCardLabels) {
              m = makeNodeCardSprite(n);
              if (snowflakeMode) {
                m.material.depthTest = false;
                m.renderOrder = n.layer === 0 ? 6 : 4;
              }
            } else {
              const r = n.layer === 0 ? 18 : snowflakeMode ? 5.2 : Math.max(4.5, Math.min(12, 3.8 + n.degree * 0.42));
              const mat = new THREE.MeshPhongMaterial({
                color: new THREE.Color(getNodeColor(n)),
                emissive: new THREE.Color(getNodeColor(n)),
                emissiveIntensity: n.layer === 0 ? 0.55 : 0.25,
                shininess: 65, transparent: true, opacity: 0.96
              });
              m = new THREE.Mesh(sphereGeo, mat);
              m.scale.set(r, r, r);
              m.userData.node = n;
            }
            m.position.set(n.x || 0, n.y || 0, n.z || 0);
            nodesGroup.add(m);
            nodeMeshes.set(n.id, m);
          });

          // Build batched line segments for all visible links
          const posArr = new Float32Array(curData.links.length * 6);
          const colArr = new Float32Array(curData.links.length * 6);
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3).setUsage(THREE.DynamicDrawUsage));
          geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3).setUsage(THREE.DynamicDrawUsage));
          const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42 });
          lineSegments = new THREE.LineSegments(geo, mat);
          lineSegments.frustumCulled = false;
          linksGroup.add(lineSegments);
          linesDirty = true;
          particles = state.layout === 'snowflake' ? null : createParticles(THREE, curData.links, endpoint, linkTypeColor, pointScale());
          if (particles) particlesGroup.add(particles.points);
          syncVisuals();
        }

        function syncVisuals() {
          const snowflakeActive = state.layout === 'snowflake';
          const concentricActive = state.layout === 'concentric';
          const trail = concentricActive && !state.highlightNodes.size && !state.highlightLinks.size
            ? concentricHoverTrail(state.hoveredNode?.id, visibleIds, curData.links, concentricRoutes)
            : null;
          hoverPreview = null;
          if (snowflakeActive) {
            if (state.pinnedGraphNodeId && !visibleIds.has(state.pinnedGraphNodeId)) state.pinnedGraphNodeId = null;
            hoverPreview = graphHoverNeighborhood(state.pinnedGraphNodeId || state.hoveredNode?.id, visibleIds, curData.links);
            if (hoverPreview) branch.expand(hoverPreview, curData.nodes);
          }
          if (!hoverPreview) hoverBrief.move(null);
          let nextLinks = hoverPreview ? [...hoverPreview.edges] : curData.links;
          if (snowflakeActive && branch.kind === 'tree') nextLinks = nextLinks.filter(link => link.type !== 'branch');
          if (nextLinks.length !== renderedLinks.length || nextLinks.some((link, i) => link !== renderedLinks[i])) linesDirty = true;
          renderedLinks = nextLinks;
          branch.style(snowflakeGroup, hoverPreview);
          const dimForHover = !snowflakeActive && !concentricActive && state.hoveredNode;
          const dimmed = !hoverPreview && (dimForHover || state.highlightNodes.size > 0);
          curData.nodes.forEach(n => {
            const m = nodeMeshes.get(n.id);
            if (!m) return;
            m.visible = !hoverPreview || hoverPreview.nodes.has(n.id);
            const colStr = getNodeColor(n);
            const isSelected = (state.selectedNode && state.selectedNode.id === n.id) || (state.hoveredNode && state.hoveredNode.id === n.id);
            const isFocus = !dimmed ||
              (state.highlightNodes.has(n.id)) ||
              (state.hoveredNode && (n.id === state.hoveredNode.id || neighbors.get(state.hoveredNode.id).has(n.id)));
            const onTrail = trail?.nodes.has(n.id);
            const fade = trail && !onTrail ? 0.68 : 1;
            if (m.isSprite) {
              const entry = createPillSpriteTexture(n, colStr, isSelected || onTrail || state.highlightNodes.has(n.id), !isFocus);
              if (m.material.map !== entry.tex) m.material.map = entry.tex;
              m.material.opacity = (isFocus ? 0.98 : 0.22) * fade;
              const sc = (m.userData.baseH || 20) * (isSelected ? 1.22 : 1.0);
              m.scale.set(sc * entry.aspect, sc, 1);
            } else {
              const col = new THREE.Color(colStr);
              m.material.color.copy(col);
              m.material.emissive.copy(col);
              m.material.opacity = (isFocus ? 0.96 : 0.18) * fade;
              m.material.emissiveIntensity = (n.layer === 0 || isSelected) ? 0.65 : onTrail ? 0.45 : (isFocus ? 0.28 : 0.05);
            }
          });
          if (lineSegments) {
            const colAttr = lineSegments.geometry.attributes.color;
            const highlightColor = trail ? new THREE.Color('#ffffff') : null;
            lineSegments.geometry.setDrawRange(0, renderedLinks.length * 2);
            renderedLinks.forEach((l, i) => {
              const c = new THREE.Color(hoverPreview ? (linkTypeColor[l.type] || '#98b3cf') : getLinkColor(l));
              if (trail) {
                if (trail.edges.has(l)) c.lerp(highlightColor, 0.45);
                else c.multiplyScalar(0.46);
              }
              colAttr.setXYZ(i * 2, c.r, c.g, c.b);
              colAttr.setXYZ(i * 2 + 1, c.r, c.g, c.b);
            });
            colAttr.needsUpdate = true;
          }
          particles?.fade(trail?.edges);
          particlesGroup.visible = state.showParticles && !hoverPreview;
          linksGroup.visible = Boolean(hoverPreview) || state.layout !== 'snowflake' || branch.scope.crossLinks || state.highlightLinks.size > 0;
        }

        const routeMapDialog = document.getElementById('route-map');
        function updateSnowflakePose() {
          if (!snowflakePose) return;
          const now = performance.now();
          const dt = Math.min(48, now - spreadFrame);
          spreadFrame = now;
          const target = branch.spread() / 100;
          if (!newSnowflakePose && spread === target) return;
          const delta = target - spread;
          spread = reducedMotion.matches || Math.abs(delta) < 0.002 ? target : spread + delta * (1 - Math.exp(-dt / 105));
          snowflakePose(spread);
          for (const n of curData.nodes) nodeMeshes.get(n.id).position.set(n.x, n.y, n.z);
          linesDirty = true;
          newSnowflakePose = false;
        }
        const filterPanel = document.getElementById('left-panel');
        let framing = '';
        function updateMainFraming() {
          const width = window.innerWidth;
          const height = window.innerHeight;
          const active = state.layout === 'snowflake';
          const sidebar = active && width > 900 && !filterPanel.classList.contains('collapsed') ? 300 : 0;
          const next = active ? width + '/' + height + '/' + sidebar : 'default';
          if (framing === next) return;
          framing = next;
          if (active) camera.setViewOffset(width, height, -sidebar / 2, -15, width, height);
          else camera.clearViewOffset();
        }
        function tickPhysics(now) {
          const elapsed = lastFrame ? Math.min(48, now - lastFrame) : 1000 / 60;
          lastFrame = now;
          if (routeMapDialog.open) {
            requestAnimationFrame(tickPhysics);
            return;
          }
          updateSnowflakePose();
          if (state.layout !== 'snowflake' && simAlpha > 0.005) {
            if (customForceFn) customForceFn(simAlpha);
            const ns = curData.nodes;
            for (let i = 0; i < ns.length; i++) {
              const a = ns[i];
              if (a.fx !== undefined) {
                a.x = a.fx; a.y = a.fy; a.z = a.fz; a.vx = a.vy = a.vz = 0;
              } else {
                a.vx *= 0.82; a.vy *= 0.82; a.vz *= 0.82;
                a.x += a.vx; a.y += a.vy; a.z += a.vz;
              }
              const m = nodeMeshes.get(a.id);
              if (m && (m.position.x !== a.x || m.position.y !== a.y || m.position.z !== a.z)) {
                m.position.set(a.x, a.y, a.z);
                linesDirty = true;
              }
            }
            simAlpha *= 0.96;
          }

          if (linesDirty && lineSegments && linksGroup.visible) {
            const posAttr = lineSegments.geometry.attributes.position;
            renderedLinks.forEach((l, i) => {
              const s = endpoint(l.source);
              const t = endpoint(l.target);
              if (!s || !t) return;
              posAttr.setXYZ(i * 2, s.x || 0, s.y || 0, s.z || 0);
              posAttr.setXYZ(i * 2 + 1, t.x || 0, t.y || 0, t.z || 0);
            });
            posAttr.needsUpdate = true;
            linesDirty = false;
          }

          if (particlesGroup.visible) particles?.step(elapsed * 0.00036);

          // Smooth camera animation
          if (camAnim) {
            const elapsed = performance.now() - camAnim.start;
            const k = Math.min(1, elapsed / camAnim.ms);
            const ease = 1 - Math.pow(1 - k, 3);
            camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, ease);
            target.lerpVectors(camAnim.fromLook, camAnim.toLook, ease);
            camera.lookAt(target);
            spherical.setFromVector3(camera.position.clone().sub(target));
            if (k >= 1) camAnim = null;
          } else if (!reducedMotion.matches && !isDragging && !state.hoveredNode && !state.selectedNode && state.layout === 'concentric') {
            spherical.theta += 0.0007;
            camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(spherical));
            camera.lookAt(target);
          }

          updateMainFraming();
          renderer.render(scene, camera);
          requestAnimationFrame(tickPhysics);
        }
        requestAnimationFrame(tickPhysics);

        const api = {
          scene: () => scene,
          graphData: (d) => { if (!d) return curData; curData = d; simAlpha = 1.0; rebuildScene(); return api; },
          d3Force: (name, fn) => {
            if (name === 'customLayout') { customForceFn = fn; return api; }
            return { strength: () => ({ distance: () => api }), distance: () => ({ strength: () => api }) };
          },
          d3ReheatSimulation: () => { simAlpha = 1.0; return api; },
          cameraPosition: (pos, look, ms = 800) => {
            if (!pos) return camera.position;
            camAnim = {
              start: performance.now(), ms: Math.max(100, ms),
              fromPos: camera.position.clone(),
              toPos: new THREE.Vector3(pos.x, pos.y, pos.z),
              fromLook: target.clone(),
              toLook: new THREE.Vector3(look ? look.x : 0, look ? look.y : 0, look ? look.z : 0)
            };
            return api;
          },
          width: (w) => { renderer.setSize(w, window.innerHeight); camera.aspect = w / window.innerHeight; camera.updateProjectionMatrix(); return api; },
          height: (h) => { renderer.setSize(window.innerWidth, h); camera.aspect = window.innerWidth / h; camera.updateProjectionMatrix(); particles?.resize(pointScale()); return api; },
          onNodeHover: (cb) => { onHoverCb = cb; return api; },
          onNodeClick: (cb) => { onClickCb = cb; return api; },
          refresh: () => { syncVisuals(); return api; }
        };
        return api;
      }
