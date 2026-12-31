// Rating maths for matchmaking and placement. Pure functions; the Worker owns all storage.
export const PLACEMENT_ELO=[300,550,900];
export const RATED_CLOCKS={'3+2':[180,2],'10+0':[600,0],'15+10':[900,10]};
// Regular ELO covers Classic Chess; Mod ELO covers every other two-player mode.
export const poolOf=mode=>mode==='standard'?'regular':'mod';
export const ANY_MOD='mod';
export const RATING_FLOOR=100,PLACEMENT_CAP=1600;
export const FIRST_MOVE_MS=30000;
export const expectedScore=(own,other)=>1/(1+10**((other-own)/400));
// New ratings move fast, settled ones slowly.
export const kFactor=games=>games<10?64:games<30?32:20;
export function ratingChange(own,other,score,games){
 const next=Math.max(RATING_FLOOR,Math.round(own+kFactor(games)*(score-expectedScore(own,other))));
 return next-own;
}
// How far from your own rating the search looks. Null means any rating.
export function searchRange(waitedMs){const s=Math.max(0,waitedMs)/1000;return s>=90?null:Math.min(600,Math.round(100+s*10));}
const CLAMP=1000,clamp=v=>Math.max(-CLAMP,Math.min(CLAMP,v));
// Average loss over moves that had a real choice. Moves in an already decided position say little.
export function placementLoss(review,color='white'){
 let moves=0,total=0;
 for(const m of review?.moves??[]){
  if(m.color!==color||m.classification==='event'||m.forced)continue;
  const best=clamp(m.bestCp),played=clamp(m.playedCp);
  if(best===-CLAMP||(best===CLAMP&&played===CLAMP))continue;
  moves++;total+=Math.max(0,best-played);
 }
 return {moves,averageLoss:moves?Math.round(total/moves*10)/10:null};
}
// Fitted to simulated placements by bots of known strength. Beating weak bots makes moves look clean,
// so the usual accuracy-to-Elo curves come out hundreds of points too high here.
export const lossToElo=loss=>Math.max(RATING_FLOOR,1480-6*loss);
// Move quality gives the estimate; the three results then pull it up or down (Bayes on a rating grid).
export function placementRating(games){
 const moves=games.reduce((n,g)=>n+g.moves,0),loss=moves?games.reduce((n,g)=>n+(g.averageLoss??0)*g.moves,0)/moves:0;
 // Very short games barely count: ten imaginary moves at 600 steady the estimate.
 const quality=(moves*(moves?lossToElo(loss):0)+10*600)/(moves+10);
 let sum=0,weight=0;
 for(let r=RATING_FLOOR;r<=2800;r+=10){
  let w=Math.exp(-((r-quality)**2)/(2*250**2));
  for(const g of games){const p=expectedScore(r,g.elo);w*=g.score===1?p:g.score===0?1-p:Math.sqrt(p*(1-p));}
  sum+=r*w;weight+=w;
 }
 const raw=weight?sum/weight:quality;
 return {rating:Math.max(RATING_FLOOR,Math.min(PLACEMENT_CAP,Math.round(raw))),quality:Math.round(quality),averageLoss:moves?Math.round(loss):null,moves};
}
