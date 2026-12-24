export const PIERCE_COST=22;
export const abilities={
  牵制:{r:14,dmg:2,every:1.15,slow:60,seconds:2.5},
  贯穿:{r:13,dmg:4,every:1.4,pierce:true},
  爆裂:{r:10,dmg:3,every:1.35,splash:5},
  连射:{r:10,dmg:2,every:.45},
};
export const reactions={
  追击:{behave:'fighter',notice:9,wildSpeed:4.8,hint:'追咬 · 减速拉开'},
  伏击:{behave:'fighter',notice:4,wildSpeed:3,hint:'甲壳 · 贯穿或近战',plate:2},
  蓄爆:{behave:'fighter',notice:8,wildSpeed:2,hint:'蓄爆 · 避开红圈或打晕'},
  游走:{behave:'critter',notice:7,wildSpeed:3.5,hint:'会逃 · 远程牵制'},
  熟睡:{behave:'wanderer',notice:4,wildSpeed:3,hint:'熟睡 · 走近收服'},
};
export const threats={
  快袭:{move:'roll',speed:6.3,hp:8,plate:0,gnaw:2,hint:'快袭宜减速'},
  重甲:{move:'scuttle',speed:3.1,hp:14,plate:3,gnaw:4,hint:'重甲用贯穿'},
  围攻:{move:'fly',speed:4.1,hp:10,plate:0,gnaw:3,hint:'围攻用爆裂'},
};
