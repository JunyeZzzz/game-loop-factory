import { artSet } from './art-set.js';

// Decorative backgrounds are painted once on open. Nothing here positions a
// character, chooses a habitat or discloses a species before its discovery.
export function exhibit(canvas, drawing) {
  const s=artSet(drawing);
  const pixel=s.plate==='grove'||s.plate==='dusk', dusk=s.plate==='dusk';
  const w=canvas.width=pixel?(dusk?192:304):900, h=canvas.height=Math.round(w*.77);
  const c=canvas.getContext('2d');
  c.scale(w/600,h/460);
  let seed=7919;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const ink=s.plate==='print';
  const rect=(color,x,y,width,height)=>{c.fillStyle=color;c.fillRect(x,y,width,height);};
  function oval(color,x,y,rx,ry=rx) {
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*Math.PI);c.fill();
  }
  function path(color,...p) {
    c.fillStyle=color;c.beginPath();
    for(let i=0;i<p.length;i+=2) c.lineTo(p[i],p[i+1]);
    c.closePath();c.fill();
  }
  if(s.plate==='canyon') {
    rect('#5fcadb',0,0,600,460);oval('#ffe692',431,142,96);
    for(let i=0;i<12;i++) {
      const x=i*58-36,y=192+rand()*82;
      path('#a75246',x-40,381,x-6,y+37,x,y,x+49,y-4,x+56,y+46,x+79,381);
      path('#f19454',x-6,y+37,x,y,x+49,y-4,x+36,y+39,x+21,360,x-29,360);
    }
    rect('#402745',0,355,600,111);rect('#e38a46',0,363,600,97);
    for(let i=0;i<21;i++)rect('#bd593b',rand()*610,378+rand()*77,11+rand()*50,4);
  } else if(ink){
    rect('#ffdf62',0,0,600,460);
    for(let i=0;i<28;i++){
      const a=i*Math.PI/14,b=a+.074+rand()*.06;
      path('#f6942d',300,216,300+510*Math.cos(a),216+510*Math.sin(a),300+510*Math.cos(b),216+510*Math.sin(b));
    }
    oval('#fff0bc',300,210,174);
    for(let j=0;j<67;j++)for(let i=0;i<88;i++) {
      const x=i*7,y=j*7,r=Math.min(3,Math.max(0,(Math.abs(300-x)-127)/52));
      if(r>0)oval('#752733',x,y,r);
    }
    for(const side of [1,-1]) {
      c.save(); if(side<0){c.translate(600,0);c.scale(-1,1);}
      for(let i=0;i<12;i++){
        const y=i*42;
        path(s.dark,0,y,129*rand()+46,124+y*.42,0,y+17);
      }
      for(let i=0;i<10;i++){
        const x=i*26,y=175+x*.56+rand()*114;
        rect(s.dark,x,y,30,420-y);
        for(let u=0;u<3;u++)for(let v=0;v<6;v++)if(rand()<.54)rect('#fc7943',x+3+u*7,y+7+v*14,4,8);
      }
      c.restore();
    }
    path(s.dark,0,350,600,301,600,460,0,460);
    path(s.light,0,367,550,318,0,385);
    path(s.cloth,600,341,60,421,600,366);
    return;
  }
  const colors=pixel?(dusk?
    ['#332765','#824082','#fc9172','#ffd271','#ad4e63','#65356b','#312451','#1e183a']:
    ['#142452','#454a98','#af93cf','#f6babe','#6460a4','#384f84','#123b56','#13263e']):
    ['#1487bb','#61d7e6','#ffecac','#fff7e2','#5aacbd','#2387a0','#175c70','#173958'];
  if(pixel){
    for(let i=0;i<18;i++){
      const index=i/6,a=colors[Math.floor(index)],b=colors[Math.ceil(index)];
      const rgb=[1,3,5].map(k=>Math.round(parseInt(a.slice(k,k+2),16)*(1-index%1)+parseInt(b.slice(k,k+2),16)*(index%1)));
      rect('rgb('+rgb+')',0,16*i,600,18);
    }
    for(let i=0;i<74;i++) {
      const x=rand()*600,y=rand()*146;
      rect(s.light,x,y,3,3);
      if(i%7===0){rect('#fffff1',x+1,y-4,1.8,11);rect(s.light,x-4,y+1,11,1.8);}
    }
  } else {
    const sky=c.createLinearGradient(0,0,0,256);
    [0,1,2,3].forEach(i=>sky.addColorStop(i/3,colors[i]));
    rect(sky,0,0,600,320);
  }
  const sunX=dusk?154:434;
  oval('#ffedaf',sunX,116,dusk?79:58);
  if(dusk)for(let i=0;i<6;i++)rect('#f49370',55,123+i*12,189,2+i);
  if(s.plate==='grove')oval('#8075c4',sunX-24,101,48);
  for(let i=0;i<15;i++){
    const x=rand()*700-80,y=rand()*126+61;
    if(pixel)rect('#ffede050',x,y,rand()*85+16,4);
    else for(let j=0;j<6;j++)oval('#fffce9bf',x+j*16,y-j*1.4,18+rand()*19,5+rand()*15);
  }
  for(let i=0;i<3;i++){
    const ridge=[-5,306];
    for(let x=0;x<=610;x+=10) {
      const y=163+46*i+Math.sin(x/49+i*4)*32+Math.sin(x/16)*10+rand()*13;
      ridge.push(x,y);
    }
    path(colors[4+i],...ridge,610,306);
  }
  const tower=(x,y)=>{
    rect(colors[6],x,y,19,265-y);
    path(colors[6],x-4,y+2,x+10,y-37,x+24,y+2);
    rect(colors[6],x+10,y-46,2,23);rect(s.metal,x+12,y-45,10,6);
    for(let i=0;i<4;i++)rect('#ffe69c',x+7,y+7+19*i,5,9);
  };
  for(const [x,y] of [[72,183],[96,161],[114,192]])tower(x,y);
  rect(colors[5],0,261,600,199);
  for(let i=0;i<284;i++){
    const y=262+rand()*150,x=rand()*600;
    rect(Math.abs(x-sunX)<rand()*81?'#fff2ab':'#fcffc435',x,y,rand()*27+4,pixel?3:1.6);
  }
  for(const side of [1,-1]){
    c.save();if(side<0){c.translate(600,0);c.scale(-1,1);}
    path(colors[7],0,244,212,355,361,397,340,460,0,460);
    for(let i=0;i<14;i++){
      const x=rand()*134,y=241+x*.55,size=(1.28-x/162)*(.44+rand());
      for(let j=0;j<4;j++) {
        const r=(22+j*7)*size;
        path(colors[6+i%2],x-r,y-(90-j*30)*size,x,y-(155-j*30)*size,x+r,y-(90-j*30)*size);
      }
    }
    if(!pixel)for(let i=0;i<115;i++) {
      const x=rand()*172,y=rand()*91-x*.24;
      oval(['#dd5881','#f68fa5','#ffd6bc'][i%3],x,y,9+rand()*25,7+rand()*11);
    }
    for(let i=0;i<100;i++){
      const x=154*rand(),y=320+rand()*99;
      const color=[s.metal,s.cloth,s.light,colors[5]][i%4];
      if(pixel)rect(color,x,y,5,5);else oval(color,x,y,rand()*4,rand()*6);
    }
    c.restore();
  }
  oval(colors[7],300,341,186,25);
  oval(s.metal,300,330,191,25);oval(colors[6],300,328,189,24);
  oval('#fff6cf7a',300,328,157,14);oval(colors[7],300,328,151,12);
}

// Keep the original projection, targets, icons and discovered area. Cache only
// the last cartographic treatment. Never use a canvas readback on a game frame.
export function chart({data,w,h}, drawing, relief=false) {
  const out=new Uint8ClampedArray(data);
  const palette={
    cel:  [0x247c9e,0x6ed4dc,0xfde5a2,0x99d397,0x4d8576,0xb98b58],
    badlands:[0x60415a,0x9b5e56,0xffc779,0xff8743,0x106d78,0xec6433],
    ink:  [0x533451,0x876387,0xffe193,0xf5c36d,0x623142,0xc47341],
    pixel:[0x333b77,0x457b9f,0xffe3a7,0x82baa2,0x4f7278,0xd39477],
    retro:[0x27336c,0x327eae,0xffcd72,0x78ad58,0x285448,0xbe7546],
  }[drawing];
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i=(y*w+x)*4, r=data[i], g=data[i+1], b=data[i+2];
    const slot=b>r+23?(g<126?0:1):g>r+8?3:r>g+10?(g>177?2:5):4;
    const col=relief && r>=185 && g>=r && b>=r-13 && b<=g ? 0xe1f1ef : palette[slot];
    const shade=col===0xe1f1ef ? Math.min(.95,(r+g+b)/820+.1) : drawing==='ink'?(x+y)%6===0?.73:1:drawing==='retro'?((x>>2)+(y>>2))%2?.95:1:(r+g+b)/660+.26;
    out[i]=(col>>16)*shade;out[i+1]=((col>>8)&255)*shade;out[i+2]=(col&255)*shade;
  }
  return new ImageData(out,w,h);
}
