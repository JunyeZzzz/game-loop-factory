// Publication and recovery of navigation are independent of the renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildLevel } from '../src/act/level.js';
import { MOVE } from '../src/act/controller.js';
import { navs, bakeNav, trianglesOf, navStamp, navProfile } from '../src/act/nav.js';
import { publishRoutes } from '../scripts/bake-nav.mjs';
import { unpack, prepareRoutes } from '../src/act/packs.js';
import { createHash } from 'node:crypto';

const floor = {kind:'box',at:[0,-1,0],size:[38,1,38]};
const spec = {name:'field',spawn:[0,0,0],pieces:[floor]};
const from=[-7,0,-6], to=[-7,0,6];

test('预生成只包含固定地形，进场还原水、存档的墙和空中路线，拆墙后可再通过',()=>{
  const level=buildLevel(spec);
  level.waters=[{min:[4,-1,-3],max:[10,.8,3]}];
  const phys={level}, hub=navs(phys);
  const tris=trianglesOf(level), {size}=navProfile(MOVE);
  const data=bakeNav(tris,size), stamp=navStamp(tris);
  const rows=[false,true].map(overBodies=>({data,overBodies,size}));
  hub.block('wall',[-7,0,0],1.6);
  assert.ok(hub.restore(stamp,rows));
  assert.ok(hub.restore(stamp,rows));
  const ground=hub.for(MOVE), air=hub.for(MOVE,{overBodies:true});
  assert.equal(hub.crowds.length,2);
  assert.equal(ground.straight(from,to),false);
  assert.equal(air.straight(from,to),true);
  assert.equal(ground.path(from,to).reached,true);
  const original=navs({level});
  original.block('wall',[-7,0,0],1.6);
  assert.deepEqual(ground.path(from,to),original.for(MOVE).path(from,to));
  for (const nav of [ground,air]) assert.equal(nav.straight([7,0,-6],[7,0,6]),false);
  hub.unblock('wall');
  assert.equal(ground.straight(from,to),true);
  hub.block('new',[-7,0,0],1.6);
  assert.equal(ground.straight(from,to),false);
  assert.equal(air.straight(from,to),true);
  assert.deepEqual(hub.stats,{restored:2,generated:0});
  hub.dispose();hub.dispose();original.dispose();
});

test('同名地图换地形后拒绝旧缓存，现场生成仍可绕过新增建筑',()=>{
  const level=buildLevel({...spec,pieces:[floor,{kind:'box',at:[-7,0,0],size:[5,2,1]}]});
  const hub=navs({level});
  assert.equal(hub.restore(navStamp(trianglesOf(buildLevel(spec))),[{}]),false);
  assert.equal(hub.for(MOVE).straight(from,to),false);
  assert.equal(hub.for(MOVE).path(from,to).reached,true);
  assert.deepEqual(hub.stats,{restored:0,generated:1});
  hub.dispose();
});

test('构建产物能由浏览器解包，还原后寻路走原来的网格',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'act-publish-'));
  try {
    const {packs,chapters}=publishRoutes(dir,spec);
    assert.equal(packs.length,1);
    const entry=packs[0], bytes=readFileSync(join(dir,entry.file));
    assert.equal(entry.integrity,'sha384-'+createHash('sha384').update(bytes).digest('base64'));
    // Exercise the same decoder. A local data URL requires no test server.
    entry.file='data:application/octet-stream;base64,'+bytes.toString('base64')+'#?v=test';
    const data=await unpack(entry.file,entry);
    const {stamp,routes}=chapters[0];
    const hub=navs({level:buildLevel(spec)});
    assert.ok(hub.restore(stamp,[{...routes[0],data}]));
    assert.equal(hub.for(MOVE).straight(from,to),true);
    assert.equal(hub.stats.generated,0);
    hub.dispose();

    const library={field:{packs,chapters}};
    const imported=navs({level:buildLevel({...spec,name:'renamed'})});
    await prepareRoutes(library,'renamed',0)(imported);
    assert.deepEqual(imported.stats,{restored:1,generated:0});
    imported.dispose();

    // Bad bytes fail SRI before entering the native importer. Even after
    // this failure the first click must hit an already constructed map.
    entry.file='data:application/octet-stream;base64,AA==#?v=test';
    const missing=navs({level:buildLevel(spec)});
    await prepareRoutes(library,'field',0)(missing);
    assert.deepEqual(missing.stats,{restored:0,generated:1});
    assert.equal(missing.for(MOVE).straight(from,to),true);
    assert.equal(missing.stats.generated,1);
    missing.dispose();
  } finally {rmSync(dir,{recursive:true,force:true});}
});
