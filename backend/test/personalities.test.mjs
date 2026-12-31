import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import readline from 'node:readline';
import {fileURLToPath} from 'node:url';
import {getMode,position,fenOf,legalMoves,applyMove,boardView} from '../src/rules.mjs';
import {validateSettings} from '../src/settings.mjs';
import {initialPersonality,readyBotTurn,advancePersonality,choosePersonality,botTarget,publicBotState} from '../src/personalities.mjs';
import {classification,sacrificeAmount,normalizeReview} from '../src/review.mjs';
import {reviewNative} from '../src/native-review.mjs';
import {pickPersonalityMove,planPersonalityPremove} from '../review-client/personality-bots.mjs';
const config=(mode,values={})=>validateSettings(getMode(mode),'solo',values);
test('all five bot profiles have requested default targets and Guessyfish requires a number field',()=>{
 for(const [id,elo] of [['brilliantfish',2000],['premovefish',2000],['trickyfish',2000],['gamblefish',1650],['guessyfish',800]]){
  const settings=config(id,id==='guessyfish'?{guessNumber:42}:{}),fen=fenOf(position(id,undefined,settings)),state=initialPersonality(id,fen,settings);
  assert.equal(botTarget(id,state,settings),elo);assert.equal(getMode(id).solo,true);assert.equal(getMode(id).human,false);assert.equal(getMode(id).bots,false);
 }
 assert.throws(()=>config('gamblefish',{blunderChance:101}));assert.throws(()=>config('guessyfish',{guessNumber:10001}));assert.throws(()=>config('guessyfish',{guessNumber:0}));
});
test('gamble chance zero, default, and hundred produces stable roll at bot turn',()=>{
 const fen='4k3/8/8/8/3q4/4P3/8/7K b - - 0 1';
 for(const [chance,roll,expected] of [[0,0,false],[10,9,true],[10,10,false],[100,99,true]]){
  const s=config('gamblefish',{blunderChance:chance}),state=initialPersonality('gamblefish',fen,s,()=>roll);assert.equal(state.pendingBlunder,expected);
 }
 const s=config('gamblefish',{blunderChance:100}),state=initialPersonality('gamblefish',fen,s,()=>0);
 const move=choosePersonality('gamblefish',fen,s,[],fen,state);assert(legalMoves(position('gamblefish',fen,s,state)).includes(move.uci));assert.equal(move.action,'gamble-worst');
});
test('exact Guessyfish match upgrades only once and enchants a real black pawn',()=>{
 const settings=config('guessyfish',{guessNumber:42}),fen=fenOf(position('guessyfish',undefined,settings)),s=initialPersonality('guessyfish',fen,settings);
 const r=applyMove('guessyfish',fen,'e2e4',[],fen,settings,s);
 let state=advancePersonality('guessyfish',r,settings,[r.move],fen,s,null,()=>40);assert.equal(state.lastGuess,41);assert(!state.matched);assert.equal(botTarget('guessyfish',state,settings),800);
 state=readyBotTurn('guessyfish',r.fen,settings,[r.move],fen,state,()=>41);
 assert.equal(state.lastGuess,42);assert(state.matched);assert.equal(botTarget('guessyfish',state,settings),1200);assert(state.immortalSquare);
 assert.equal(boardView(position('guessyfish',r.fen,settings,state))[state.immortalSquare].immortal,true);
 const stable=readyBotTurn('guessyfish',r.fen,settings,[],fen,state,()=>{throw Error('matched bot must not reroll');});
 assert.equal(stable.guesses,state.guesses);assert.equal(stable.immortalSquare,state.immortalSquare);
});
test('immortal pawn cannot be captured normally or en passant and loses immunity after nonqueen promotion',()=>{
 const s=config('guessyfish',{guessNumber:42}),state={type:'guess',matched:true,immortalSquare:'d5'};
 let f='4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';assert(!legalMoves(position('guessyfish',f,s,state)).includes('e4d5'));assert.throws(()=>applyMove('guessyfish',f,'e4d5',[],f,s,state));
 f='4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2';assert(!legalMoves(position('guessyfish',f,s,state)).includes('e5d6'));
 const promote={...state,immortalSquare:'d2'};f='4k3/8/8/8/8/8/3p4/7K b - - 0 1';
 assert.deepEqual(legalMoves(position('guessyfish',f,s,promote)).filter(x=>x.startsWith('d2d1')).sort(),['d2d1b','d2d1n','d2d1r']);
 assert.throws(()=>applyMove('guessyfish',f,'d2d1q',[],f,s,promote));
 const r=applyMove('guessyfish',f,'d2d1r',[],f,s,promote);assert.equal(r.botState.immortalSquare,null);assert.equal(boardView(position('guessyfish',r.fen,s,r.botState)).d1.role,'rook');
 f='4k3/8/8/3p4/8/8/8/7K b - - 0 1';const q=applyMove('guessyfish',f,'d5d4',[],f,s,state);assert.equal(q.botState.immortalSquare,'d4');assert(boardView(position('guessyfish',q.fen,s,q.botState)).d4.immortal);
});
test('precommitted legal premove takes precedence and an illegal intent is canceled',()=>{
 const s=config('premovefish'),f=fenOf(position('premovefish')),state=initialPersonality('premovefish',f,s);assert(state.plannedMove);assert.equal(publicBotState(state,'white').plannedMove,null);
 const r=applyMove('premovefish',f,'e2e4',[],f,s,state),h=[r.move];
 const choice=choosePersonality('premovefish',r.fen,s,h,f,{...state,plannedMove:'e7e5'},'d7d5');assert.deepEqual(choice,{uci:'e7e5',action:'premove-hit'});
 const miss=choosePersonality('premovefish',r.fen,s,h,f,{...state,plannedMove:'a8a4'},'d7d5');assert.deepEqual(miss,{uci:'d7d5',action:'premove-miss'});
});
test('review native replays dynamic immortal pawn state from original history',async()=>{
 const settings=config('guessyfish',{guessNumber:42}),startFen='4k3/8/8/8/8/8/3p4/7K b - - 0 1';
 const state=initialPersonality('guessyfish',startFen,settings,()=>41),r=applyMove('guessyfish',startFen,'d2d1r',[],startFen,settings,state);
 const next=advancePersonality('guessyfish',r,settings,[r.move],startFen,state,'upgraded');r.move.botStateAfter={...next};const g={mode:'guessyfish',kind:'solo',status:'finished',reason:'resigned',revision:1,history:[r.move],startFen,fen:r.fen,settings,botState:next};
 const review=normalizeReview(g,await reviewNative(g));assert.equal(review.moves.length,1);assert.equal(review.engine,'unreal-native');
});
test('brilliant classification detects a sound material sacrifice unlike a merely tricky move',()=>{
 const fen='4k3/8/8/8/3qP3/8/8/7K b - - 0 1',sac=sacrificeAmount(fen,'d4d5','e4d5');assert.equal(sac,900);assert.equal(sacrificeAmount(fen,'d4d5','e4e5'),0);
 assert.equal(classification({uci:'d4d5',bestCp:10,playedCp:0,sacrificeCp:sac,forced:false,replyGapCp:20,bestGapCp:0}),'brilliant');
 assert.equal(classification({uci:'d4d5',bestCp:10,playedCp:-300,sacrificeCp:sac,forced:false,replyGapCp:200,bestGapCp:0}),'blunder');
});
function cliTransport(){
 const path=fileURLToPath(new URL('../review-client/stockfish/stockfish-17.1-lite-single-03e3232.js',import.meta.url));
 const proc=spawn(process.execPath,[path],{stdio:['pipe','pipe','ignore']});proc.stdin.on('error',()=>{});
 const rl=readline.createInterface({input:proc.stdout});return {send:line=>proc.stdin.write(line+'\n'),listen:fn=>{rl.on('line',fn);return()=>rl.off('line',fn);},close:()=>{proc.kill();rl.close();}};
}
function botGame(mode,fen,values={},random=()=>0){
 const settings=config(mode,values),state=initialPersonality(mode,fen,settings,random),p=position(mode,fen,settings,state);
 return {id:'test',mode,personality:getMode(mode).personality,startFen:fen,fen,history:[],settings,board:boardView(p),boardSize:8,turn:p.turn,status:'active',botState:publicBotState(state,p.turn),legalMoves:legalMoves(p),botTargets:{black:botTarget(mode,state,settings)},targetElo:botTarget(mode,state,settings),isBotTurn:p.turn==='black',humanCanMove:p.turn==='white'};
}
test('real Stockfish chooses an actual forced blunder on a gamble turn', {timeout:30000},async()=>{
 const game=botGame('gamblefish','4k3/8/8/8/3q4/4P3/8/7K b - - 0 1',{blunderChance:100});
 const result=await pickPersonalityMove(game,{depth:6,transportFactory:cliTransport});assert(game.legalMoves.includes(result.uci));assert.equal(result.decision,'gamble-blunder');assert(result.lossCp>=300);
});
test('real Stockfish plays legal Brilliantfish and Trickyfish turns and premove planning', {timeout:30000},async()=>{
 const fen='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
 for(const id of ['brilliantfish','trickyfish']){const g=botGame(id,fen),r=await pickPersonalityMove(g,{depth:6,transportFactory:cliTransport});assert(g.legalMoves.includes(r.uci));}
 const f=fenOf(position('premovefish')),g=botGame('premovefish',f);const plan=await planPersonalityPremove(g,{depth:6,transportFactory:cliTransport});assert(/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(plan));assert.equal(g.board[plan.slice(0,2)].color,'black');
});
test('Brilliantfish and Trickyfish must select an identified qualifying move before the normal-strength fallback',async()=>{
 const fen='4k3/8/8/8/3qP3/8/8/7K b - - 0 1';
 function transport(){let listener=()=>{},pos='';const emit=x=>queueMicrotask(()=>listener(x));return {listen:fn=>{listener=fn;return()=>{listener=()=>{}}},close:()=>{},send:cmd=>{
  if(cmd==='uci')emit('uciok');else if(cmd==='isready')emit('readyok');else if(cmd.startsWith('position '))pos=cmd;else if(cmd.startsWith('go ')){
   if(pos.includes(' moves d4d5')){emit('info depth 8 multipv 1 score cp -45 pv e4d5');emit('info depth 8 multipv 2 score cp -200 pv h1g1');emit('bestmove e4d5');}
   else{emit('info depth 8 multipv 1 score cp 50 pv d4d5');emit('info depth 8 multipv 2 score cp 45 pv d4d6');emit('bestmove d4d5');}
  }
 }};}
 for(const [mode,decision] of [['brilliantfish','brilliant'],['trickyfish','tricky']]){
  const game=botGame(mode,fen),r=await pickPersonalityMove(game,{transportFactory:transport});assert.deepEqual(r,{uci:'d4d5',decision});
 }
});
