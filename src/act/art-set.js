// One selection per drawing. Themes still own the location, light and local instruments.
// No map names, species IDs or combat data here. Missing art deliberately falls back.
export const ART_SETS = {
  cel:   { crest:'plumes', strike:'petal', voice:'glass',  plate:'orchard', dark:'#25355a', metal:'#ffbd49', light:'#fff7cf', gem:'#22e8cc', cloth:'#e54355' },
  ink:   { crest:'bolts',  strike:'slash', voice:'reed',   plate:'print',   dark:'#1d1329', metal:'#ffa52c', light:'#fff4d3', gem:'#ffdc3e', cloth:'#e33728' },
  pixel: { crest:'antler', strike:'gem',   voice:'musicbox', plate:'grove', dark:'#272048', metal:'#ef9046', light:'#fff0be', gem:'#62f4c9', cloth:'#0c7c79' },
  retro: { crest:'crown',  strike:'cross', voice:'pulse',  plate:'dusk',    dark:'#241a48', metal:'#ffb027', light:'#fff0c1', gem:'#7dfaff', cloth:'#5f4cba' },
  badlands: { crest:'spurs', strike:'shard', voice:'twang', plate:'canyon', dark:'#261831', metal:'#f69132', light:'#fff5cf', gem:'#54efed', cloth:'#db3d22' },
};
export const artSet = drawing => Object.hasOwn(ART_SETS,drawing) ? ART_SETS[drawing] : null;
