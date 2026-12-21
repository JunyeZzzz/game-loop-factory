// The scene reads a look, never the other way around. No timers, stats, hitboxes or asset URLs here.
// Optional per-component overrides survive a trip through plain mode, not the user's game save.
export const STYLES = {
  valley: {
    name: '风铃山谷', pack: 'assets/expedition.glb', sky: '#398be2', horizon: '#a2d9ed', light: '#fff2d2',
    water: '#107d9f', shore: '#64fee2', grass: '#84bb42', path: '#f5c686', stone: '#557992',
    trees: ['#144742', '#13785e', '#43a257', '#8bcd49'], flowers: ['#fff4cb', '#ffc02a', '#ff6950'],
    coat: '#fdaa27', scarf: '#ef3721', hat: '#047970', pet: '#0384ba', accent: '#ffc039', pitch: 1.08,
  },
  coast: {
    name: '晴风海湾', edition: 'coast', pack: 'assets/coast.glb', sky: '#53c9ff', horizon: '#b3eced', light: '#fff1ce',
    water: '#01a8bd', shore: '#7dffef', grass: '#95cf6c', path: '#ffe1a5', stone: '#667997',
    trees: ['#085258', '#078570', '#66c354', '#a6e569'], flowers: ['#fffbee', '#ffd554', '#ff8562'],
    coat: '#f9f3cf', scarf: '#ec4536', hat: '#ebb740', pet: '#0ec1c9', accent: '#ff8f38', pitch: 1.18,
  },
  lunar: {
    name: '月萤秘境', edition: 'lunar', pack: 'assets/lunar.glb', sky: '#15234c', horizon: '#706cab', light: '#b4c4ff',
    water: '#3042ab', shore: '#73fff3', grass: '#32979b', path: '#97729a', stone: '#554f88',
    trees: ['#141639', '#344680', '#6777b2', '#e8aee8'], flowers: ['#ffb4d1', '#ace1fa', '#d997e6'],
    coat: '#734fbc', scarf: '#29dbc1', hat: '#43316c', pet: '#b288f1', accent: '#79fff0', pitch: .84,
  },
  meadow: {
    name: '湖岸清晨', sky: '#61b9e7', horizon: '#ffe9bd', light: '#fff1d3',
    water: '#259798', shore: '#9ce4cd', grass: '#9bc76a', path: '#edc389', stone: '#728f8b',
    trees: ['#164f4b', '#23765c', '#51985f', '#93c55c'], flowers: ['#fffad1', '#ffb73c', '#fff2dd'],
    coat: '#176463', scarf: '#e95b30', hat: '#cc8c4c', pet: '#1c98a9', accent: '#ffce71', pitch: 1,
  },
  snow: {
    name: '初雪黄昏', weather: 'snow', sky: '#685d9e', horizon: '#ffa984', light: '#fcdbe2',
    water: '#4168a2', shore: '#bccfe5', grass: '#dee7fa', path: '#b3adba', stone: '#67759e',
    trees: ['#233458', '#405a83', '#91aed1', '#fff4ee'], flowers: ['#cbd4ee', '#fff6ed', '#94a7d0'],
    coat: '#384575', scarf: '#ff8348', hat: '#a34c43', pet: '#6964bc', accent: '#ffd891', pitch: 0.8,
  },
};

export const looks = [{ id: 'plain', name: '白模' }, ...Object.entries(STYLES).map(([id, s]) => ({ id, name: s.name }))];
const valid = (key) => Object.hasOwn(STYLES, key);
export function appearance(style, keep) {
  const id = valid(style) ? style : 'plain';
  const pin = valid(keep) ? keep : null;
  return { id, pin, world: STYLES[id] || null, companion: id === 'plain' ? null : STYLES[pin || id] };
}

// The same flying body may be a wave enemy, an animal or a companion. Only the play knows which.
export const SIGNALS = {
  awake: { label: '清醒' }, alert: { label: '警觉' },
  asleep: { label: '睡着了' }, dazed: { label: '昏迷', sound: [784, 659] },
  follow: { label: '跟随', sound: [523, 784] }, wait: { label: '等候', sound: [659, 523] },
  defend: { label: '驻守' }, target: { label: '追击' },
};
export function signalOf(state, seconds, inReach) {
  if (!Object.hasOwn(SIGNALS, state)) return null;
  const cue = SIGNALS[state];
  if (state === 'asleep') return { label: cue.label + (inReach ? ' · 可捉' : ' · 靠近') };
  if (state !== 'dazed') return cue;
  return { ...cue, label: (inReach ? '可捉 ' : '靠近再捉 ') + Math.ceil(seconds) + '秒' };
}
