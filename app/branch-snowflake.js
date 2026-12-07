import { makeBranchScope } from './branch-scope.js';

export function createSnowflakeLayout(context, settings) {
  const { meta: META, allNodes, nodeById, tagColor, state, getGraph, updateGraphData, resetCamera, refreshAppearance, selectNode, releasePin } = context;
  const Graph = { graphData: (...args) => getGraph().graphData(...args), cameraPosition: (...args) => getGraph().cameraPosition(...args) };
  const { scope: snowflakeScope, bind: bindSnowflakeScope } = makeBranchScope(context, includes);
  function includes(node) {
    if (!node.layer || !snowflakeScope.topics.size) return true;
    const levels = snowflakeScope.topics.get(node.tags[0]);
    return levels === null || Boolean(levels?.has(node.layer));
  }
  settings.scopes.forEach(([id, selected]) => snowflakeScope.topics.set(id, selected === null ? null : new Set(selected)));
  snowflakeScope.crossLinks = settings.crossLinks;
      function makeSnowflakeLayout() {
        const center = new THREE.Vector3();
        const pointByNode = new Map([[META.rootId, center]]);
        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        const branches = META.tags.map((tag, index) => {
          const angle = 0.33 + index * goldenAngle;
          const y = 1 - 2 * (index + 0.5) / META.tags.length;
          const horizontal = Math.sqrt(1 - y * y);
          const axis = new THREE.Vector3(Math.cos(angle) * horizontal, y, Math.sin(angle) * horizontal);
          const tangent = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
          const normal = new THREE.Vector3().crossVectors(axis, tangent).normalize();
          const bend = index % 2 ? -1 : 1;
          const basis = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(axis, tangent, normal));
          const inverseBasis = basis.clone().invert();
          const at = (radius, side = 0, lift = 0) => axis.clone().multiplyScalar(radius)
            .addScaledVector(tangent, side).addScaledVector(normal, lift);
          const spine = new THREE.CatmullRomCurve3([
            center.clone(), at(105, -18 * bend, 10), at(234, 16 * bend, -9),
            at(363, 27 * bend, 19), at(516, 42 * bend, 12)
          ]);
          const nodes = allNodes.filter(node => node.layer && node.tags[0] === tag.id);
          const layers = META.layers.slice().reverse()
            .map(layer => nodes.filter(node => node.layer === layer.layer))
            .filter(group => group.length);
          const twigs = layers.map((group, layerIndex) => {
            const t = 0.51 + layerIndex * 0.065;
            const turn = index * 0.54 + layerIndex * goldenAngle;
            const spreadDirection = tangent.clone().multiplyScalar(Math.cos(turn)).addScaledVector(normal, Math.sin(turn));
            const sideDirection = tangent.clone().multiplyScalar(-Math.sin(turn)).addScaledVector(normal, Math.cos(turn));
            const base = spine.getPointAt(t);
            const length = 54 + 10 * Math.sqrt(group.length);
            const knee = base.clone().addScaledVector(axis, 30)
              .addScaledVector(spreadDirection, length * 0.62)
              .addScaledVector(sideDirection, 14 * bend);
            const blossom = base.clone().addScaledVector(axis, 67)
              .addScaledVector(spreadDirection, length)
              .addScaledVector(sideDirection, 19 * bend);
            const leaves = group.map((node, leafIndex) => {
              const rank = leafIndex - (group.length - 1) / 2;
              const angle = rank * Math.min(0.38, 2.25 / group.length);
              const reach = 19 + 4 * Math.sqrt(group.length) + (leafIndex % 2) * 11;
              const tip = blossom.clone()
                .addScaledVector(axis, Math.cos(angle) * reach)
                .addScaledVector(spreadDirection, Math.sin(angle) * reach + rank * 6)
                .addScaledVector(sideDirection, rank * 10 + leafIndex % 2 * 14);
              const control = blossom.clone().lerp(tip, 0.54).addScaledVector(axis, 5);
              pointByNode.set(node.id, tip);
              const localTip = tip.clone().sub(base).applyQuaternion(inverseBasis);
              return { node, localTip, curve: new THREE.CatmullRomCurve3([blossom.clone(), control, tip.clone()]) };
            });
            const twist = Math.sin(turn + 0.4) * 0.27;
            return { t, base, twist, leaves, curve: new THREE.CatmullRomCurve3([base, knee, blossom]) };
          });
          const labelPosition = at(569, 49 * bend, 19);
          return { tag, spine, twigs, labelPosition, basis, inverseBasis };
        });
        let savedPositions = null;

        return {
          branches,
          place(active) {
            if (active && !savedPositions) {
              savedPositions = allNodes.map(n => [n.x, n.y, n.z, n.vx, n.vy, n.vz]);
              allNodes.forEach(n => {
                const point = pointByNode.get(n.id);
                if (point) { n.x = point.x; n.y = point.y; n.z = point.z; }
                n.vx = n.vy = n.vz = 0;
              });
            } else if (!active && savedPositions) {
              allNodes.forEach((n, index) => {
                [n.x, n.y, n.z, n.vx, n.vy, n.vz] = savedPositions[index];
              });
              savedPositions = null;
            }
          }
        };
      }

      const snowflake = makeSnowflakeLayout();
      const snowflakeSpreadInput = document.getElementById('snowflake-spread');
      const snowflakeSpreadValue = document.getElementById('snowflake-spread-value');
      const spreadSettings = { overview: settings.spread, topic: settings.topicSpread };
      const syncSnowflakeScope = bindSnowflakeScope();

      function currentSnowflakeSpread() {
        return spreadSettings[snowflakeScope.topics.size ? 'topic' : 'overview'];
      }

      snowflakeSpreadInput.addEventListener('input', () => {
        const amount = Number(snowflakeSpreadInput.value);
        spreadSettings[snowflakeScope.topics.size ? 'topic' : 'overview'] = amount;
        snowflakeSpreadValue.value = `${amount}%`;
      });

      function selectSnowflakeTopic(id) {
        if (!snowflakeScope.topics.has(id)) {
          snowflakeScope.topics.clear();
          snowflakeScope.topics.set(id, null);
        }
        state.hoveredNode = null;
        state.selectedNode = null;
        document.getElementById('right-panel').classList.remove('open');
        updateGraphData();
        const points = Graph.graphData().nodes.filter(n => n.layer && n.tags[0] === id).map(n => new THREE.Vector3(n.x, n.y, n.z));
        if (!points.length) return;
        const look = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
        const radius = Math.max(...points.map(point => point.distanceTo(look)));
        const field = Math.tan(THREE.MathUtils.degToRad(25)) * Math.min(1, window.innerWidth / window.innerHeight);
        const position = look.clone().add(Graph.cameraPosition().clone().sub(look).normalize()
          .multiplyScalar(Math.max(530, radius * (1 / (field * 0.82) + 0.28))));
        Graph.cameraPosition(position, look, 700);
      }

      function updateSnowflakeControls(nodes) {
        const controls = document.getElementById('snowflake-controls');
        controls.hidden = state.layout !== 'snowflake';
        document.getElementById('layout-tag-controls').hidden = !controls.hidden;
        document.getElementById('btn-snowflake-index').hidden = controls.hidden;
        if (controls.hidden) return;
        const amount = currentSnowflakeSpread();
        snowflakeSpreadInput.value = amount;
        snowflakeSpreadValue.value = `${amount}%`;
        document.getElementById('snowflake-scope-count').textContent = `${nodes.length}/${allNodes.length} nút đang hiện`;
        syncSnowflakeScope();
      }

      function paintSnowflake(group, nodes) {
        group.traverse(child => {
          if (!child.material) return;
          if (!child.isSprite) child.geometry.dispose();
          child.material.map?.dispose();
          child.material.dispose();
        });
        group.clear();
        if (state.layout !== 'snowflake') return null;
        const visible = new Set(nodes.map(node => node.id));
        const arms = [];
        const targets = [];
        const working = new THREE.Vector3();
        const alongTwig = new THREE.Vector3(1, 0, 0);
        const roll = new THREE.Quaternion();

        function stems(parent, curves, color, opacity, radius, segments, frame = null) {
          const vertices = [];
          for (const curve of curves) {
            const tube = new THREE.TubeGeometry(curve, segments, radius, 5, false);
            const positions = tube.attributes.position;
            for (const i of tube.index.array) {
              working.fromBufferAttribute(positions, i);
              if (frame) working.sub(frame.base).applyQuaternion(frame.inverseBasis);
              vertices.push(working.x, working.y, working.z);
            }
            tube.dispose();
          }
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
          const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
          const mesh = new THREE.Mesh(geometry, material);
          parent.add(mesh);
          return mesh;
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
        for (const branch of snowflake.branches) {
          const twigs = branch.twigs.map(twig => ({ ...twig, leaves: twig.leaves.filter(leaf => visible.has(leaf.node.id)) }))
            .filter(twig => twig.leaves.length);
          if (!twigs.length) continue;
          const color = branch.tag.color;
          const trunk = new THREE.CatmullRomCurve3(branch.spine.getSpacedPoints(12)
            .slice(0, Math.floor(twigs[0].t * 12) + 1)
            .concat(twigs.map(twig => branch.spine.getPointAt(twig.t)), branch.labelPosition.clone()));
          const arm = new THREE.Group();
          group.add(arm);
          const joints = twigs.map(twig => {
            const joint = new THREE.Group();
            joint.position.copy(twig.base);
            arm.add(joint);
            const frame = { base: twig.base, inverseBasis: branch.inverseBasis };
            const twigStem = stems(joint, [twig.curve], color, 0.67, 1.3, 14, frame);
            const leafStems = twig.leaves.map(leaf => ({
              id: leaf.node.id,
              stem: stems(joint, [leaf.curve], color, 0.53, 0.65, 8, frame)
            }));
            for (const leaf of twig.leaves) targets.push({ joint, leaf });
            return { joint, twigStem, leafStems, twist: twig.twist };
          });
          const stem = stems(arm, [trunk], color, 0.86, 2.65, 30);
          const label = topicSprite(branch, twigs.reduce((sum, twig) => sum + twig.leaves.length, 0));
          arm.add(label);
          arm.userData.trunk = { stem, label, joints };
          arms.push({ joints, basis: branch.basis });
        }
        return amount => {
          for (const { joints, basis } of arms) {
            for (const { joint, twist } of joints) {
              roll.setFromAxisAngle(alongTwig, amount * twist);
              joint.quaternion.copy(basis).multiply(roll);
              joint.scale.set(1, 1 + amount * 1.52, 1 + amount * 1.34);
            }
          }
          group.updateMatrixWorld(true);
          for (const { joint, leaf } of targets) {
            working.copy(leaf.localTip).applyMatrix4(joint.matrixWorld);
            leaf.node.x = working.x;
            leaf.node.y = working.y;
            leaf.node.z = working.z;
          }
        };
      }

      function styleSnowflakePreview(group, preview, routeNodes) {
        group.visible = state.layout === 'snowflake';
        if (!group.visible) return;
        for (const { userData } of group.children) {
          const { stem, label, joints } = userData.trunk;
          let showsRoute = false;
          let highlightedTopic = false;
          for (const { joint, twigStem, leafStems } of joints) {
            let showsTwig = false;
            let primaryTwig = false;
            let highlightedTwig = false;
            for (const { id, stem: leafStem } of leafStems) {
              const primaryLeaf = preview?.mainCards.has(id);
              leafStem.visible = !preview || preview.nodes.has(id);
              const highlighted = Boolean(routeNodes?.has(id));
              leafStem.material.opacity = routeNodes ? (highlighted ? 0.34 : 0.08) : !preview ? 0.53 : primaryLeaf ? 0.86 : 0.18;
              highlightedTwig ||= highlighted;
              showsTwig ||= leafStem.visible;
              primaryTwig ||= Boolean(primaryLeaf);
            }
            joint.visible = showsTwig;
            twigStem.material.opacity = routeNodes ? (highlightedTwig ? 0.32 : 0.08) : !preview ? 0.67 : primaryTwig ? 0.9 : 0.18;
            highlightedTopic ||= highlightedTwig;
            showsRoute ||= showsTwig;
          }
          const primary = !preview || label.userData.topic === preview.mainTopic;
          stem.visible = showsRoute;
          stem.material.opacity = routeNodes ? (highlightedTopic ? 0.3 : 0.08) : primary ? 0.86 : 0.18;
          label.visible = primary;
          label.material.opacity = routeNodes && !highlightedTopic ? 0.22 : 1;
        }
      }

      function expandSnowflakePreview(preview, nodes) {
        const active = nodeById.get(preview.id);
        const mainTopic = active.layer ? active.tags[0] : null;
        const mainCards = new Set([active.id]);
        if (mainTopic) {
          for (const node of nodes) {
            if (!node.layer || (node.layer === active.layer && node.tags[0] === mainTopic)) mainCards.add(node.id);
          }
        }
        for (const id of mainCards) preview.nodes.add(id);
        return Object.assign(preview, { mainCards, mainTopic });
      }

  return {
    includes, place: snowflake.place, paint: paintSnowflake, style: styleSnowflakePreview, expand: expandSnowflakePreview,
    scope: snowflakeScope, spread: currentSnowflakeSpread, sync: syncSnowflakeScope, update: updateSnowflakeControls,
    select: selectSnowflakeTopic,
    home: () => new THREE.Vector3(0.33, 0.24, 0.91).normalize().multiplyScalar(Math.max(1580, 1500 * window.innerHeight / window.innerWidth)),
    clear() { const changed = snowflakeScope.topics.size > 0; snowflakeScope.topics.clear(); return changed; },
    canCollapse: () => false,
    settings: () => ({ spread: spreadSettings.overview, topicSpread: spreadSettings.topic })
  };
}
