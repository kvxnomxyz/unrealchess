// UnrealChess's own transparent classifications. Not an official Chess.com or Lichess score.
export const REVIEW_ENGINES=['stockfish-17.1-lite','unreal-native'];
export const CLASSIFICATIONS=['checkmate','forced','brilliant','tricky','great','best','excellent','good','inaccuracy','mistake','blunder','event'];
export function classification(row,terminal=false){
 if(row.uci==='timeout')return 'event';
 if(terminal)return 'checkmate';
 if(row.forced)return 'forced';
 const loss=Math.max(0,row.bestCp-row.playedCp);
 if(loss<=45&&row.playedCp>=-100&&(row.sacrificeCp??0)>=200)return 'brilliant';
 if(loss<=45&&row.replyGapCp!==null&&row.replyGapCp>=125)return 'tricky';
 if(loss<=20&&row.bestGapCp!==null&&row.bestGapCp>=150)return 'great';
 if(loss<=10)return 'best';
 if(loss<=35)return 'excellent';
 if(loss<=80)return 'good';
 if(loss<=160)return 'inaccuracy';
 if(loss<=300)return 'mistake';
 return 'blunder';
}
// Sound recapturable non-pawn material sacrifice. An approximate engine label,
// not a claim to reimplement any chess website's proprietary classifications.
export function sacrificeAmount(fen,playedMove,replyMove){
 if(typeof fen!=='string'||fen.startsWith('4pc:')||typeof playedMove!=='string'||typeof replyMove!=='string'||playedMove.length<4||replyMove.slice(2,4)!==playedMove.slice(2,4))return 0;
 const squares={},files='abcdefgh',rows=fen.split(' ')[0].split('[')[0].split('/');
 if(rows.length!==8)return 0;
 for(let r=0;r<8;r++){let x=0;for(const c of rows[r]){if(/[1-8]/.test(c))x+=Number(c);else if(/[prnbqk]/i.test(c)){squares[files[x]+(8-r)]=c.toLowerCase();x++;}else if(c!=='~')return 0;}}
 const v={p:100,n:320,b:330,r:500,q:900,k:0},from=squares[playedMove.slice(0,2)],captured=squares[playedMove.slice(2,4)];
 return Math.max(0,(v[from]??0)-(v[captured]??0));
}
const cps=v=>Number.isInteger(v)&&Math.abs(v)<=30000;
const gap=v=>v===null||(Number.isInteger(v)&&v>=0&&v<=60000);
const mate=v=>v===null||(Number.isInteger(v)&&v!==0&&Math.abs(v)<=1000);
const validMove=v=>typeof v==='string'&&(/^[a-h][1-8][a-h][1-8][qrbnk]?$/.test(v)||/^[PNBRQ]@[a-h][1-8]$/.test(v)||/^[a-n](?:1[0-4]|[1-9])-[a-n](?:1[0-4]|[1-9])[qrbn]?$/.test(v));
export function summarizeReview(moves){
 const counts={},byColor={};
 for(const m of moves){
  counts[m.classification]=(counts[m.classification]||0)+1;
  if(m.classification==='event')continue;
  const color=m.color,a=byColor[color]??={moves:0,totalLossCp:0,accuracySum:0,tricky:0};
  const loss=m.lossCp;a.moves++;a.totalLossCp+=loss;a.accuracySum+=Math.exp(-loss/240)*100;if(m.classification==='tricky')a.tricky++;
 }
 return {counts,byColor:Object.fromEntries(Object.entries(byColor).map(([c,a])=>[c,{moves:a.moves,averageLossCp:Math.round(a.totalLossCp/a.moves),qualityScore:Math.round(a.accuracySum/a.moves*10)/10,tricky:a.tricky}]))};
}
export function normalizeReview(game,input){
 if(!input||!REVIEW_ENGINES.includes(input.engine)||!Number.isInteger(input.depth)||input.depth<1||input.depth>25||!Array.isArray(input.moves))throw Error('Review must specify supported engine, depth and all moves.');
 // The native reviewer is a bounded 1-ply variant engine; it must not claim deep Stockfish analysis.
 if(input.engine==='stockfish-17.1-lite'&&(input.depth<6||input.depth>18))throw Error('Stockfish depth must be 6–18.');
 if(input.engine==='unreal-native'&&input.depth!==1)throw Error('Incorrect native engine depth.');
 const h=Array.isArray(game.history)?game.history:JSON.parse(game.history);
 if(h.length===0||input.moves.length!==h.length||h.length>600)throw Error('Review must cover every recorded move.');
 const entries=h.map((actual,i)=>{
  const m=input.moves[i];if(!m||m.index!==i||m.uci!==actual.uci)throw Error('Review move mismatch.');
  if(actual.uci==='timeout')return {index:i,uci:actual.uci,san:actual.san,color:actual.color,classification:'event'};
  if(!validMove(m.bestMove)||!cps(m.bestCp)||!cps(m.playedCp)||!gap(m.replyGapCp)||!gap(m.bestGapCp)||!mate(m.bestMate??null)||!mate(m.playedMate??null)||typeof m.forced!=='boolean')throw Error('Invalid evaluation at move '+(i+1));
  if(m.replyMove!==undefined&&m.replyMove!==null&&!validMove(m.replyMove))throw Error('Invalid reply move.');
  const beforeFen=i===0?(game.startFen??game.start_fen):h[i-1].fen;
  const sacrificeCp=sacrificeAmount(beforeFen,actual.uci,m.replyMove);
  const row={index:i,uci:actual.uci,san:actual.san,color:actual.color,bestMove:m.bestMove,bestCp:m.bestCp,playedCp:m.playedCp,bestMate:m.bestMate??null,playedMate:m.playedMate??null,bestGapCp:m.bestGapCp,replyGapCp:m.replyGapCp,replyMove:m.replyMove??null,sacrificeCp,forced:m.forced,lossCp:Math.max(0,m.bestCp-m.playedCp)};
  row.classification=classification(row,i===h.length-1&&game.reason==='checkmate'&&game.winner===actual.color);
  return row;
 });
 return {engine:input.engine,depth:input.depth,source:'client-engine',moves:entries,summary:summarizeReview(entries)};
}
