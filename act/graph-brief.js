// No worked level, fixed hub, terrain template or example names.
export const COVERS = ['camp','grove','grass','ore','snow','rock','harbor','ruins','beacon'];
export const HEADINGS = ['北','东北','东','东南','南','西南','西','西北'];
export const ELEMENTS = ['火','风','岩','冰','雷'];
export const GRAPH_VERSION = 2;
export function graphInstructions() {
  return `你是小游戏世界设计师。按玩家的原话设计地区关系与玩法分布。只回一行 JSON。
顶层字段 title 是游戏名，plays 是完整玩法清单。先阅读全部愿望，包含寻找培养伙伴就选 pets，包含保卫据点、抵御来袭或布防就选 td。两者都有必须同时写 ["pets","td"]，只有一种时填对应的单项数组。graph 对象按下面的格式规划世界。cannot 是未能实现的要求数组，支持的玩法一律写 []。
ground 是 "land" 陆地或 "water" 群岛。
origin 写 [起点地名,环境,半径,海拔]。守城时这里就是守点。
branches 数组中每项写 [新地名,环境,从哪个地名过来,连接方式,方向,路程,半径,海拔]。按需自由分支、串联。从起点或已有地区伸出新地区。不要重复地名。环境用 ${COVERS.join('、')}。方向是从上游到新地区的方位，选 ${HEADINGS.join('、')}。路程建议 22 到 35，半径 8 到 15，海拔 0 到 7，全用整数米。位置冲突时建造器会避让。
连接方式为普通路 "path" 或过水的桥 "bridge"。塔防的敌军入口在 entrances 单独填写，不写入 branches。
paths 和 bridges 是额外补充形成环路或捷径的道路与桥数组，每项 [地名,地名]。不重复 branches 已连的路，不需要则各填 []。过桥才能去的地区避免再连其他路。
pets 是野生伙伴数组，每项 [所在地名,伙伴名字,属性]，属性选 ${ELEMENTS.join('、')}。捉宠时安排在不同地区，避开起点，先打晕再捉。无捉宠写 []。
supplies 是补给箱数组，每项 [所在地名,金币整数]，一般给 10 到 25 金，按愿望和探索价值选址。
若 plays 含 td，必须填 entrances 数组，每个进攻入口写 [入口新地名,环境,进攻目标地名,方向,路程,半径,海拔]。几路进攻就加几个入口，目标一般为守点，要求绕行时可填沿途地区。每个入口单独命名。再填 cycle（"watch" 黄昏提醒、手动开战入夜，或 "day" 常昼）和 waves（波次，1 到 4 的整数）。否则省略。
能力限地表、桥、岛、坡道、捉宠养成与建造塔防。多层悬空、技能解锁通路或未支持的玩法要在 cannot 里说明。完全无法实现时只回 {"cannot":["原因"]}。`;
}
