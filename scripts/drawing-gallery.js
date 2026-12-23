// Same player and cue pitches as the game. Only an explicit audition plays
// sounds here. It neither unlocks the game nor writes to the player's mute key.
import { createAudio } from '../src/act/audio.js';
import { CUES } from '../src/act/cues.js';
import { DRAWINGS } from '../src/act/direction.js';

const descriptions = {
  cel:'彩羽与鎏金护肩，花瓣刀光，清亮的钟声',
  ink:'铆钉与斜切护板，放射墨线，短促的簧音',
  pixel:'枝角与水晶，菱形碎片，八音盒音色',
  retro:'阶梯翼冠与护甲，十字闪光，方波音色',
};
// This gallery serves the archived photos and their sound cues.
const photographed=DRAWINGS.filter(d=>Object.hasOwn(descriptions,d.id));
const takes = [
  ['motion','林间试刀','同一出生点、同一视角。看刀鞘、敌人轮廓与地图。'],
  ['motion-action','近战命中','画面取自命中之后，各次镜头和出刀时机略有不同。'],
  ['guard','格挡','留意手和武器的连接，切回游戏可以接着试横移出刀。'],
  ['swing','出刀','格挡后挥刀，画面取自挥刀期间或其后的收手阶段。'],
  ['roll','翻滚','同一次格挡、出刀和翻滚记录中的翻滚阶段。'],
  ['companion','湖畔捉宠','同一只野生伙伴。对照额饰和翅膀，再看收服后的图鉴。'],
  ['companion-action','伙伴图鉴','模拟手机上完成培养的截图。比较伙伴造型、生命上限、留守和召回操作。'],
  ['defense','雪夜守炉','同一布防视角。看雪松、炉饰、据点和指示。'],
  ['defense-action','建塔之后','选择塔位并花费资源后。开战后的音效可单独试听。'],
];
export const photoName = (take,id) => {
  if(['guard','swing','roll'].includes(take))return id+'-'+take+'.jpg';
  const [scene,tag]=take.split('-');
  return scene+'-'+id+(tag?'-'+tag:'')+'.jpg';
};
export const photos=()=>takes.flatMap(([take])=>photographed.map(d=>photoName(take,d.id)));

export function gallery(dialog, enter, images) {
  const pick=dialog.querySelector('#subject'),cards=dialog.querySelector('#cards');
  const blind=dialog.querySelector('#blind'),hint=dialog.querySelector('#cameraHint');
  const zoom=dialog.querySelector('.magnified'),large=zoom.querySelector('img');
  const audition=dialog.querySelector('output');
  const keys=['挥刀','命中','入队','弩台'];
  const call=[a=>a.sfx('swing'),a=>a.sfx('hit'),a=>a.accent(CUES.join.notes),a=>a.accent(CUES.fire.notes)];
  let player,now;
  function silence(){
    player?.stop();player=null;
    audition.textContent='';
  }
  function listen(id,label,index){
    if(!globalThis.AudioContext&&!globalThis.webkitAudioContext){
      audition.textContent='当前浏览器不支持声音预览';return;
    }
    now=id;
    player??=createAudio({drawing:()=>now});
    player.unlock();
    call[index](player);
    audition.textContent=label+' · '+keys[index];
  }
  function grid(){
    const take=pick.value;
    const scene=['guard','swing','roll'].includes(take)?'motion':take.split('-')[0];
    hint.textContent=takes.find(t=>t[0]===take)[2];
    cards.replaceChildren();
    dialog.classList.toggle('blind',blind.checked);
    cards.classList.toggle('portrait',take==='companion-action');
    for(const [i,{id,name}] of [...photographed].reverse().entries()){
      const label=blind.checked?'画面 '+(i+1):name;
      const article=document.createElement('article'),largeButton=document.createElement('button');
      const photo=document.createElement('img'),title=document.createElement('b'),note=document.createElement('span');
      const src=photoName(take,id);
      photo.src=images?images[src]:'shots/'+src;
      photo.alt=title.textContent=label;
      note.textContent=descriptions[id];
      largeButton.append(photo,title,note);
      largeButton.setAttribute('aria-label','放大'+label);
      largeButton.onclick=()=>{large.src=photo.src;large.alt=label;zoom.showModal();};
      const bar=document.createElement('div');
      bar.className='listen';
      keys.forEach((key,j)=>{
        const button=document.createElement('button');
        button.textContent='▷ '+key;button.setAttribute('aria-label','试听'+label+key);
        button.onclick=()=>listen(id,label,j);
        bar.append(button);
      });
      if(enter){
        const play=document.createElement('button');
        play.className='try';play.textContent='试玩';
        play.onclick=()=>{dialog.close();enter(scene,id);};
        bar.append(play);
      }
      article.append(largeButton,bar);cards.append(article);
    }
  }
  for(const [id,name] of takes)pick.add(new Option(name,id));
  pick.onchange=blind.onchange=()=>{audition.textContent='';grid();};
  zoom.onclick=()=>zoom.close();
  if(enter){
    dialog.querySelector('#close').onclick=()=>dialog.close();
    dialog.onclose=silence;
  }else dialog.querySelector('#close').remove();
  addEventListener('pagehide',silence);
  return take=>{
    pick.value=takes.some(t=>t[0]===take)?take:'motion';
    grid();
    if(enter)dialog.showModal();
  };
}
