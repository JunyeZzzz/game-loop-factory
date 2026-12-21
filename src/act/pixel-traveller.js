// Hand-authored pixel cels. The actor stays in the physics world. The plane is
// grounded at its interpolated feet and turns independently of the weapon rig.
import * as T from 'three';

const W = 42, H = 46, palette = {
  k:'#241728', b:'#3e2440', w:'#754037', d:'#a76038', o:'#df7833', y:'#ffa839', g:'#ffdb68',
  i:'#fff4cf', t:'#144655', a:'#027479', e:'#20b992', l:'#78f7b9', j:'#22597d', h:'#4687a0',
  c:'#941831', r:'#eb3623', p:'#ff7537', f:'#f6a367', s:'#ffd295', m:'#753551', n:'#ee91a2',
};
function cel(ctx, dir, stride, swing, bob) {
  ctx.clearRect(0,0,W,H);
  const side = dir === 1, front = dir === 2;
  const rect = (key,x,y,w=1,h=1) => { ctx.fillStyle = palette[key]; ctx.fillRect(x,y,w,h); };
  const draw = (x,y,rows) => rows.forEach((line,j) => {
    for (let i=0;i<line.length;i++) if (line[i]!=='.') rect(line[i],x+i,y+j);
  });
  for (const sign of [-1,1]) {
    const x = 17+sign*(side ? 2+stride*2 : 4);
    const y = 34 + Math.min(0,stride*sign*3);
    rect('k',x,y-2,7,10);rect('j',x+1,y-2,5,5);
    draw(x,y+3,['kdddddkk','kgwwwdbk','kwbbbbbk','kbbbbbkk','kkkkkkkk']);
  }
  const y = 20 + bob;
  draw(10,y,[
    '.....kkkkkkkkkk.....','...kkyaaaaateeekk...','..kggyyyyyyyyyyogk..',
    '.kyiigoyyyyooyggoyk.','.kggyyoyoooodgyyyok.', 'kgyooktaaaaaatkoyydk',
    'kyydkktjaeeeatkkydok','koodkkbwwgwwwbkkwook','kbbbkktggggggtkkbbbk',
    'kffskkaaaaaaaakksffk','.kkkkaaeeeeaaaakkkk.','....kieeaaaeegtk....',
    '...kgiiaaaaaiggtk...','...kttgggggggtttk...','...kkkkkkkkkkkkkk...'
  ]);
  if (!front && !side) draw(14,y+1,[
    '.kkkkkkkkkk.','kdaaaeeehhdk','ktyggggggytk','kwoooooooodk','kdgddggddgdk',
    'kdwbbggbbwdk','kdoooddooodk','kddyyddyyddk','kdwooyyoowdk','kbddddddddbk','.kkkkkkkkkk.'
  ]);
  if (side) draw(12,y+1,['kkkkkk','kgyook','kyyodk','kyyodk','kdddbk','kwwbbk','kkkkkk']);
  if (swing) draw(24,y+4,['..kkkkk..','kkgyyygkk','kgiiwyydk','kyyowwwbk','kwwkdffsk','.kk.kkkk.']);
  draw(7,y-3,[
    '......kkkkkkkkkkkkk........','.....kppppprrrrccrrkk......','....kcppprrrrrrrrrrppkk....',
    '.....kkrrrcccccccrrccppk...','.......kkkkkkkkkkkrccrrpk..','.................kcrrccrrk.',
    '..................kccrkkk..','...................kkk.....'
  ]);
  const face = front ? ['kddffssssssffddk','kwfsiksssskifswk','kwfskksssskkfswk','kbfsjksssskjfsbk','kbfnsffffffsnfbk','.kbffssssssffbk.','..kkffssssffkk..']
    : side ? ['kbbdwdwwddfffffk','kbwddwwkffsskkfk','kbwwwbbkfsssskfk','kbbwbwwffsnsjsfk','kbbwbbkffssffssk','.kbwbbkkfffffkk.','..kkbbkbkkkfk...']
    : ['kwwdwwdwwddwwwbk','kbwdwwbwdwbwddbk','kbwwbwbwwwbwwwbk','kbwbwwwbwwbwbbbk','kbbbbwbbbwwbwbbk','.kbbkkbbbkbbkbk.','..kk.bkkk.kk.k..'];
  draw(12,y-9,face);
  draw(8+(side?1:0),y-17,[
    '.........kkkkkk.........','.......kkeeeeegkk.......','.....kklleeeaaaeekk.....',
    '....kllleeeaaataaekk....','...kleeaaaaaaaataaek....','...keaaaaaattggyttak....',
    '..kkaaatttggooogttakk...','kktttgggggoyggoyggtttkk.','keggggttttygkkgytttgggek',
    '.ktttttttttyggyttaeeetk.','..kkkkkkkkkttttkkkkkkk..','...........kkkk.........'
  ]);
  draw(23,y-20,['.......kk','.....kkik','....kiigk','..kkigkk.','.kiigk...','kigkk....','kgk......']);
  // One-pixel outline on exposed skin, hair, straps and boot edges.
  const image = ctx.getImageData(0,0,W,H), d = image.data;
  for(let i=1;i<H-1;i++) for(let j=1;j<W-1;j++) {
    const p=(i*W+j)*4+3;
    if(!d[p] && (d[p-4] || d[p+4] || d[p-W*4] || d[p+W*4])) rect('k',j,i);
  }
}

export function pixelTraveller(scene) {
  const canvas = document.createElement('canvas'); canvas.width=W; canvas.height=H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const texture = new T.CanvasTexture(canvas);
  texture.magFilter=texture.minFilter=T.NearestFilter; texture.generateMipmaps=false;
  texture.colorSpace=T.SRGBColorSpace;
  const plane = new T.PlaneGeometry(2.04*W/H,2.04).translate(0,.92,0);
  const mat = new T.MeshBasicMaterial({ map:texture, side:T.DoubleSide, alphaTest:.5 });
  const mesh=new T.Mesh(plane,mat);
  mesh.frustumCulled=false; mesh.visible=false; scene.add(mesh);
  let stamp;
  const direction=new T.Vector3(), hidden=[];
  return {
    pose(hero, camera, ch, time, hit) {
      if (!hero.root.visible) return;
      camera.getWorldDirection(direction);
      const a=ch.yaw-Math.atan2(direction.x,direction.z), dot=Math.cos(a);
      const dir = dot > .56 ? 0 : dot < -.56 ? 2 : 1;
      const stride = !ch.grounded ? 1 : ch.anim.speed>.25 ? [0,-1,0,1][Math.floor(time*11)%4] : 0;
      const swing = ch.anim.fight?.phase === 'active';
      const bob = stride || swing ? 1 : 0;
      const next = [dir,stride,swing,bob].join('/');
      if (next!==stamp) { cel(ctx,dir,stride,swing,bob);texture.needsUpdate=true;stamp=next; }
      mesh.position.copy(hero.root.position);mesh.quaternion.copy(camera.quaternion);
      mesh.scale.x=Math.sin(a)>.06 ? -1 : 1;
      mat.color.set(hit>0?'#ff7264':'#fff');
      mesh.visible=true;
      // Leave the live equipped blade, its pose and the trail anchors intact.
      const walk = o => {
        if (!o.visible || o===hero.rig.inHand) return;
        if (o.isMesh) { hidden.push(o);o.visible=false; }
        else for (const child of o.children) walk(child);
      };
      walk(hero.root);
    },
    release() { mesh.removeFromParent();plane.dispose();mat.dispose();texture.dispose(); },
    restore() { mesh.visible=false;for(const m of hidden)m.visible=true;hidden.length=0; },
  };
}
