import {position,fenOf,legalMoves,applyMove,boardView,boardMaterial,getMode,effectiveRule,checksGiven} from './rules.mjs';
import {classification,sacrificeAmount} from './review.mjs';
const roleValues={pawn:100,knight:320,bishop:330,rook:500,queen:900,king:0};
const cap=n=>Math.max(-30000,Math.min(30000,Math.round(n)));
function heuristic(mode,p,color,h,settings){
 const m=getMode(mode),rule=effectiveRule(mode,settings),other=m.colors.filter(c=>c!==color&&(!p.four||p.alive.includes(c)));
 if(p.four&&!p.alive.includes(color))return -25000;
 const board=boardView(p);let values=Object.fromEntries(m.colors.map(c=>[c,0]));
 for(const [sq,x] of Object.entries(board)){
  let n=roleValues[x.role]||0;const file=sq.charCodeAt(0)-97,rank=Number(sq.slice(1))-1,size=p.four?14:8;
  const center=(size-1)/2;
  if(x.role!=='king')n+=Math.max(0,center-Math.abs(file-center))*3+Math.max(0,center-Math.abs(rank-center))*3;
  if(x.role==='pawn'){const advance=p.four?({red:rank,blue:file,yellow:13-rank,green:13-file})[x.color]:x.color==='white'?rank:7-rank;n+=advance*5;}
  if(x.role==='king'&&(p.rules==='kingofthehill'||rule.centerWins))n+=(2*center-Math.abs(file-center)-Math.abs(rank-center))*35;
  if(x.role==='king'&&p.rules==='racingkings')n+=rank*65;
  values[x.color]+=n;
 }
 const checks=checksGiven(h);if(rule.checksToWin||p.rules==='3check')for(const c of ['white','black'])values[c]+=checks[c]*180;
 const enemy=other.length?other.reduce((sum,c)=>sum+values[c],0)/other.length:0;
 const diff=values[color]-enemy;
 return cap(p.rules==='antichess'?-diff:diff);
}
export function rankNativeMoves(mode,fen,settings,h,start,state){
 const p=position(mode,fen,settings,state),color=p.turn;const results=[];
 for(const uci of legalMoves(p)){
  const r=applyMove(mode,fen,uci,h,start,settings,state);
  const score=r.status==='finished'?r.winner===color?30000:r.winner?-30000:0:heuristic(mode,position(mode,r.fen,settings,r.botState),color,[...h,r.move],settings);
  results.push({uci,score,mate:r.reason==='checkmate'&&r.winner===color?1:null,result:r});
 }
 results.sort((a,b)=>b.score-a.score||a.uci.localeCompare(b.uci));return results;
}
export async function reviewNative(game,{onProgress=()=>{},signal}={}){
 if(game.status!=='finished'||!game.history?.length)throw Error('Review only completed games.');
 const rows=[],history=[],settings=game.settings;
 let fen=game.startFen,cache=null,state=game.botState?.initial??null;
 for(let index=0;index<game.history.length;index++){
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');const actual=game.history[index];
  if(actual.uci==='timeout'){rows.push({index,uci:'timeout'});history.push(actual);fen=actual.fen;cache=null;onProgress({completed:index+1,total:game.history.length});continue;}
  const ranked=cache??rankNativeMoves(game.mode,fen,settings,history,game.startFen,state),best=ranked[0],played=ranked.find(x=>x.uci===actual.uci);
  if(!best||!played)throw Error('Recorded move cannot be replayed at '+(index+1));
  const next=played.result;
  state=actual.botStateAfter??next.botState??state;const following=next.status==='finished'?[]:rankNativeMoves(game.mode,actual.fen,settings,[...history,actual],game.startFen,state);
  const gap=(x)=>x.length>=2?Math.max(0,x[0].score-x[1].score):null;
  const row={index,uci:actual.uci,bestMove:best.uci,bestCp:best.score,playedCp:played.score,bestMate:best.mate,playedMate:played.mate,bestGapCp:gap(ranked),replyGapCp:gap(following),replyMove:following[0]?.uci??null,sacrificeCp:sacrificeAmount(fen,actual.uci,following[0]?.uci),forced:ranked.length===1};
  row.classification=classification(row,index===game.history.length-1&&game.reason==='checkmate'&&game.winner===actual.color);
  rows.push(row);history.push(actual);fen=actual.fen;cache=following.length?following:null;onProgress({completed:index+1,total:game.history.length,move:row});
  // Yield between plies, so a worker can stop immediately when terminated.
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 return {engine:'unreal-native',depth:1,revision:game.revision,moves:rows};
}
