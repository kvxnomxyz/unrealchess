import {getMode,position,boardView,legalMoves,applyMove,chooseBotMove} from './rules.mjs';
import {rankNativeMoves} from './native-review.mjs';
const roleValue={pawn:100,knight:320,bishop:330,rook:500,queen:900,king:0};
export const isPersonality=id=>!!getMode(id)?.personality;
// Uniform integer; rejection avoids modulo bias, including for Guessyfish's 10,000 choices.
export function randomBelow(limit){const bound=0x100000000-(0x100000000%limit);let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=bound);return n%limit;}
export function snapshot(state){if(!state)return null;return {type:state.type,matched:!!state.matched,immortalSquare:state.immortalSquare??null,lastGuess:state.lastGuess??null,guesses:state.guesses??0,lastAction:state.lastAction??null,pendingBlunder:!!state.pendingBlunder};}
function choosePawn(p){return Object.entries(boardView(p)).filter(([,v])=>v.color==='black'&&v.role==='pawn').sort(([a],[b])=>Number(a.slice(1))-Number(b.slice(1))||a.localeCompare(b))[0]?.[0]??null;}
export function planPremove(mode,fen,settings,h,start,state){
 const p=position(mode,fen,settings,state);if(p.turn!=='white')return null;
 const prediction=chooseBotMove(mode,fen,h,settings,state);if(!prediction)return null;
 try{const after=applyMove(mode,fen,prediction,h,start,settings,state);return after.status==='active'?chooseBotMove(mode,after.fen,[...h,after.move],settings,after.botState):null;}catch{return null;}
}
export function readyBotTurn(mode,fen,settings,h,start,state,random=randomBelow){
 if(!state)return null;const p=position(mode,fen,settings,state);if(p.turn!=='black')return state;
 const s={...state,turns:(state.turns??0)+1};
 if(s.type==='gamble')s.pendingBlunder=random(100)<settings.blunderChance;
 if(s.type==='guess'&&!s.matched){
  s.guesses=(s.guesses??0)+1;s.lastGuess=random(10000)+1;
  if(s.lastGuess===settings.guessNumber){s.matched=true;s.immortalSquare=choosePawn(p);s.lastAction='number-guessed';}
 }
 return s;
}
export function initialPersonality(mode,fen,settings,random=randomBelow){
 const type=getMode(mode)?.personality;if(!type)return null;
 let s={type,turns:0,plannedMove:null,planSource:null,guesses:0,lastGuess:null,matched:false,immortalSquare:null,pendingBlunder:false,lastAction:null,initial:null};
 const p=position(mode,fen,settings);
 if(p.turn==='black')s=readyBotTurn(mode,fen,settings,[],fen,s,random);
 else if(type==='premove'){s.plannedMove=planPremove(mode,fen,settings,[],fen,s);s.planSource='native';}
 s.initial=snapshot(s);return s;
}
export function advancePersonality(mode,next,settings,h,start,state,execution=null,random=randomBelow){
 if(!state)return null;let s={...(next.botState??state)};
 if(next.move.color==='black'){s.lastAction=execution??'normal';s.pendingBlunder=false;s.plannedMove=null;s.planSource=null;}
 if(next.status==='active'){
  const p=position(mode,next.fen,settings,s);
  if(p.turn==='black')s=readyBotTurn(mode,next.fen,settings,h,start,s,random);
  else if(s.type==='premove'){s.plannedMove=planPremove(mode,next.fen,settings,h,start,s);s.planSource='native';}
 }
 // Preserve the actual guess event on the preceding human move for history/review.
 return s;
}
export function botTarget(mode,state,settings){return state?.type==='guess'?(state.matched?1200:800):settings?.botEloByColor?.black??settings?.botElo??getMode(mode)?.defaultBotElo??1500;}
export function publicBotState(state,turn){
 if(!state)return null;
 const {initial,plannedMove,planSource,...safe}=state;
 // Ensure the committed premove is not shown until after the human has played.
 return {...safe,initial,premoveQueued:!!plannedMove,plannedMove:turn==='black'?plannedMove:null,planSource:turn==='black'?planSource:null};
}
export function isBlackIntent(p,uci){if(typeof uci!=='string'||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))return false;return boardView(p)[uci.slice(0,2)]?.color==='black';}
// A client engine may supply its actual evaluated move. All choices remain server-legal,
// and a valid precommitted move always takes precedence. These are unrated games.
export function choosePersonality(mode,fen,settings,h,start,state,requested,decision){
 const p=position(mode,fen,settings,state),moves=legalMoves(p);if(!moves.length)return null;
 if(state?.type==='premove'&&state.plannedMove&&moves.includes(state.plannedMove))return {uci:state.plannedMove,action:'premove-hit'};
 if(requested!==undefined){
  if(!moves.includes(requested))throw Error('illegal_move');
  const label=state?.type==='premove'?'premove-miss':state?.type==='gamble'&&state.pendingBlunder?(decision==='gamble-blunder'?'gamble-blunder':'gamble-worst'):state?.type==='brilliant'&&decision==='brilliant'?'brilliant':state?.type==='tricky'&&decision==='tricky'?'tricky':state?.type==='guess'&&state.matched?'upgraded':'normal';
  return {uci:requested,action:label};
 }
 if(state?.type==='gamble'&&state.pendingBlunder){const ranked=rankNativeMoves(mode,fen,settings,h,start,state);return {uci:ranked.at(-1)?.uci??moves[0],action:'gamble-worst'};}
 if(state?.type==='brilliant'||state?.type==='tricky'){
  const ranked=rankNativeMoves(mode,fen,settings,h,start,state),best=ranked[0];
  // Bounded fallback. Browser Stockfish examines all candidate moves more accurately.
  for(const cand of ranked.filter(r=>best.score-r.score<=45).slice(0,6)){
   if(cand.result.status!=='active')continue;
   const after=cand.result.fen,replies=rankNativeMoves(mode,after,settings,[...h,cand.result.move],start,state);
   if(replies.length<1)continue;
   if(state.type==='tricky'&&replies.length>=2&&replies[0].score-replies[1].score>=125)return {uci:cand.uci,action:'tricky'};
   if(state.type==='brilliant'){
    const b=boardView(p),piece=b[cand.uci.slice(0,2)],captured=b[cand.uci.slice(2,4)],reply=replies[0].uci;
    if(piece&&reply.slice(2,4)===cand.uci.slice(2,4)&&(roleValue[piece.role]??0)-(roleValue[captured?.role]??0)>=200&&-replies[0].score>=best.score-45)return {uci:cand.uci,action:'brilliant'};
   }
  }
 }
 return {uci:chooseBotMove(mode,fen,h,settings,state)??moves[0],action:state?.type==='premove'?'premove-miss':state?.type==='guess'&&state.matched?'upgraded':'normal'};
}
