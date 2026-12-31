import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import readline from 'node:readline';
import {fileURLToPath} from 'node:url';
import {classification,normalizeReview} from '../src/review.mjs';
import {parseRatings,fetchRatings} from '../src/ratings.mjs';
import {reviewNative} from '../src/native-review.mjs';
import {reviewStockfish,parseUciInfo} from '../review-client/engine.mjs';
import {getMode,position,fenOf,applyMove,legalMoves} from '../src/rules.mjs';
import {validateSettings} from '../src/settings.mjs';
function gameOf(mode,moves,kind='solo',overrides={}){
 const m=getMode(mode),settings=validateSettings(m,kind,overrides),startFen=fenOf(position(mode,undefined,settings));let fen=startFen,history=[],last;
 for(const uci of moves){last=applyMove(mode,fen,uci,history,startFen,settings);history.push(last.move);fen=last.fen;}
 return {id:'test',revision:history.length,startFen,fen,mode,kind,settings,history,status:'finished',reason:last?.reason??'resigned',winner:last?.winner??null,boardSize:m.boardSize,engine:m.engine,uciChess960:!!m.uciChess960};
}
test('move classifications distinguish tricky, great, excellent, best, mistake and blunder',()=>{
 const row={uci:'e2e4',bestCp:100,playedCp:100,bestGapCp:20,replyGapCp:200,forced:false};
 assert.equal(classification(row),'tricky');assert.equal(classification({...row,replyGapCp:0,bestGapCp:200}),'great');
 assert.equal(classification({...row,replyGapCp:0}),'best');assert.equal(classification({...row,playedCp:70,replyGapCp:0}),'excellent');
 assert.equal(classification({...row,playedCp:-100,replyGapCp:0}),'mistake');assert.equal(classification({...row,playedCp:-500,replyGapCp:0}),'blunder');
 assert.equal(classification({...row,forced:true}),'forced');assert.equal(classification(row,true),'checkmate');
});
test('review storage requires all actual recorded moves and recalculates categories',()=>{
 const g=gameOf('standard',['e2e4','e7e5']);const input={engine:'unreal-native',depth:1,moves:g.history.map((m,i)=>({index:i,uci:m.uci,bestMove:m.uci,bestCp:30,playedCp:30,replyGapCp:150,bestGapCp:30,forced:false,classification:'brilliant'}))};
 const r=normalizeReview(g,input);assert.equal(r.moves[0].classification,'tricky');assert.equal(r.summary.counts.tricky,2);
 assert.throws(()=>normalizeReview(g,{...input,moves:input.moves.slice(0,1)}));assert.throws(()=>normalizeReview(g,{...input,depth:99}));assert.throws(()=>normalizeReview(g,{...input,moves:[{...input.moves[0],uci:'d2d4'},input.moves[1]]}));
});
test('Chess.com parser imports current ratings only and never asserts ownership',()=>{
 const x=parseRatings('chess.com','Example_User',{chess_rapid:{last:{rating:1410,date:1700000000},record:{win:4,loss:3,draw:1}},chess_blitz:{last:{rating:1600}},tactics:{highest:{rating:5000}}});
 assert.equal(x.username,'example_user');assert.equal(x.ratings.rapid.rating,1410);assert.equal(x.ratings.rapid.games,8);assert.equal(x.ratings.blitz.rating,1600);assert.equal(x.ownershipVerified,false);assert(!('tactics' in x.ratings));
});
test('Lichess parser separates time controls and provisional ratings',()=>{
 const x=parseRatings('lichess','Example',{perfs:{bullet:{rating:1200,games:10,prov:true},rapid:{rating:1550,games:20},blitz:{rating:1500,games:0},atomic:{rating:1700,games:3}}});
 assert.equal(x.ratings.bullet.provisional,true);assert.equal(x.ratings.rapid.rating,1550);assert.equal(x.ratings.atomic.rating,1700);assert(!('blitz' in x.ratings));
});
test('rating fetch uses fixed official endpoints without user credentials and handles rate limits',async()=>{
 const x=await fetchRatings('chess.com','Some_User',async(url,opt)=>{assert.equal(url,'https://api.chess.com/pub/player/some_user/stats');assert(!('Authorization' in opt.headers));assert.equal(opt.redirect,'error');return new Response(JSON.stringify({chess_rapid:{last:{rating:1200}}}));});assert.equal(x.ratings.rapid.rating,1200);
 await assert.rejects(fetchRatings('lichess','Example',async()=>new Response('',{status:429})),/provider_rate_limited/);
 await assert.rejects(fetchRatings('lichess','https://bad.example',async()=>{throw Error('must not fetch')}),/valid public chess username/);
 await assert.rejects(fetchRatings('chess.com','Example',async()=>new Response('',{status:403})),/provider_unavailable/);
});
test('native engine reviews actual moves in Atomic, Antichess, four-player and custom variants',async()=>{
 const games=[gameOf('atomic',['e2e4','d7d5','e4d5']),gameOf('antichess',['e2e4','d7d5','e4d5']),gameOf('four-player',['d2-d4','b11-d11'],'bots'),gameOf('standard',['e2e3','e7e6'],'solo',{pawnDoubleStep:false})];
 for(const g of games){const input=await reviewNative(g),r=normalizeReview(g,input);assert.equal(r.moves.length,g.history.length);assert.equal(r.engine,'unreal-native');assert(r.moves.every(m=>m.bestMove));}
});
test('UCI parsing handles exact scores, mate, multipv and excludes bound lines',()=>{
 assert.equal(parseUciInfo('info depth 11 multipv 2 score cp -34 nodes 200 pv e7e5 e2e4').cp,-34);
 assert.equal(parseUciInfo('info depth 15 score mate 2 pv e2e4').mate,2);
 assert.equal(parseUciInfo('info depth 10 score cp 100 lowerbound pv e2e4'),null);
});
function cliTransport(){
 const engine=fileURLToPath(new URL('../review-client/stockfish/stockfish-17.1-lite-single-03e3232.js',import.meta.url));
 const proc=spawn(process.execPath,[engine],{stdio:['pipe','pipe','ignore']});
 proc.stdin.on('error',()=>{});
 const rl=readline.createInterface({input:proc.stdout});return {send:line=>proc.stdin.write(line+'\n'),listen:fn=>{rl.on('line',fn);return()=>rl.off('line',fn);},close:()=>{proc.kill();rl.close();}};
}
test('actual Stockfish 17.1 WASM reviews every move, including a forced root search', {timeout:60000},async()=>{
 const g=gameOf('standard',['f2f3','e7e5','g2g4','d8h4']);assert.equal(g.reason,'checkmate');
 const input=await reviewStockfish(g,{depth:6,transportFactory:cliTransport});const result=normalizeReview(g,input);
 assert.equal(result.moves.length,4);assert.equal(result.moves.at(-1).classification,'checkmate');assert.equal(result.engine,'stockfish-17.1-lite');
 assert.equal(result.moves[0].uci,'f2f3');assert(result.moves[0].bestMove);assert(result.moves[2].lossCp>0);
});
test('actual Stockfish 17.1 WASM supports Chess960 UCI', {timeout:60000},async()=>{
 const g=gameOf('chess960',['e2e4','e7e5'],'bots',{chess960Index:518});
 const input=await reviewStockfish(g,{depth:6,transportFactory:cliTransport});assert.equal(normalizeReview(g,input).moves.length,2);
});
