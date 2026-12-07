import { makeBranchScope } from './branch-scope.js';

export function createRootLayout(context, settings) {
  const { meta: META, allNodes, nodeById, tagColor, state, getGraph, updateGraphData, resetCamera, refreshAppearance, selectNode, releasePin } = context;
  const Graph = { graphData: (...args) => getGraph().graphData(...args), cameraPosition: (...args) => getGraph().cameraPosition(...args) };
  const { scope: snowflakeScope, bind: bindSnowflakeScope } = makeBranchScope(context, includes);
  function includes(node) { return matchesRootFilter(node); }
  settings.scopes.forEach(([id, selected]) => snowflakeScope.topics.set(id, selected === null ? null : new Set(selected)));
  snowflakeScope.crossLinks = settings.crossLinks;
      const nodes = allNodes;
      const branches = META.tags;
      const childrenMap = new Map(nodes.map(node => [node.id, []]));
      for (const node of nodes) if (node.parentId) childrenMap.get(node.parentId).push(node);

      function getAncestorsToCore(id) {
        const path = new Set();
        for (let node = nodeById.get(id); node; node = nodeById.get(node.parentId)) path.add(node.id);
        return path;
      }

      let savedRootPositions = null;
        const rootPositions = new Map();
  const rootHubs = new Map();
  const rootBasePositions = new Map();
  const rootBaseHubs = new Map();
  const rootAxes = new Map();
  const rootTransforms = new Map();
  const rootHeading = new THREE.Vector3(834, 889, -224).normalize();
  let rootSpread = 1;
  let targetRootSpread = 1;

  function buildRootLayout() {
    rootBasePositions.set(META.rootId, new THREE.Vector3());
    const radial = [0, 148, 217, 285, 352, 419, 485];
    const offsets = [0, 39, 63, 83, 105, 128, 151];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    branches.forEach((branch, index) => {
      const angle = goldenAngle * index + 0.4;
      const vertical = 1 - 2 * (index + 0.5) / branches.length;
      const horizontal = Math.sqrt(1 - vertical * vertical);
      const normal = new THREE.Vector3(Math.cos(angle) * horizontal, vertical, Math.sin(angle) * horizontal);
      const sideways = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
      const up = new THREE.Vector3().crossVectors(normal, sideways).normalize();
      const bend = index % 2 ? -1 : 1;
      const starts = childrenMap.get(META.rootId).filter(n => n.branch === branch.id);
      const phase = Math.atan2(rootHeading.dot(up), rootHeading.dot(sideways)) + bend * 0.12;
      rootAxes.set(branch.id, normal);
      rootTransforms.set(branch.id, new THREE.Matrix4());
      rootBaseHubs.set(branch.id, normal.clone().multiplyScalar(105)
        .addScaledVector(sideways, 15 * bend).addScaledVector(up, 7));

      starts.forEach((start, section) => {
        // Each L1 subtree owns a different sector around the branch axis.
        const sector = phase + section * 2 * Math.PI / starts.length;
        const members = [];
        let leaves = 0;
        function rankTree(node) {
          const first = leaves;
          const children = childrenMap.get(node.id);
          if (children.length) children.forEach(rankTree);
          else leaves++;
          members.push({ node, rank: (first + leaves - 1) / 2 });
        }
        rankTree(start);
        const lane = section - (starts.length - 1) / 2;
        for (const { node, rank: leafRank } of members) {
          const rank = leaves > 1 ? 2 * leafRank / (leaves - 1) - 1 : 0;
          const level = node.layer;
          const curl = Math.sin((level - 1) * 0.65 + section * 0.46) * (level - 1) * 0.032;
          const angle = sector + bend * curl + rank * Math.min(0.53, Math.PI / (starts.length * 2));
          const reach = radial[level] + lane * (10 + level * 2.9) + rank * (8 + level * 2);
          const offset = offsets[level] + rank * (5 + level * 2.5);
          const point = normal.clone().multiplyScalar(reach)
            .addScaledVector(sideways, Math.cos(angle) * offset)
            .addScaledVector(up, Math.sin(angle) * offset);
          rootBasePositions.set(node.id, point);
        }
      });
    });
  }

  buildRootLayout();

  for (const [id, point] of rootBasePositions) rootPositions.set(id, point.clone());
  for (const [id, point] of rootBaseHubs) rootHubs.set(id, point.clone());

  function poseRoots(spread) {
    // Keep distance down the axis fixed while scaling both transverse dimensions.
    const d = 1 - spread;
    for (const [id, { x, y, z }] of rootAxes) {
      const matrix = rootTransforms.get(id);
      matrix.set(
        spread + d * x * x, d * x * y, d * x * z, 0,
        d * y * x, spread + d * y * y, d * y * z, 0,
        d * z * x, d * z * y, spread + d * z * z, 0,
        0, 0, 0, 1
      );
      rootHubs.get(id).copy(rootBaseHubs.get(id)).applyMatrix4(matrix);
    }
    for (const node of nodes) {
      if (node.layer === 0) continue;
      rootPositions.get(node.id).copy(rootBasePositions.get(node.id)).applyMatrix4(rootTransforms.get(node.branch));
    }
  }

  function rootHome() {
    const guide = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 1, 3600);
    const origin = new THREE.Vector3();
    const projected = new THREE.Vector3();
    function fits(distance) {
      guide.position.copy(rootHeading).multiplyScalar(distance);
      guide.lookAt(origin);
      guide.updateMatrixWorld(true);
      for (const point of rootPositions.values()) {
        projected.copy(point).project(guide);
        if (Math.abs(projected.x) > 0.85 || Math.abs(projected.y) > 0.82) return false;
      }
      return true;
    }
    let low = 850;
    let high = Math.max(2500, 1850 / guide.aspect);
    for (let i = 0; i < 14; i++) {
      const middle = (low + high) / 2;
      if (fits(middle)) high = middle;
      else low = middle;
    }
    return rootHeading.clone().multiplyScalar(high);
  }

  function rootCurve(from, to, main = false) {
    const pull = main ? 0.21 : 0.34;
    const a = from.clone().lerp(to, pull);
    const b = from.clone().lerp(to, 1 - pull);
    const delta = to.clone().sub(from);
    const curl = new THREE.Vector3(-delta.z, delta.length() * 0.26, delta.x).multiplyScalar(main ? 0.12 : 0.15);
    a.add(curl);
    b.addScaledVector(curl, 0.56);
    return new THREE.CubicBezierCurve3(from.clone(), a, b, to.clone());
  }

  function expandRootPreview(preview, visible) {
    const mainPath = getAncestorsToCore(preview.id);
    const sidePath = new Set();
    const sideTopics = new Set();
    const active = nodeById.get(preview.id);
    for (const id of preview.nodes) {
      if (id === preview.id || id === META.rootId) continue;
      sideTopics.add(nodeById.get(id).branch);
      for (const step of getAncestorsToCore(id)) sidePath.add(step);
    }
    if (active.layer) {
      for (const id of visible) {
        if (nodeById.get(id).branch !== active.branch) continue;
        const route = getAncestorsToCore(id);
        if (route.has(active.id)) for (const step of route) mainPath.add(step);
      }
    }
    for (const id of mainPath) if (visible.has(id)) preview.nodes.add(id);
    return Object.assign(preview, { mainPath, sidePath, sideTopics, mainTopic: active.branch });
  }

  const rootFocus = { branches: new Map(), nodes: null, connectors: new Set() };

  function rootIsInScope(id) {
    return rootFocus.nodes === null || rootFocus.nodes.has(id);
  }

  function buildRootFocusControls(onChange = refreshVisuals, useReset = true) {
    const list = document.getElementById('snowflake-scope-list');
    const status = document.getElementById('snowflake-scope-count');
    const rows = [];

    function parents(id) {
      const chain = [];
      for (let parent = nodeById.get(id)?.parentId; parent; parent = nodeById.get(parent)?.parentId) chain.push(parent);
      return chain;
    }

    function update(notify = true) {
      const selected = rootFocus.branches;
      const scopedNodes = new Set([META.rootId]);
      rootFocus.connectors.clear();
      function collect(id) {
        if (scopedNodes.has(id)) return;
        scopedNodes.add(id);
        childrenMap.get(id).forEach(child => collect(child.id));
      }
      for (const [id, subroots] of selected) {
        if (subroots === null) {
          for (const node of nodes) if (node.branch === id) scopedNodes.add(node.id);
        } else {
          subroots.forEach(id => {
            collect(id);
            parents(id).forEach(parent => rootFocus.connectors.add(parent));
          });
        }
      }
      rootFocus.nodes = selected.size ? scopedNodes : null;
      status.textContent = selected.size
        ? `Đang chọn ${selected.size} nhánh · ${scopedNodes.size}/${nodes.length} nút tính cả tâm`
        : `Tất cả ${branches.length} nhánh · ${nodes.length} nút`;
      for (const item of rows) {
        const subroots = selected.get(item.id);
        item.row.classList.toggle('is-scoped', selected.has(item.id));
        item.full.setAttribute('aria-pressed', String(subroots === null));
        for (const [id, button] of item.subButtons) button.setAttribute('aria-pressed', String(subroots?.has(id) || false));
      }
      if (notify) onChange();
    }

    function makeSubtree(branch, node, subButtons) {
      const item = document.createElement('div');
      const row = document.createElement('div');
      const choose = document.createElement('button');
      const level = document.createElement('span');
      const sub = document.createElement('div');
      const children = childrenMap.get(node.id);
      row.className = 'pwr-focus-row pwr-focus-subrow';
      choose.type = 'button';
      choose.className = 'btn pwr-focus-node';
      choose.dataset.rootSub = node.id;
      choose.title = `${node.name} và các rễ con`;
      level.className = 'pwr-focus-level';
      level.textContent = `L${node.layer}`;
      choose.append(level, document.createTextNode(node.name));
      subButtons.set(node.id, choose);
      row.append(choose);
      sub.className = 'pwr-focus-subroots';
      sub.id = `pwr-children-${node.id}`;
      sub.hidden = true;
      let expand = null;
      function showChildren(show) {
        if (!expand) return;
        sub.hidden = !show;
        expand.textContent = show ? '▾' : '›';
        expand.setAttribute('aria-expanded', String(show));
      }
      if (children.length) {
        expand = document.createElement('button');
        expand.type = 'button';
        expand.className = 'btn pwr-focus-expand';
        expand.dataset.rootExpand = node.id;
        expand.setAttribute('aria-label', `Các nút con của ${node.name}`);
        expand.setAttribute('aria-controls', sub.id);
        expand.addEventListener('click', () => showChildren(sub.hidden));
        showChildren(false);
        row.append(expand);
        for (const child of children) sub.appendChild(makeSubtree(branch, child, subButtons));
      }
      choose.addEventListener('click', () => {
        const picks = new Set(rootFocus.branches.get(branch.id) || []);
        if (picks.has(node.id)) picks.delete(node.id);
        else {
          const above = new Set(parents(node.id));
          for (const earlier of picks) {
            if (above.has(earlier) || parents(earlier).includes(node.id)) picks.delete(earlier);
          }
          picks.add(node.id);
          showChildren(true);
        }
        if (picks.size) rootFocus.branches.set(branch.id, picks);
        else rootFocus.branches.delete(branch.id);
        update();
      });
      item.append(row, sub);
      return item;
    }

    branches.forEach((branch, index) => {
      const item = document.createElement('div');
      const row = document.createElement('div');
      const full = document.createElement('button');
      const l1 = document.createElement('button');
      const sub = document.createElement('div');
      const number = document.createElement('span');
      const subButtons = new Map();
      row.className = 'pwr-focus-row';
      row.style.setProperty('--branch-color', branch.color);
      full.type = l1.type = 'button';
      full.className = 'btn pwr-focus-full';
      number.className = 'pwr-focus-number';
      number.textContent = `${index + 1}`;
      full.append(number, document.createTextNode(branch.name));
      full.dataset.rootBranch = branch.id;
      full.setAttribute('aria-label', `Chọn trọn nhánh ${index + 1}: ${branch.name}`);
      l1.className = 'btn pwr-focus-l1';
      l1.textContent = 'L1–L6';
      l1.dataset.rootL1 = branch.id;
      l1.setAttribute('aria-label', `Các lớp L1 đến L6 của nhánh ${index + 1}`);
      l1.setAttribute('aria-expanded', 'false');
      sub.hidden = true;
      sub.id = `pwr-subroots-${branch.id}`;
      sub.className = 'pwr-focus-subroots';
      l1.setAttribute('aria-controls', sub.id);
      for (const node of childrenMap.get(META.rootId).filter(n => n.branch === branch.id)) {
        sub.appendChild(makeSubtree(branch, node, subButtons));
      }
      full.addEventListener('click', () => {
        if (rootFocus.branches.get(branch.id) === null) rootFocus.branches.delete(branch.id);
        else rootFocus.branches.set(branch.id, null);
        update();
      });
      l1.addEventListener('click', () => {
        sub.hidden = !sub.hidden;
        l1.setAttribute('aria-expanded', String(!sub.hidden));
      });
      row.append(full, l1);
      item.append(row, sub);
      list.appendChild(item);
      rows.push({ id: branch.id, row, full, subButtons });
    });

    if (useReset) {
      document.getElementById('pwr-focus-reset').addEventListener('click', () => {
        rootFocus.branches.clear();
        update();
      });
    }
    update(useReset);
    return () => update(false);
  }

        function topicSprite(branch, count) {
          const canvas = document.createElement('canvas');
          canvas.width = 420;
          canvas.height = 114;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#112033';
          ctx.strokeStyle = branch.tag.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(5, 5, 410, 104, 18);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f0f6ff';
          ctx.textAlign = 'center';
          ctx.font = '600 26px system-ui, sans-serif';
          ctx.fillText(branch.tag.name, 210, 48, 372);
          ctx.fillStyle = '#bccfe4';
          ctx.font = '20px system-ui, sans-serif';
          ctx.fillText(`${count} khái niệm`, 210, 81);
          const texture = new THREE.CanvasTexture(canvas);
          const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false });
          const sprite = new THREE.Sprite(material);
          sprite.position.copy(branch.labelPosition);
          sprite.scale.set(0.174, 0.047, 1);
          sprite.renderOrder = 5;
          sprite.userData.topic = branch.tag.id;
          return sprite;
        }
      const snowflake = {
        place(active) {
          if (active && !savedRootPositions) {
            savedRootPositions = nodes.map(n => [n.x, n.y, n.z, n.vx, n.vy, n.vz]);
            applyRootPositions(currentSnowflakeSpread() / 100);
          } else if (!active && savedRootPositions) {
            nodes.forEach((n, i) => { [n.x, n.y, n.z, n.vx, n.vy, n.vz] = savedRootPositions[i]; });
            savedRootPositions = null;
          }
        }
      };

      function applyRootPositions(spread) {
        poseRoots(0.34 + 1.2 * spread);
        for (const n of nodes) {
          const point = rootPositions.get(n.id);
          n.x = point.x;
          n.y = point.y;
          n.z = point.z;
          n.vx = n.vy = n.vz = 0;
        }
      }

      rootFocus.branches = snowflakeScope.topics;
      const rootSpreadInput = document.getElementById('snowflake-spread');
      const rootSpreadValue = document.getElementById('snowflake-spread-value');
      const collapsedRoots = new Set();
      const rootsMainOnly = document.getElementById('pwr-main-only');
      rootSpreadInput.value = settings.spread;
      rootSpreadValue.value = settings.spread + '%';
      rootsMainOnly.hidden = false;
      rootsMainOnly.setAttribute('aria-pressed', String(settings.mainOnly));
      settings.collapsed.forEach(id => collapsedRoots.add(id));
      const syncSnowflakeScope = bindSnowflakeScope(() => buildRootFocusControls(updateGraphData, false), node => new Set([node.id]));

      function currentSnowflakeSpread() {
        return Number(rootSpreadInput.value);
      }

      rootSpreadInput.addEventListener('input', () => { rootSpreadValue.value = `${rootSpreadInput.value}%`; });
      rootsMainOnly.addEventListener('click', () => {
        const active = rootsMainOnly.getAttribute('aria-pressed') !== 'true';
        rootsMainOnly.setAttribute('aria-pressed', String(active));
        updateGraphData();
      });

      function matchesRootFilter(node) {
        if (!rootIsInScope(node.id)) return false;
        if (rootsMainOnly.getAttribute('aria-pressed') === 'true' && node.layer > 1) return false;
        for (let parent = node.parentId; parent; parent = nodeById.get(parent).parentId) {
          if (collapsedRoots.has(parent)) return false;
        }
        return true;
      }

      function relaxRootFilters() {
        collapsedRoots.clear();
        rootsMainOnly.setAttribute('aria-pressed', 'false');
      }

      function toggleRootBranch(node) {
        if (!childrenMap.get(node.id).length) return;
        if (collapsedRoots.has(node.id)) collapsedRoots.delete(node.id);
        else collapsedRoots.add(node.id);
        updateGraphData();
      }

      function updateSnowflakeControls(visible) {
        const controls = document.getElementById('snowflake-controls');
        controls.hidden = state.layout !== 'snowflake';
        document.getElementById('layout-tag-controls').hidden = !controls.hidden;
        document.getElementById('btn-snowflake-index').hidden = controls.hidden;
        document.getElementById('snowflake-scope-count').textContent = `${visible.length}/${nodes.length} nút đang hiện`;
      }

      function selectSnowflakeTopic(id) {
        releasePin();
        state.hoveredNode = null;
        snowflakeScope.topics.clear();
        snowflakeScope.topics.set(id, null);
        updateGraphData();
        const points = Graph.graphData().nodes.filter(n => n.branch === id).map(n => rootPositions.get(n.id));
        if (!points.length) return;
        const target = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
        const radius = Math.max(...points.map(point => point.distanceTo(target)));
        const field = Math.tan(THREE.MathUtils.degToRad(25)) * Math.min(1, window.innerWidth / window.innerHeight);
        const view = Graph.cameraPosition().clone().sub(target).normalize()
          .multiplyScalar(Math.max(530, radius * (1 / (field * 0.82) + 0.28))).add(target);
        Graph.cameraPosition(view, target, 750);
      }

      function paintSnowflake(group, visible) {
        for (const child of group.children) {
          if (!child.isSprite) child.geometry.dispose();
          child.material.map?.dispose();
          child.material.dispose();
        }
        group.clear();
        group.userData = { stems: [], twigs: [] };
        if (state.layout !== 'snowflake') return null;
        const { stems, twigs } = group.userData;
        const shown = new Set(visible.map(n => n.id));
        const topics = new Set(visible.filter(n => n.layer).map(n => n.branch));
        const pathsEnabled = state.activeLinkTypes.has('branch');

        function tube(from, to, radius, color, main = false) {
          const geometry = new THREE.TubeGeometry(rootCurve(from, to, main), 14, radius, 6, false);
          const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false });
          const mesh = new THREE.Mesh(geometry, material);
          mesh.matrixAutoUpdate = false;
          group.add(mesh);
          return mesh;
        }

        for (const tag of branches) {
          if (!topics.has(tag.id)) continue;
          const label = topicSprite({ tag, labelPosition: rootHubs.get(tag.id) }, visible.filter(n => n.branch === tag.id).length);
          label.material.sizeAttenuation = true;
          label.scale.set(78, 21, 1);
          group.add(label);
          const mesh = pathsEnabled ? tube(rootBasePositions.get(META.rootId), rootBaseHubs.get(tag.id), 3.1, tag.color, true) : null;
          stems.push({ id: tag.id, mesh, label, reachesCore: shown.has(META.rootId) });
        }
        if (pathsEnabled) {
          for (const node of nodes) {
            if (!node.parentId || !topics.has(node.branch)) continue;
            const from = node.parentId === META.rootId ? rootBaseHubs.get(node.branch) : rootBasePositions.get(node.parentId);
            const mesh = tube(from, rootBasePositions.get(node.id), Math.max(0.5, 2.4 - 0.3 * node.layer), tagColor[node.branch]);
            const connects = id => shown.has(id) || rootFocus.connectors.has(id);
            twigs.push({ id: node.id, branch: node.branch, mesh, source: node.parentId, shown: connects(node.parentId) && connects(node.id) });
          }
        }
        return spread => {
          applyRootPositions(spread);
          for (const { id, mesh, label } of stems) {
            label.position.copy(rootHubs.get(id));
            if (mesh) {
              mesh.matrix.copy(rootTransforms.get(id));
              mesh.matrixWorldNeedsUpdate = true;
            }
          }
          for (const twig of twigs) {
            twig.mesh.matrix.copy(rootTransforms.get(twig.branch));
            twig.mesh.matrixWorldNeedsUpdate = true;
          }
        };
      }

      function styleSnowflakePreview(group, preview, routeNodes) {
        group.visible = state.layout === 'snowflake';
        if (!group.visible) return;
        const { stems, twigs } = group.userData;
        const routeTopics = routeNodes ? new Set([...routeNodes].map(id => nodeById.get(id)?.branch)) : null;
        for (const { id, mesh, label, reachesCore } of stems) {
          const primary = !preview || preview.mainTopic === id;
          if (mesh) {
            mesh.visible = preview ? primary || preview.sideTopics.has(id) : reachesCore;
            mesh.material.opacity = routeTopics ? (routeTopics.has(id) ? 0.32 : 0.08) : preview ? (primary ? 0.9 : 0.18) : 0.76;
          }
          label.visible = primary;
          label.material.opacity = routeTopics && !routeTopics.has(id) ? 0.22 : 1;
        }
        for (const { id, mesh, shown } of twigs) {
          const primary = preview?.mainPath.has(id);
          mesh.visible = preview ? primary || preview.sidePath.has(id) : shown;
          mesh.material.opacity = routeNodes ? (routeNodes.has(id) ? 0.36 : 0.08) : preview ? (primary ? 0.94 : 0.18) : 0.7;
        }
      }

      function expandSnowflakePreview(preview, visible) {
        if (state.activeLinkTypes.has('branch')) return expandRootPreview(preview, new Set(visible.map(node => node.id)));
        return Object.assign(preview, { mainTopic: nodeById.get(preview.id).branch, mainPath: new Set(), sidePath: new Set(), sideTopics: new Set() });
      }


  return {
    includes, place: snowflake.place, paint: paintSnowflake, style: styleSnowflakePreview, expand: expandSnowflakePreview,
    scope: snowflakeScope, spread: currentSnowflakeSpread, sync: syncSnowflakeScope, update: updateSnowflakeControls,
    select: selectSnowflakeTopic, home: rootHome,
    clear() {
      const changed = snowflakeScope.topics.size || collapsedRoots.size || rootsMainOnly.getAttribute('aria-pressed') === 'true';
      snowflakeScope.topics.clear();
      relaxRootFilters();
      return Boolean(changed);
    },
    toggle: toggleRootBranch,
    canCollapse: node => childrenMap.get(node.id).length > 0,
    isCollapsed: node => collapsedRoots.has(node.id),
    settings: () => ({ spread: currentSnowflakeSpread(), collapsed: [...collapsedRoots], mainOnly: rootsMainOnly.getAttribute('aria-pressed') === 'true' })
  };
}
