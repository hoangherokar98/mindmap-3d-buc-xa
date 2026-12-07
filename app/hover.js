export function graphHoverNeighborhood(id, visible, links, allowed = () => true) {
  if (!id || !visible.has(id)) return null;
  const nodes = new Set([id]);
  const edges = new Set();
  for (const link of links) {
    const source = typeof link.source === 'object' ? link.source.id : link.source;
    const target = typeof link.target === 'object' ? link.target.id : link.target;
    if ((source === id || target === id) && visible.has(source) && visible.has(target) && allowed(link)) {
      nodes.add(source);
      nodes.add(target);
      edges.add(link);
    }
  }
  return { id, nodes, edges };
}

export function indexConcentricBranches(nodes, links, type) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const children = new Map(nodes.map(node => [node.id, []]));
  for (const edge of links) {
    if (edge.type !== type) continue;
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target || source.layer === target.layer) continue;
    const [inner, outer] = source.layer < target.layer ? [source, target] : [target, source];
    children.get(inner.id).push({ id: outer.id, parent: inner.id, edge });
  }

  const route = new Map();
  // Start at L0, or at the innermost visible card when a filter cuts off a branch.
  for (const node of [...nodes].sort((a, b) => a.layer - b.layer)) {
    if (route.has(node.id)) continue;
    route.set(node.id, null);
    const queue = [node.id];
    for (let i = 0; i < queue.length; i++) {
      for (const step of children.get(queue[i])) {
        if (route.has(step.id)) continue;
        route.set(step.id, step);
        queue.push(step.id);
      }
    }
  }
  return route;
}

export function concentricHoverTrail(id, visible, links, route) {
  const focus = graphHoverNeighborhood(id, visible, links);
  if (!focus) return null;
  for (const target of [...focus.nodes]) {
    for (let step = route.get(target); step; step = route.get(step.parent)) {
      focus.nodes.add(step.parent);
      focus.edges.add(step.edge);
    }
  }
  return focus;
}

export function makeGraphHoverBrief(place = null) {
  const box = document.createElement('div');
  box.className = 'graph-hover-brief';
  box.setAttribute('role', 'tooltip');
  box.hidden = true;
  document.body.appendChild(box);
  let current = null;
  let timer = 0;
  let x = 0;
  let y = 0;

  function position() {
    if (place) {
      const { left, top } = place(box.offsetWidth, box.offsetHeight, x, y);
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      return;
    }
    const xMax = window.innerWidth - box.offsetWidth - 10;
    const yMax = window.innerHeight - box.offsetHeight - 10;
    const left = x + 16 <= xMax ? x + 16 : x - box.offsetWidth - 14;
    const top = y + 17 <= yMax ? y + 17 : y - box.offsetHeight - 13;
    box.style.left = `${Math.max(8, Math.min(xMax, left))}px`;
    box.style.top = `${Math.max(8, Math.min(yMax, top))}px`;
  }

  function summary(value) {
    const text = String(value || '')
      .replace(/<\/?(?:br|b|strong|em|i|p|sub|sup|code|span)\b[^>]*>/gi, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!text || /^(?:[-—–. ]+|n\/?a|không có(?: công thức)?)[.! ]*$/i.test(text)) return '';
    if (text.length <= 160) return text;
    const cut = text.slice(0, 157);
    const gap = cut.lastIndexOf(' ');
    return `${(gap > 105 ? cut.slice(0, gap) : cut).trimEnd()}…`;
  }

  function show(node) {
    const title = document.createElement('strong');
    title.className = 'graph-hover-brief-title';
    title.textContent = node.name;
    const list = document.createElement('ul');
    const seen = new Set();
    const fields = [['Bản chất', node.essence], ['Công thức', node.formula], ['Ví dụ', node.example],
      ['Dễ nhầm', node.misconception], ['Định nghĩa', node.definition]];
    for (const [label, value] of fields) {
      if (list.children.length === 4) break;
      const text = summary(value);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      const item = document.createElement('li');
      const heading = document.createElement('b');
      heading.textContent = `${label}. `;
      item.append(heading, document.createTextNode(text));
      list.appendChild(item);
    }
    box.replaceChildren(title, list);
    box.hidden = false;
    position();
  }

  return {
    move(node, clientX, clientY) {
      if (node) { x = clientX; y = clientY; }
      const id = node?.id || null;
      if (id === current) {
        if (!box.hidden) position();
        return;
      }
      clearTimeout(timer);
      current = id;
      box.hidden = true;
      if (node) timer = setTimeout(() => show(node), 650);
    }
  };
}
