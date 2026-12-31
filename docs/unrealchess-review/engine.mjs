// UnrealChess actual browser engine reviewer, for completed games only.
import {classification,sacrificeAmount} from './classify.mjs';
const ENGINE_URL=new URL('./stockfish/stockfish-17.1-lite-single-03e3232.js',import.meta.url);
const NATIVE_URL=new URL('./native-review-worker.js',import.meta.url);
const asCp=(kind,n)=>kind==='cp'?Math.max(-30000,Math.min(30000,n)):n===0?-30000:Math.sign(n)*(30000-Math.min(999,Math.abs(n))*10);
export function parseUciInfo(line){
 if(!line.startsWith('info ')||/\b(?:lowerbound|upperbound)\b/.test(line))return null;
 const d=/\bdepth (\d+)/.exec(line),s=/\bscore (cp|mate) (-?\d+)/.exec(line),pv=/\bpv ([^\r\n]+)/.exec(line);if(!d||!s||!pv)return null;
 const n=Number(s[2]),uci=pv[1].trim().split(/\s+/)[0];if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))return null;
 return {depth:Number(d[1]),multipv:Number(/\bmultipv (\d+)/.exec(line)?.[1]||1),uci,cp:asCp(s[1],n),mate:s[1]==='mate'&&n!==0?n:null};
}
export function workerTransport(url=ENGINE_URL){
 const worker=new Worker(url);return {send:line=>worker.postMessage(line),listen:fn=>{const handler=e=>fn(String(e.data));worker.addEventListener('message',handler);return()=>worker.removeEventListener('message',handler);},close:()=>worker.terminate()};
}
export function createUciEngine(transport,signal){
 let active=false,closed=false;
 function exchange(commands,done,onLine=()=>{},timeout=60000){
  if(closed||active)throw Error('Engine is unavailable or already searching.');active=true;
  return new Promise((resolve,reject)=>{
   let timer,off,finished=false;
   const finish=(error,line)=>{if(finished)return;finished=true;clearTimeout(timer);off?.();signal?.removeEventListener('abort',abort);active=false;if(error)reject(error);else resolve(line);};
   const abort=()=>{transport.send('stop');finish(new DOMException('Aborted','AbortError'));};
   if(signal?.aborted){finish(new DOMException('Aborted','AbortError'));return;}
   off=transport.listen(raw=>{for(const line of String(raw).split(/\r?\n/)){onLine(line);if(done(line)){finish(null,line);break;}}});
   signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{transport.send('stop');finish(Error('Stockfish timed out.'));},timeout);
   for(const cmd of commands)transport.send(cmd);
  });
 }
 return {
  async init(chess960=false){
   await exchange(['uci'],l=>l.trim()==='uciok');
   await exchange(['setoption name UCI_LimitStrength value false','setoption name Skill Level value 20','setoption name Hash value 16','setoption name UCI_Chess960 value '+(chess960?'true':'false'),'ucinewgame','isready'],l=>l.trim()==='readyok');
  },
  async strength(target){
   const limited=target!==null&&target>=1320;let commands=['setoption name UCI_LimitStrength value '+(limited?'true':'false'),'setoption name Skill Level value '+(target!==null&&target<1320?0:20)];
   if(limited)commands.push('setoption name UCI_Elo value '+Math.max(1320,Math.min(3190,Math.round(target))));
   await exchange([...commands,'isready'],l=>l.trim()==='readyok');
  },
  async search(startFen,moves,{depth,multiPV=2,only=null}){
   if(typeof startFen!=='string'||/[\r\n]/.test(startFen)||moves.some(m=>!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))||only!==null&&!(Array.isArray(only)?only:[only]).every(u=>/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)))throw Error('Invalid chess engine position.');
   const info=new Map();
   await exchange(['setoption name MultiPV value '+multiPV,'position fen '+startFen+(moves.length?' moves '+moves.join(' '):''),'go depth '+depth+(only?' searchmoves '+(Array.isArray(only)?only.join(' '):only):'')],l=>l.startsWith('bestmove '),line=>{
    const v=parseUciInfo(line);if(v&&(!info.has(v.multipv)||v.depth>=info.get(v.multipv).depth))info.set(v.multipv,v);
   });
   return [...info.values()].sort((a,b)=>a.multipv-b.multipv);
  },
  close(){closed=true;transport.close();}
 };
}
const gap=lines=>lines.length>=2?Math.max(0,lines[0].cp-lines[1].cp):null;
export async function reviewStockfish(game,{depth=11,onProgress=()=>{},signal,transportFactory=()=>workerTransport(ENGINE_URL)}={}){
 if(game.status!=='finished'||!game.history?.length)throw Error('Review only completed games.');
 if(!Number.isInteger(depth)||depth<6||depth>18)throw Error('Review depth must be 6–18.');
 if(game.engine!=='stockfish'||game.boardSize!==8)throw Error('Use native variant review for these rules.');
 const engine=createUciEngine(transportFactory(),signal),rows=[],moves=[];let before=null;
 try{
  await engine.init(!!game.uciChess960);
  for(let i=0;i<game.history.length;i++){
   const actual=game.history[i];if(signal?.aborted)throw new DOMException('Aborted','AbortError');
   before=before??await engine.search(game.startFen,moves,{depth,multiPV:2});
   const best=before[0];if(!best)throw Error('No engine analysis at move '+(i+1));
   const played=before.find(x=>x.uci===actual.uci)??(await engine.search(game.startFen,moves,{depth,multiPV:1,only:actual.uci}))[0];
   if(!played||played.uci!==actual.uci)throw Error('Stockfish could not evaluate recorded move '+(i+1));
   moves.push(actual.uci);
   const terminal=i===game.history.length-1&&['checkmate','stalemate','insufficient_material','threefold_repetition','fifty_move'].includes(game.reason);
   const after=terminal?[]:await engine.search(game.startFen,moves,{depth,multiPV:2});
   const row={index:i,uci:actual.uci,bestMove:best.uci,bestCp:best.cp,playedCp:played.cp,bestMate:best.mate,playedMate:played.mate,bestGapCp:gap(before),replyGapCp:gap(after),replyMove:after[0]?.uci??null,sacrificeCp:sacrificeAmount(i===0?game.startFen:game.history[i-1].fen,actual.uci,after[0]?.uci),forced:before.length===1};
   row.classification=classification(row,i===game.history.length-1&&game.reason==='checkmate'&&game.winner===actual.color);rows.push(row);
   onProgress({completed:i+1,total:game.history.length,move:row});
   before=after;
  }
  return {engine:'stockfish-17.1-lite',depth,revision:game.revision,moves:rows};
 }finally{engine.close();}
}
export async function reviewGame(game,options={}){
 if(game.status!=='finished'||!game.history?.length)throw Error('Review only completed games.');
 if(game.engine==='stockfish'&&game.boardSize===8)return reviewStockfish(game,options);
 return new Promise((resolve,reject)=>{
  const w=new Worker(NATIVE_URL,{type:'module'});let ended=false;
  const finish=(error,result)=>{if(ended)return;ended=true;w.terminate();options.signal?.removeEventListener('abort',abort);error?reject(error):resolve(result);};
  const abort=()=>finish(new DOMException('Aborted','AbortError'));
  if(options.signal?.aborted){abort();return;}options.signal?.addEventListener('abort',abort,{once:true});
  w.onmessage=e=>{if(e.data.type==='progress')options.onProgress?.(e.data.progress);else if(e.data.type==='done')finish(null,e.data.result);else if(e.data.type==='error')finish(Error(e.data.message));};
  w.onerror=e=>finish(Error(e.message||'Variant review failed'));
  w.postMessage({game});
 });
}
