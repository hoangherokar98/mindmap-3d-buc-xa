export function makeBranchScope({ meta: META, allNodes, state, updateGraphData, resetCamera, refreshAppearance, selectNode }, includes) {
      const snowflakeScope = { topics: new Map(), crossLinks: false };


      function bindSnowflakeScope(setupBranches = null, focusNote = node => new Set([node.layer])) {
        const list = document.getElementById('snowflake-scope-list');
        const reset = document.getElementById('snowflake-all');
        const cross = document.getElementById('snowflake-cross');
        const rows = [];
        const index = document.getElementById('snowflake-index');
        const indexBody = document.getElementById('snowflake-index-list');

        function updateLayers() {
          for (const { id, full, levels, row } of rows) {
            const selection = snowflakeScope.topics.get(id);
            row.classList.toggle('picked', snowflakeScope.topics.has(id));
            full.setAttribute('aria-pressed', String(selection === null));
            for (const [level, button] of levels) button.setAttribute('aria-pressed', String(Boolean(selection?.has(level))));
          }
        }

        function addLayerControls() {
        for (const [i, tag] of META.tags.entries()) {
          const items = allNodes.filter(node => node.layer && node.tags[0] === tag.id);
          const row = document.createElement('div');
          row.className = 'snowflake-scope-row';
          row.style.setProperty('--scope-color', tag.color);
          const full = document.createElement('button');
          full.type = 'button';
          full.className = 'btn sm snowflake-scope-full';
          full.dataset.snowflakeTag = tag.id;
          const number = document.createElement('span');
          number.textContent = `${i + 1}`;
          full.append(number, document.createTextNode(tag.name));
          full.title = `Chọn toàn bộ ${tag.name}`;
          full.addEventListener('click', () => {
            if (snowflakeScope.topics.get(tag.id) === null) snowflakeScope.topics.delete(tag.id);
            else snowflakeScope.topics.set(tag.id, null);
            updateGraphData();
          });
          const expand = document.createElement('button');
          expand.type = 'button';
          expand.className = 'btn sm snowflake-scope-expand';
          expand.textContent = 'Lớp';
          expand.dataset.snowflakeLayers = tag.id;
          expand.setAttribute('aria-label', `Các lớp thuộc ${tag.name}`);
          expand.setAttribute('aria-expanded', 'false');
          const layers = document.createElement('div');
          layers.className = 'snowflake-scope-layers';
          layers.id = `snowflake-levels-${tag.id}`;
          layers.hidden = true;
          expand.setAttribute('aria-controls', layers.id);
          expand.addEventListener('click', () => {
            layers.hidden = !layers.hidden;
            expand.setAttribute('aria-expanded', String(!layers.hidden));
          });
          const entries = new Map();
          for (const layer of META.layers.filter(layer => layer.layer)) {
            const count = items.filter(node => node.layer === layer.layer).length;
            if (!count) continue;
            const button = document.createElement('button');
            button.className = 'btn sm';
            button.type = 'button';
            button.dataset.snowflakeLevel = layer.layer;
            button.textContent = `L${layer.layer} (${count})`;
            button.title = layer.name;
            button.addEventListener('click', () => {
              const selection = new Set(snowflakeScope.topics.get(tag.id) || []);
              if (selection.has(layer.layer)) selection.delete(layer.layer);
              else selection.add(layer.layer);
              if (selection.size) snowflakeScope.topics.set(tag.id, selection);
              else snowflakeScope.topics.delete(tag.id);
              updateGraphData();
            });
            entries.set(layer.layer, button);
            layers.appendChild(button);
          }
          row.append(full, expand);
          list.append(row, layers);
          rows.push({ id: tag.id, full, levels: entries, row });
        }
        return updateLayers;
        }
        const update = setupBranches ? setupBranches() : addLayerControls();
        reset.addEventListener('click', resetCamera);
        cross.addEventListener('click', () => {
          snowflakeScope.crossLinks = !snowflakeScope.crossLinks;
          cross.setAttribute('aria-pressed', String(snowflakeScope.crossLinks));
          cross.textContent = snowflakeScope.crossLinks ? 'Ẩn liên kết chéo' : 'Hiện mọi liên kết';
          refreshAppearance();
        });

        for (const tag of [{ id: 'root', name: 'Tâm', color: '#ff5c79' }, ...META.tags]) {
          const section = document.createElement('section');
          const heading = document.createElement('h3');
          const entries = document.createElement('div');
          const list = tag.id === 'root' ? allNodes.filter(node => !node.layer)
            : allNodes.filter(node => node.layer && node.tags[0] === tag.id).sort((a, b) => a.layer - b.layer);
          heading.textContent = `${tag.name} (${list.length})`;
          heading.style.color = tag.color;
          entries.className = 'snowflake-index-grid';
          for (const node of list) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn snowflake-index-note';
            button.dataset.snowflakeNote = node.id;
            button.textContent = `L${node.layer} · ${node.name}`;
            button.addEventListener('click', () => {
              index.close();
              if (state.layout === 'snowflake' && !includes(node)) {
                snowflakeScope.topics.clear();
                snowflakeScope.topics.set(node.tags[0], focusNote(node));
                updateGraphData();
              }
              selectNode(node, true);
            });
            entries.appendChild(button);
          }
          section.append(heading, entries);
          indexBody.appendChild(section);
        }
        document.getElementById('btn-snowflake-index').addEventListener('click', () => index.showModal());
        document.getElementById('snowflake-index-close').addEventListener('click', () => index.close());
        update();
        return update;
      }

  return { scope: snowflakeScope, bind: bindSnowflakeScope };
}
