import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeDataset, escapeHTML } from '../app/data.js';
import { cleanSession } from '../app/storage.js';

const input = name => new URL(`../data/${name}.json`, import.meta.url);

test('Both built-in datasets keep their original graph sizes and branch layouts', async () => {
  for (const [name, nodes, links, layout] of [['pwr',183,326,'tree'], ['radiation',165,609,'snowflake']]) {
    const data = normalizeDataset(JSON.parse(await readFile(input(name), 'utf8')));
    assert.equal(data.nodes.length, nodes);
    assert.equal(data.links.length, links);
    assert.equal(data.meta.branchLayout, layout);
    assert.deepEqual(normalizeDataset(JSON.parse(JSON.stringify(data))), data);
  }
});

test('Preserves the authored PWR introductory order and rejects invalid route steps', async () => {
  const pwr = normalizeDataset(JSON.parse(await readFile(input('pwr'), 'utf8')));
  const steps = pwr.meta.basicRoute;
  assert.deepEqual(steps.slice(0, 5), ['n6_nucleus', 'n6_neutron_prop', 'n4_fission', 'n5_micro_xs', 'n5_macro_xs']);
  assert.equal(steps.at(-1), pwr.meta.rootId);
  assert.ok(steps.length < pwr.nodes.length);
  const nodes = [{ id:'root', name:'Tâm', layer:0 }];
  assert.deepEqual(normalizeDataset({nodes}).meta.basicRoute, []);
  assert.throws(() => normalizeDataset({nodes, meta:{basicRoute:['missing']}}), /chưa tồn tại/);
  assert.throws(() => normalizeDataset({nodes, meta:{basicRoute:['root','root']}}), /không trùng/);
});

test('Rejects duplicates, dangling links and prerequisite cycles before changing anything', () => {
  const root = { id:'root', name:'Tâm', layer:0 };
  assert.throws(() => normalizeDataset({nodes:[root,root]}), /trùng/);
  assert.throws(() => normalizeDataset({nodes:[root],links:[{source:'root',target:'missing'}]}), /chưa có/);
  assert.throws(() => normalizeDataset({nodes:[{...root, prereqs:['support']},{id:'support',name:'Nền',layer:6,prereqs:['root']}]}), /vòng lặp/);
  assert.throws(() => normalizeDataset({nodes:[{...root,id:'constructor'}]}), /không hợp lệ/);
  assert.match(escapeHTML('<img onerror="test()">'), /^&lt;img onerror=&quot;test\(\)&quot;&gt;$/);
});

test('Imports only valid choices and progress into the current dataset', async () => {
  const data = normalizeDataset(JSON.parse(await readFile(input('example'), 'utf8')));
  const saved = cleanSession(data, {settings:{activeLayers:[6,999], depthVal:-1, sidebarClosed:true,
    branch:{scopes:[['do-luong',[6,7]],['missing',null]],spread:103}},
    progress:{mastered:['don-vi','unknown'],leitner:{'don-vi':{box:7,nextDue:200},unknown:{box:2,nextDue:0}}}});
  assert.deepEqual(saved.settings.activeLayers,[6]);
  assert.equal(saved.settings.depthVal,0);
  assert.equal(saved.settings.branch.spread,100);
  assert.deepEqual(saved.settings.branch.scopes,[['do-luong',[6]]]);
  assert.deepEqual(saved.progress,{mastered:{'don-vi':true},leitner:{'don-vi':{box:5,nextDue:200}}});
});

test('Migrates legacy filters only into the active layout and restores each layout independently', async () => {
  const data = normalizeDataset(JSON.parse(await readFile(input('example'), 'utf8')));
  const first = cleanSession(data, {settings:{ layout:'snowflake', activeLayers:[6], depthVal:2, localMode:true, localNodeId:'don-vi' }});
  assert.deepEqual(first.settings.views.snowflake.activeLayers, [6]);
  assert.equal(first.settings.views.snowflake.localNodeId, 'don-vi');
  assert.equal(first.settings.views.concentric.activeLayers.length, data.meta.layers.length);
  assert.equal(first.settings.views.concentric.localMode, false);
  const second = cleanSession(data, {settings:{...first.settings, layout:'concentric'}});
  assert.deepEqual(second.settings.views.snowflake.activeLayers, [6]);
  assert.equal(second.settings.depthVal, 6);
});
