import test from 'node:test';
import assert from 'node:assert/strict';
import { concentricHoverTrail, indexConcentricBranches } from '../app/hover.js';

test('Concentric trail includes existing branch paths for both directly related cards', () => {
  const nodes = ['core', 'a', 'b', 'target', 'neighbor', 'unrelated'].map((id, i) => ({ id, layer: [0, 1, 1, 2, 3, 3][i] }));
  for (const type of ['branch', 'depends-on']) {
    const edge = (source, target, kind = type) => ({ source, target, type: kind });
    const links = [edge('core','a'), edge('core','b'), edge('a','target'), edge('b','neighbor'),
      edge('target','neighbor','causes'), edge('b','unrelated')];
    const visible = new Set(nodes.map(node => node.id));
    const focus = concentricHoverTrail('target', visible, links, indexConcentricBranches(nodes, links, type));
    assert.deepEqual([...focus.nodes].sort(), ['a','b','core','neighbor','target']);
    assert.deepEqual(focus.edges, new Set(links.slice(0,5)));
    assert.equal(concentricHoverTrail(null, visible, links, new Map()), null);
  }
});

test('A branch cut by a filter can only follow the links that are still visible', () => {
  const nodes = [{id:'inner',layer:2},{id:'card',layer:3},{id:'outer',layer:4}];
  const links = [{source:'hidden',target:'inner',type:'branch'},{source:'inner',target:'card',type:'branch'},
    {source:'card',target:'outer',type:'branch'}];
  const visible = new Set(nodes.map(node => node.id));
  const focus = concentricHoverTrail('outer', visible, links, indexConcentricBranches(nodes, links, 'branch'));
  assert.deepEqual(focus.nodes, new Set(['outer','card','inner']));
  assert.deepEqual(focus.edges, new Set(links.slice(1)));
});
