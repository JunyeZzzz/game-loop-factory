// Build optional places out of ordinary editable pieces. Only the work
// chooses locations, merchandise, fees and what the local monsters yield.
export function marketSquare({ id, name, center: [cx, y, cz], stop, cost, shops }) {
  const pieces = [];
  const width = shops.length * 11 + 6;
  const at = (x, h, z) => [cx + x, y + h, cz + z];
  const box = (key, x, h, z, size, color) =>
    pieces.push({ kind: 'box', id: id + '-' + key, at: at(x, h, z), size, color });
  const label = (x, h, z, text) => pieces.push({ kind: 'label', at: at(x, h, z), text });
  const stock = ids => ({ stock: ids.map(([item,n]) => ({ item,n })) });
  box('ground', 0, -3, 0, [width,3,25], '#889472');
  box('way', 0, 0, -4, [width-.5,.07,6.5], '#d0b28a');
  for (const side of [-1, 1]) {
    box('end'+side, side*(width/2-.3), 0, 0, [.6,3,25], '#887576');
    box('rail'+side, 0, 0, side*12, [width,3,1], '#966247');
    for (const i of [-1,1]) pieces.push({ kind: 'tree', id: id+'-pine'+side+'-'+i, at: at(i*width*.31,0,side*10), size:[3,7,3] });
  }
  pieces.push({ kind:'person',id:id+'-driver',name:'驿站 · '+name,at:stop,ground:true,attire:'driver',
    say:['车票含返程。回营后再开战。'], ride:{ name, mapRadius:width/2+1, to:at(0,.12,-7),cost,about:shops.map(p=>p.name).join(' · ')+'，含返程' } });
  for (const [i,shop] of shops.entries()) {
    const x = 11 * (i - (shops.length-1)/2), key = id + '-shop-' + i;
    const { name, color, owner, goods, adopt, attire, say } = shop;
    pieces.push({ kind:'house', id:key, name, at:at(x,0,3.2), size:[9,7.4,4], color:'#f9dcb2' });
    label(x,3.08,-1.36,name);
    // Split canopy, bunting and displays keep the real doorway clear.
    for (const side of [-1,1]) {
      box(key+'-beam'+side,x+side*3.95,0,-.94,[.28,3.1,.28],'#533c36');
      for (let k=0;k<5;k++) box(key+'-stripe'+side+'-'+k,x+side*(1.42+k*.67),2.59,-.95,[.67,.19,1.37], k%2? '#ffe1b0' : color);
      box(key+'-led'+side,x+side*1.22,1.83,-.66,[.25,.48,.25],'#ffb941');
      box(key+'-shelf'+side,x+side*3.71,.15,3.6,[.69,1.04,4.4],'#86553b');
      for (let j=0;j<5;j++) box(key+'-stock'+side+'-'+j,x+side*3.71,1.19,2+j*.79,[.46,.38+.1*(j%3),.49],j%2?color:'#ddaf5a');
    }
    box(key+'-counter',x,.15,2.46,[3.75,.85,.64],'#754a37');
    box(key+'-desk',x,1,2.46,[3.94,.11,.78],color);
    box(key+'-runner',x,.15,1,[1.62,.035,2.93],color);
    pieces.push({kind:'person',id:key+'-npc',at:at(x+.76,.15,3.36),yaw:180,attire,name:owner,say:[say],
      ...(goods ? {shop:stock(goods)} : {}), ...(adopt ? {adopt} : {}) });
    for(const side of [-1,1]) pieces.push({kind:'lantern',id:key+'-lamp'+side,at:at(x+side*4.65,0,-1.65)});
  }
  return pieces;
}

// A gathering verb makes this an interactive source. Its spent form stays
// visible until the next period. Ordinary loose drops still work by contact.
export function resources(nodes) {
  return nodes.flatMap(({key,item,form,at,n=1,gather}) => at.map(([x,z],i)=>({
    kind:'pickup', id:key+'-'+i, at:[x,0,z], ground:true, item, n, form, restock:'period', ...(gather ? { gather } : {}),
  })));
}
