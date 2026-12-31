import {defaultPosition,setupPosition} from 'chessops/variant';
import {parseFen,makeFen} from 'chessops/fen';
import {makeUci,parseUci,makeSquare,kingCastlesTo} from 'chessops/util';
import {castlingSide,normalizeMove} from 'chessops/chess';
import {makeSanAndPlay} from 'chessops/san';
import {botStrength} from './settings.mjs';
import {COLORS,FOUR_MASK,fourRead,fourFen,fourMoves,fourCheck,fourApply,fourMaterial,fourBot,fourTimeout} from './fourplayer.mjs';

const preset=(black,white,castles='-')=>black+'/pppppppp/8/8/8/8/PPPPPPPP/'+white+' w '+castles+' - 0 1';
const mode=(id,name,description,options={})=>Object.freeze({id,name,description,rules:'chess',human:true,solo:true,bots:true,engine:'unreal-bot',boardSize:8,colors:['white','black'],...options});
export const MODES=Object.freeze([
 mode('standard','Classic Chess','Original chess rules.',{engine:'stockfish'}),
 mode('materialfish','Materialfish','Bot target is its remaining material × 100; lone king is 5.',{human:false,bots:false,engine:'stockfish'}),
 mode('reversefish','Reversefish','Bot starts at 5 and strengthens as it loses material, up to 3900.',{human:false,bots:false,engine:'stockfish'}),
 mode('brilliantfish','Brilliantfish','2000 target. Prefer a sound material sacrifice whenever the engine finds one.',{human:false,bots:false,engine:'stockfish',personality:'brilliant',defaultBotElo:2000}),
 mode('premovefish','Premovefish','2000 target. Commits a move before you move; if impossible, it queues a fallback.',{human:false,bots:false,engine:'stockfish',personality:'premove',defaultBotElo:2000}),
 mode('trickyfish','Trickyfish','2000 target. Prefer a sound move with a difficult defensive answer.',{human:false,bots:false,engine:'stockfish',personality:'tricky',defaultBotElo:2000}),
 mode('gamblefish','Gamblefish','1650 target. Each bot turn has a configurable chance to deliberately choose the worst legal engine move.',{human:false,bots:false,engine:'stockfish',personality:'gamble',defaultBotElo:1650}),
 mode('guessyfish','Guessyfish','800 target. Guesses your number each turn; exact match upgrades to 1200 and enchants a pawn.',{human:false,bots:false,engine:'unreal-bot',personality:'guess',defaultBotElo:800}),
 mode('atomic','Atomic','Captures explode nearby pieces.',{rules:'atomic'}),
 mode('antichess','Antichess','Lose all your pieces; captures are mandatory.',{rules:'antichess'}),
 mode('crazyhouse','Crazyhouse','Captured pieces can be dropped back onto the board.',{rules:'crazyhouse'}),
 mode('king-of-the-hill','King of the Hill','Reach the center with your king.',{rules:'kingofthehill'}),
 mode('three-check','Three Check','Deliver three checks to win.',{rules:'3check'}),
 mode('horde','Horde','A pawn army battles a standard army.',{rules:'horde'}),
 mode('racing-kings','Racing Kings','Race your king to the final rank without giving check.',{rules:'racingkings'}),
 mode('chess960','Chess960','Fischer random: mirrored randomized back ranks; bishops on opposite colors and king between rooks.',{engine:'stockfish',uciChess960:true}),
 mode('four-player','4 Player Chess','14×14 cross-board free-for-all; last surviving army wins. Checkmate or stalemate removes that army. No castling or en passant.',{rules:'four-player',human:false,boardSize:14,colors:COLORS}),
 // Twenty additional playable presets and rule variations.
 mode('no-castling','No Castling','Standard chess with castling disabled.',{noCastle:true,engine:'stockfish'}),
 mode('no-en-passant','No En Passant','En passant is forbidden; all other standard rules apply.',{noEp:true}),
 mode('single-step','Single-Step Pawns','Pawns may advance only one square, even on their original rank.',{singleStep:true,noEp:true}),
 mode('must-capture','Mandatory Capture','If a legal capture exists, you must choose one; royal kings and checkmate still apply.',{mustCapture:true}),
 mode('one-check','First Check','The first player to give check wins.',{checksToWin:1}),
 mode('five-check','Five Check','Give five checks to the opposing king to win, or checkmate normally.',{checksToWin:5}),
 mode('first-blood','First Blood','The first player to capture an enemy piece wins.',{captureWins:true}),
 mode('queen-hunt','Queen Hunt','Capture an enemy queen or checkmate to win.',{queenWins:true}),
 mode('promotion-race','Promotion Race','Promote a pawn before your opponent, or checkmate to win.',{promotionWins:true}),
 mode('knight-promotion','Knight Promotion','Pawns can promote only to knights.',{onlyPromotion:'knight'}),
 mode('queen-promotion','Queen Promotion','Pawns can promote only to queens.',{onlyPromotion:'queen'}),
 mode('knight-army','Knight Army','Every non-king back-rank piece starts as a knight.',{start:preset('nnnnknnn','NNNNKNNN')}),
 mode('bishop-army','Bishop Army','Every non-king back-rank piece starts as a bishop.',{start:preset('bbbbkbbb','BBBBKBBB')}),
 mode('rook-army','Rook Army','Every non-king back-rank piece starts as a rook.',{start:preset('rrrrkrrr','RRRRKRRR')}),
 mode('queenless','Queenless Chess','Both players begin without queens.',{start:preset('rnb1kbnr','RNB1KBNR','KQkq'),engine:'stockfish'}),
 mode('pawn-endgame','Pawns & Kings','Each army consists of a king and eight pawns; promotion and checkmate decide the game.',{start:preset('4k3','4K3'),engine:'stockfish'}),
 mode('knight-odds','Knight Odds','White starts without the b1 knight.',{start:preset('rnbqkbnr','r1bqkbnr'.toUpperCase(),'KQkq'),engine:'stockfish'}),
 mode('rook-odds','Rook Odds','White starts without the a1 rook.',{start:preset('rnbqkbnr','1NBQKBNR','Kkq'),engine:'stockfish'}),
 mode('queen-odds','Queen Odds','White starts without its queen; Black has a full army.',{start:preset('rnbqkbnr','RNB1KBNR','KQkq'),engine:'stockfish'}),
 mode('dunsany','Dunsany Pawn Army','Dunsany-inspired: 32 white pawns face Black’s regular army, with Black moving first. Horde victory rules.',{rules:'horde',start:'rnbqkbnr/pppppppp/8/8/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP b kq - 0 1'})
]);
const weights={pawn:1,knight:3,bishop:3,rook:5,queen:9,king:0};
export const getMode=id=>MODES.find(m=>m.id===id);
export function chess960Fen(index){
 if(index===undefined)index=Math.floor(Math.random()*960);
 if(!Number.isInteger(index)||index<0||index>=960)throw Error('invalid_960_index');
 let n=index;const rank=Array(8).fill(null),free=()=>rank.map((x,i)=>x===null?i:-1).filter(i=>i>=0);
 rank[(n%4)*2+1]='B';n=Math.floor(n/4);rank[(n%4)*2]='B';n=Math.floor(n/4);
 rank[free()[n%6]]='Q';n=Math.floor(n/6);
 const spaces=free(),pairs=[];for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)pairs.push([i,j]);
 const [i,j]=pairs[n];rank[spaces[i]]=rank[spaces[j]]='N';const remaining=free();rank[remaining[0]]='R';rank[remaining[1]]='K';rank[remaining[2]]='R';
 const files='ABCDEFGH',rights=files[remaining[2]]+files[remaining[0]],white=rank.join('');
 return preset(white.toLowerCase(),white,rights+rights.toLowerCase());
}
export function effectiveRule(mode,settings){
 const m=getMode(mode);if(!settings)return m;
 if(m.rules==='3check'&&settings.checksToWin!==undefined&&settings.checksToWin!==3)return {...m,rules:'chess',checksToWin:settings.checksToWin};
 if(m.rules!=='chess')return m;
 const win=settings.winCondition;
 return {...m,
 noCastle:settings.allowCastling!==undefined?!settings.allowCastling:m.noCastle,
 noEp:settings.allowEnPassant!==undefined?!settings.allowEnPassant:m.noEp,
 singleStep:settings.pawnDoubleStep!==undefined?!settings.pawnDoubleStep:m.singleStep,
 mustCapture:settings.mandatoryCapture??m.mustCapture,
 onlyPromotion:settings.promotion===undefined?m.onlyPromotion:settings.promotion==='any'?null:settings.promotion,
 checksToWin:win===undefined?m.checksToWin:win==='checks'?settings.checksToWin:0,
 captureWins:win===undefined?m.captureWins:win==='first-capture',
 queenWins:win===undefined?m.queenWins:win==='queen-capture',
 promotionWins:win===undefined?m.promotionWins:win==='first-promotion',
 centerWins:win==='king-center'};
}
export function position(id,fen,settings,state){
 const m=getMode(id);if(!m)throw Error('unknown_mode');if(m.rules==='four-player')return fourRead(fen,settings);
 const effective=effectiveRule(id,settings);
 const start=fen??(id==='chess960'?chess960Fen(settings?.chess960Index??undefined):m.start??null);
 const p=start?setupPosition(effective.rules,parseFen(start).unwrap()).unwrap():defaultPosition(effective.rules);
 if(effective.noCastle){p.castles.discardColor('white');p.castles.discardColor('black');}
 if(effective.noEp)p.epSquare=undefined;
 p.unrealMode=id;p.unrealSettings=settings;p.unrealState=state;return p;
}
export function fenOf(p){return p.four?fourFen(p):makeFen(p.toSetup());}
export function boardMaterial(p,color){if(p.four)return fourMaterial(p,color);let sum=0;for(const sq of p.board[color])sum+=weights[p.board.get(sq).role];return sum;}
export function targetElo(points,mode='materialfish',settings){
 const min=settings?.minimumElo??5,max=settings?.maximumElo??(mode==='reversefish'?3900:Infinity),multiplier=settings?.materialMultiplier??100;
 if(mode==='reversefish')return Math.max(min,Math.min(max,((settings?.startingMaterial??39)-points)*multiplier));
 return points===0?min:Math.max(min,Math.min(max,points*multiplier));
}
export function strengthTarget(mode,p,bot='black'){return ['materialfish','reversefish'].includes(mode)?targetElo(boardMaterial(p,bot),mode,p.unrealSettings):null}
function externalMove(p,m){const side=castlingSide(p,m);return side&&!getMode(p.unrealMode)?.uciChess960?makeUci({...m,to:kingCastlesTo(p.turn,side)}):makeUci(m)}
function capturedSquare(p,m){if(m.from===undefined)return null;const t=p.board.get(m.to),piece=p.board.get(m.from);if(t&&t.color!==p.turn)return makeSquare(m.to);if(piece?.role==='pawn'&&p.epSquare===m.to&&m.from%8!==m.to%8&&!t)return makeSquare(m.to+(p.turn==='white'?-8:8));return null;}
function captureRole(p,m){if(m.from===undefined)return null;const t=p.board.get(m.to),piece=p.board.get(m.from);if(t&&t.color!==p.turn)return t.role;if(piece?.role==='pawn'&&p.epSquare===m.to&&m.from%8!==m.to%8&&!t)return 'pawn';return null;}
export function legalMoves(p){
 if(p.four)return fourMoves(p);
 if(isEnded(p))return [];const rule=effectiveRule(p.unrealMode,p.unrealSettings),ctx=p.ctx(),out=new Set(),captures=new Set();
 for(const [from,dests] of p.allDests(ctx)){for(const to of dests){const role=p.board.getRole(from);if(rule?.singleStep&&role==='pawn'&&Math.abs(to-from)===16)continue;const promote=role==='pawn'&&(to<8||to>=56);
  for(const promotion of promote?(p.unrealState?.immortalSquare===makeSquare(from)?['rook','bishop','knight']:rule?.onlyPromotion?[rule.onlyPromotion]:['queen','rook','bishop','knight',...(p.rules==='antichess'?['king']:[])]):[undefined]){
   const m={from,to,...(promotion?{promotion}:{})};if(p.unrealState?.immortalSquare&&capturedSquare(p,m)===p.unrealState.immortalSquare)continue;
   if(p.isLegal(m,ctx)){const u=externalMove(p,m);out.add(u);if(captureRole(p,m))captures.add(u);}
  }
 }}
 if(p.pockets){for(const role of ['pawn','knight','bishop','rook','queen'])if(p.pockets[p.turn][role]>0)for(const to of p.dropDests(ctx)){const m={role,to};if(p.isLegal(m,ctx))out.add(makeUci(m));}}
 return [...(rule?.mustCapture&&captures.size?captures:out)];
}
export function boardView(p){if(p.four)return p.board;const board={};for(const sq of p.board.occupied){const piece=p.board.get(sq);board[makeSquare(sq)]={color:piece.color,role:piece.role,promoted:!!piece.promoted,...(p.unrealState?.immortalSquare===makeSquare(sq)&&piece.role==='pawn'?{immortal:true}:{})};}return board}
export function positionKey(fen){return fen.split(' ').slice(0,-2).join(' ')}
export function isEnded(p){
 if(p.four)return p.alive.length<=1;
 const m=effectiveRule(p.unrealMode,p.unrealSettings);
 if(m?.centerWins&&['white','black'].some(c=>[27,28,35,36].includes(p.board.kingOf(c))))return true;
 if(m?.checksToWin||m?.captureWins||m?.centerWins)return p.isCheckmate()||p.isStalemate()||p.board.occupied.size()===2;
 return p.isEnd();
}
export function isChecked(p){return p.four?fourCheck(p):p.isCheck();}
export function occupiedCount(p){return p.four?Object.keys(p.board).length:p.board.occupied.size();}
export function checksGiven(history){const result={white:0,black:0};for(const m of history)if(m.check&&m.color in result)result[m.color]++;return result;}
export function boardInfo(p){return p.four?{boardSize:14,validSquares:FOUR_MASK,alive:[...p.alive],eliminated:[...p.eliminated]}:{boardSize:8,validSquares:null,alive:['white','black'],eliminated:[]};}
export function applyMove(mode,fen,uci,history=[],startFen=fen,settings,state){
 const p=position(mode,fen,settings,state);if(p.four)return fourApply(p,uci);
 const move=parseUci(uci),rule=effectiveRule(mode,settings);
 if(!move||isEnded(p)||!legalMoves(p).includes(uci))throw Error('illegal_move');
 const normalized=normalizeMove(p,move),canonical=externalMove(p,normalized),side=p.turn,capture=captureRole(p,normalized);
 const san=makeSanAndPlay(p,normalized);
 if(state?.immortalSquare&&normalized.from!==undefined&&makeSquare(normalized.from)===state.immortalSquare){
  p.unrealState={...state,immortalSquare:normalized.promotion?null:makeSquare(normalized.to)};
 }
 if(rule.noEp)p.epSquare=undefined;
 const next=fenOf(p),check=p.isCheck();let outcome=p.outcome();if((rule.checksToWin||rule.captureWins||rule.centerWins)&&!isEnded(p))outcome=undefined;let reason=outcome?(p.isCheckmate()?'checkmate':p.isStalemate()?'stalemate':p.isVariantEnd()?'variant_win':'insufficient_material'):null;
 if((rule.centerWins&&[27,28,35,36].includes(p.board.kingOf(side)))||(rule.captureWins&&capture)||(rule.queenWins&&capture==='queen')||(rule.promotionWins&&move.promotion)||(rule.checksToWin&&check&&checksGiven(history)[side]+1>=rule.checksToWin)){
  outcome={winner:side};reason=rule.centerWins?'king_center':rule.captureWins?'first_capture':rule.queenWins?'queen_captured':rule.promotionWins?'first_promotion':'check_limit';
 }
 if(!outcome&&!legalMoves(p).length){outcome={winner:check?side:undefined};reason=check?'checkmate':'stalemate';}
 const key=positionKey(next);
 if(!outcome&&p.halfmoves>=100&&!['antichess','horde','racingkings','crazyhouse'].includes(p.rules)){outcome={winner:undefined};reason='fifty_move'}
 // Check-count modes have extra state in their move history, so a repeated board is
 // not the same position if the number of delivered checks has changed.
 if(!outcome){
  let repetitions=0;
  if(rule.checksToWin){
   const counts=checksGiven(history);if(check)counts[side]++;
   const seen={white:0,black:0};const states=[{fen:startFen},...history,{fen:next,check,color:side}];
   for(const state of states){if(state.check)seen[state.color]++;if(positionKey(state.fen)===key&&seen.white===counts.white&&seen.black===counts.black)repetitions++;}
  }else if(mode==='guessyfish'){
   const signature=(f,b)=>positionKey(f)+'|'+(b?.immortalSquare??'-')+'|'+!!b?.matched;
   const sig=signature(next,p.unrealState),initial=state?.initial??null;
   repetitions=[{fen:startFen,botStateAfter:initial},...history,{fen:next,botStateAfter:p.unrealState}].filter(x=>signature(x.fen,x.botStateAfter)===sig).length;
  }else repetitions=[startFen,...history.map(m=>m.fen),next].filter(f=>positionKey(f)===key).length;
  if(repetitions>=3){outcome={winner:undefined};reason='threefold_repetition'}
 }
 return {fen:next,move:{uci:canonical,san,color:side,fen:next,check,capture},winner:outcome?.winner??null,reason,status:outcome?'finished':'active',botState:p.unrealState};
}
// Lightweight native bots for variants and fallback play. Not Stockfish and not Elo-rated.
export function chooseBotMove(mode,fen,history=[],settings,state){
 const p=position(mode,fen,settings,state);if(p.four)return fourBot(p);const rule=effectiveRule(mode,settings),moves=legalMoves(p),side=p.turn,other=side==='white'?'black':'white';
 if(!moves.length)return null;
 const target=strengthTarget(mode,p,side)??(state?.type==='guess'?(state.matched?1200:800):(settings?botStrength(settings,side):null));
 if(target!==null&&target<=5)return moves[Math.floor(Math.random()*moves.length)];
 if(target!==null&&target<1320&&Math.random()>(target-5)/1315)return moves[Math.floor(Math.random()*moves.length)];
 let best=null,high=-Infinity;
 for(const uci of moves){
  const m=normalizeMove(p,parseUci(uci)),capture=captureRole(p,m),q=p.clone();
  q.play(m);const check=q.isCheck();
  let score=(boardMaterial(q,side)-boardMaterial(q,other)-(boardMaterial(p,side)-boardMaterial(p,other)))*10;
  if(p.rules==='antichess')score=-score;
  if(rule.centerWins&&[27,28,35,36].includes(q.board.kingOf(side))||rule.captureWins&&capture||rule.queenWins&&capture==='queen'||rule.promotionWins&&m.promotion||rule.checksToWin&&check&&checksGiven(history)[side]+1>=rule.checksToWin)score+=10000;
  if(q.isVariantEnd()||q.isCheckmate()){const winner=q.outcome()?.winner;score+=winner===side?10000:winner===other?-10000:0;}
  if(check)score+=p.rules==='3check'?15:2;
  if(m.from!==undefined&&p.rules!=='antichess'){
   const piece=q.board.get(m.to),king=q.board.kingOf(side);
   if(piece?.color===side&&piece.role!=='king'&&q.kingAttackers(m.to,other,q.board.occupied).nonEmpty())score-=weights[piece.role]*6;
   if(p.rules==='kingofthehill'&&king!==undefined)score+=(7-Math.abs(king%8-3.5)-Math.abs(Math.floor(king/8)-3.5))*2;
   if(p.rules==='racingkings'&&king!==undefined)score+=Math.floor(king/8)*4;
   if(!p.isCheck()&&m.from!==undefined)score+=(3.5-Math.abs(m.to%8-3.5)+3.5-Math.abs(Math.floor(m.to/8)-3.5))*0.2;
  }
  score+=Math.random()*1.8;if(score>high){high=score;best=uci;}
 }
 return best;
}

export function timeoutFour(fen,settings){return fourTimeout(fourRead(fen,settings));}
