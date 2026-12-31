// Browser Stockfish personality policies. Submit via /bot, not /move.
// Actual UCI-Elo targets are approximate, especially below Stockfish's supported range.
import {createUciEngine,workerTransport} from './engine.mjs';
import {sacrificeAmount} from './classify.mjs';
const gap=lines=>lines.length>=2?Math.max(0,lines[0].cp-lines[1].cp):null;
const movesOf=game=>game.history.map(m=>m.uci);
const compatible=game=>game.boardSize===8&&!game.settings?.mandatoryCapture&&game.settings?.pawnDoubleStep!==false&&game.settings?.allowEnPassant!==false&&(!game.settings?.promotion||game.settings.promotion==='any')&&(!game.settings?.winCondition||game.settings.winCondition==='checkmate');
async function limitedMove(engine,game,depth,legal,history=movesOf(game)){
 const target=game.botTargets?.black??game.targetElo??2000;
 if(target<=5||(target<1320&&Math.random()>(target-5)/1315))return legal[Math.floor(Math.random()*legal.length)];
 await engine.strength(target);
 const list=await engine.search(game.startFen,history,{depth,multiPV:1,only:legal});
 return list[0]?.uci??legal[0];
}
export async function pickPersonalityMove(game,{signal,depth=8,transportFactory=()=>workerTransport()}={}){
 if(!game.personality||!game.isBotTurn||game.status!=='active')throw Error('Not a personality bot turn.');
 const legal=game.legalMoves;
 if(!legal.length)throw Error('No legal moves.');
 const type=game.personality,state=game.botState;
 if(type==='premove'&&state?.plannedMove&&legal.includes(state.plannedMove))return {uci:state.plannedMove,decision:'premove-hit'};
 // Immortal pawn rule and non-orthodox custom rules are handled by the actual variant engine.
 if(!compatible(game)||(type==='guess'&&state?.matched))return {};
 const engine=createUciEngine(transportFactory(),signal),history=movesOf(game);
 try{
  await engine.init(false);
  if(type==='gamble'&&state?.pendingBlunder){
   await engine.strength(null);
   const options=await engine.search(game.startFen,history,{multiPV:legal.length,depth,only:legal});
   if(!options.length)return {};
   const sorted=[...options].sort((a,b)=>a.cp-b.cp),worst=sorted[0],best=sorted.at(-1),loss=Math.max(0,best.cp-worst.cp);
   return {uci:worst.uci,decision:loss>=300?'gamble-blunder':'gamble-worst',lossCp:loss};
  }
  if(type==='brilliant'||type==='tricky'){
   await engine.strength(null);
   const root=await engine.search(game.startFen,history,{multiPV:legal.length,depth,only:legal});
   const best=root[0];if(!best)return {};
   // Search every sound candidate identified at this depth. There is no perfect oracle:
   // this deliberately defines "can" as the candidates detected by the configured engine search.
   for(const candidate of root.filter(x=>best.cp-x.cp<=45)){
    if(type==='brilliant'){
     const piece=game.board[candidate.uci.slice(0,2)],captured=game.board[candidate.uci.slice(2,4)];
     // A genuine material sacrifice only comes from a non-pawn, non-king piece.
     if(!piece||piece.role==='pawn'||piece.role==='king'||piece.role===captured?.role)continue;
    }
    const replies=await engine.search(game.startFen,[...history,candidate.uci],{depth,multiPV:2});
    if(!replies.length||-replies[0].cp<best.cp-100)continue;
    if(type==='brilliant'&&candidate.cp>=-100&&sacrificeAmount(game.fen,candidate.uci,replies[0].uci)>=200)return {uci:candidate.uci,decision:'brilliant'};
    if(type==='tricky'&&(gap(replies)??0)>=125)return {uci:candidate.uci,decision:'tricky'};
   }
  }
  return {uci:await limitedMove(engine,game,depth,legal),decision:'normal'};
 }finally{engine.close();}
}
export async function planPersonalityPremove(game,{signal,depth=8,transportFactory=()=>workerTransport()}={}){
 if(game.personality!=='premove'||!game.humanCanMove||game.turn!=='white'||!compatible(game))return null;
 const engine=createUciEngine(transportFactory(),signal),history=movesOf(game);
 try{
  await engine.init(false);
  const prediction=(await engine.search(game.startFen,history,{depth,multiPV:1,only:game.legalMoves}))[0];
  if(!prediction)return null;
  await engine.strength(game.botTargets?.black??2000);
  const planned=(await engine.search(game.startFen,[...history,prediction.uci],{depth,multiPV:1}))[0];
  return planned?.uci??null;
 }finally{engine.close();}
}
export async function stepPersonality(api,game,options={}){
 const choice=await pickPersonalityMove(game,options);
 return api('/v1/games/'+game.id+'/bot','POST',{revision:game.revision,...choice});
}
