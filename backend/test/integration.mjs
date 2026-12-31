// Run only against explicit loopback development URL, never production.
import assert from 'node:assert/strict';
import {reviewNative} from '../src/native-review.mjs';
const base=process.env.TEST_API||'http://127.0.0.1:8789';
const url=new URL(base);if(url.hostname!=='127.0.0.1'||url.protocol!=='http:')throw Error('Local test only');
const origin='https://unrealchess.space';
let checks=0;
async function api(path,method='GET',data,token,status=200,customOrigin=origin){
 const res=await fetch(base+path,{method,headers:{Origin:customOrigin,...(data!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});
 let j=await res.json();assert.equal(res.status,status,method+' '+path+' '+JSON.stringify(j));if(customOrigin===origin)assert.equal(res.headers.get('access-control-allow-origin'),origin);checks++;return j;
}
assert.equal((await api('/v1/modes')).modes.length,37);
await api('/v1/health','GET',undefined,null,403,'https://evil.example');
await api('/v1/me','GET',undefined,null,401);
const unique=crypto.randomUUID().slice(0,8),password='test-only-password-1234';
const a=await api('/v1/auth/register','POST',{username:'test_'+unique,password},null,201);
await api('/v1/auth/register','POST',{username:'TEST_'+unique,password},null,409);
await api('/v1/auth/login','POST',{username:'test_'+unique,password:'wrong-password-123'},null,401);
const login=await api('/v1/auth/login','POST',{username:'test_'+unique,password});
assert.equal(login.account.id,a.account.id);
const b=await api('/v1/auth/guest','POST',{},null,201);
const c=await api('/v1/auth/guest','POST',{},null,201);
const game=await api('/v1/games','POST',{kind:'human',mode:'atomic'},a.token,201);
assert.equal(game.status,'waiting');assert.equal(game.legalMoves.length,0);
await api('/v1/games/'+game.id,'GET',undefined,c.token,404);
let g=await api('/v1/games/join','POST',{code:game.code},b.token);
assert.equal(g.status,'active');assert.equal(g.you,'black');
await api('/v1/games/join','POST',{code:game.code},c.token,409);
await api('/v1/games/'+g.id+'/move','POST',{uci:'e7e5',revision:g.revision},b.token,403);
await api('/v1/games/'+g.id+'/move','POST',{uci:'e2e5',revision:g.revision},a.token,422);
const old=g.revision;
const race=await Promise.all([fetch(base+'/v1/games/'+g.id+'/move',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({uci:'e2e4',revision:old})}),fetch(base+'/v1/games/'+g.id+'/move',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({uci:'d2d4',revision:old})})]);
assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);checks+=2;
g=await api('/v1/games/'+g.id,'GET',undefined,b.token);assert.equal(g.turn,'black');assert.equal(g.history.length,1);
await api('/v1/games/'+g.id+'/move','POST',{uci:'e7e5',revision:old},b.token,409);
g=await api('/v1/games/'+g.id+'/move','POST',{uci:'e7e5',revision:g.revision},b.token);
g=await api('/v1/games/'+g.id+'/resign','POST',{revision:g.revision},a.token);assert.equal(g.winner,'black');
let solo=await api('/v1/games','POST',{kind:'solo',mode:'materialfish'},a.token,201);assert.equal(solo.targetElo,3900);assert(solo.unrated);
solo=await api('/v1/games/'+solo.id+'/move','POST',{uci:'e2e4',revision:solo.revision},a.token);
solo=await api('/v1/games/'+solo.id+'/move','POST',{uci:'d7d5',revision:solo.revision},a.token);
solo=await api('/v1/games/'+solo.id+'/move','POST',{uci:'e4d5',revision:solo.revision},a.token);assert.equal(solo.targetElo,3800);
await api('/v1/games','POST',{kind:'human',mode:'four-player'},a.token,400);
assert.equal((await api('/v1/games','GET',undefined,a.token)).games.length,2);
// Two-bot games have no human seat; only creator can advance or cancel.
let bots=await api('/v1/games','POST',{kind:'bots',mode:'standard'},a.token,201);
assert.equal(bots.you,null);assert.deepEqual(bots.botColors,['white','black']);assert.equal(bots.humanCanMove,false);assert.equal(bots.isBotTurn,true);
await api('/v1/games/'+bots.id+'/bot','POST',{revision:bots.revision},b.token,404);
for(let n=0;n<8;n++){if(bots.status!=='active')break;const revision=bots.revision;bots=await api('/v1/games/'+bots.id+'/bot','POST',{revision},a.token);assert.equal(bots.revision,revision+1);}
assert(bots.history.length>0);
await api('/v1/games/'+bots.id+'/bot','POST',{revision:0},a.token,409);
assert((await api('/v1/games','GET',undefined,a.token)).games.some(g=>g.id===bots.id));
bots=await api('/v1/games/'+bots.id+'/resign','POST',{revision:bots.revision},a.token);assert.equal(bots.reason,'cancelled');
// A bot may not play the human seat.
let ch=await api('/v1/games','POST',{kind:'solo',mode:'standard'},a.token,201);
await api('/v1/games/'+ch.id+'/bot','POST',{revision:ch.revision},a.token,403);
ch=await api('/v1/games/'+ch.id+'/move','POST',{uci:'e2e4',revision:ch.revision},a.token);assert(ch.isBotTurn);
ch=await api('/v1/games/'+ch.id+'/bot','POST',{revision:ch.revision},a.token);assert(ch.humanCanMove);
// Both Chess960 configurations can advance a legal bot move.
let rnd=await api('/v1/games','POST',{kind:'bots',mode:'chess960'},a.token,201);assert(rnd.uciChess960);assert.equal(Object.keys(rnd.board).length,32);
rnd=await api('/v1/games/'+rnd.id+'/bot','POST',{revision:rnd.revision},a.token);assert.equal(rnd.turn,'black');
let rs=await api('/v1/games','POST',{kind:'solo',mode:'chess960'},a.token,201);rs=await api('/v1/games/'+rs.id+'/move','POST',{uci:rs.legalMoves[0],revision:rs.revision},a.token);assert(rs.isBotTurn);rs=await api('/v1/games/'+rs.id+'/bot','POST',{revision:rs.revision},a.token);assert(rs.humanCanMove);
// Four-player mode: red human, three bots, then a complete four-bot cycle.
let four=await api('/v1/games','POST',{kind:'solo',mode:'four-player'},a.token,201);
assert.equal(four.you,'red');assert.equal(four.boardSize,14);assert.equal(four.validSquares.length,160);assert.equal(Object.keys(four.board).length,64);assert.deepEqual(four.botColors,['blue','yellow','green']);
await api('/v1/games/'+four.id+'/bot','POST',{revision:0},a.token,403);
await api('/v1/games/'+four.id+'/move','POST',{uci:'d2-a1',revision:0},a.token,422);
four=await api('/v1/games/'+four.id+'/move','POST',{uci:'d2-d4',revision:0},a.token);
for(const c of ['blue','yellow','green']){assert.equal(four.turn,c);four=await api('/v1/games/'+four.id+'/bot','POST',{revision:four.revision},a.token);}
assert.equal(four.turn,'red');assert(four.humanCanMove);
let fourbots=await api('/v1/games','POST',{kind:'bots',mode:'four-player'},a.token,201);
assert.deepEqual(fourbots.botColors,['red','blue','yellow','green']);assert.equal(fourbots.you,null);
for(let i=0;i<12;i++){fourbots=await api('/v1/games/'+fourbots.id+'/bot','POST',{revision:fourbots.revision},a.token);assert.equal(fourbots.revision,i+1);}
assert.equal(fourbots.turn,'red');assert.equal(fourbots.history.length,12);
// Construct an allowed two-player custom position and exercise a novel win condition.
let first=await api('/v1/games','POST',{kind:'solo',mode:'first-blood',fen:'4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'},a.token,201);
first=await api('/v1/games/'+first.id+'/move','POST',{uci:'e4d5',revision:0},a.token);assert.equal(first.reason,'first_capture');assert.equal(first.winner,'white');
assert.equal((await api('/v1/health')).version,'0.6.0');
// Schema for every mode; actual configuration returned on game creation.
const schema=await api('/v1/modes/standard/settings?kind=bots');assert(schema.fields.some(f=>f.key==='botEloByColor'));assert.equal(schema.defaults.timeSeconds,0);
const fourSchema=await api('/v1/modes/four-player/settings?kind=solo');assert.equal(fourSchema.customFen,false);assert.equal(fourSchema.defaults.promotionRank,8);
await api('/v1/modes/atomic/settings?kind=bots');
await api('/v1/modes/four-player/settings?kind=human','GET',undefined,null,400);
await api('/v1/games','POST',{kind:'solo',mode:'standard',settings:{timeSeconds:5}},a.token,400);
await api('/v1/games','POST',{kind:'solo',mode:'standard',settings:{bogus:42}},a.token,400);
await api('/v1/games','POST',{kind:'solo',mode:'standard',settings:{botEloByColor:{white:100}}},a.token,400);
let configurable=await api('/v1/games','POST',{kind:'solo',mode:'standard',settings:{botElo:900,pawnDoubleStep:false,winCondition:'checks',checksToWin:4,promotion:'rook'}},a.token,201);
assert.equal(configurable.botTargets.black,900);assert.equal(configurable.targetElo,900);assert.equal(configurable.checksToWin,4);assert.equal(configurable.engine,'unreal-bot');assert(!configurable.legalMoves.includes('e2e4'));assert(configurable.legalMoves.includes('e2e3'));
await api('/v1/games/'+configurable.id+'/move','POST',{uci:'e2e4',revision:0},a.token,422);
configurable=await api('/v1/games/'+configurable.id+'/move','POST',{uci:'e2e3',revision:0},a.token);assert.equal(configurable.settings.promotion,'rook');assert.equal(configurable.settings.checksToWin,4);
let adaptive=await api('/v1/games','POST',{kind:'solo',mode:'materialfish',settings:{materialMultiplier:200,maximumElo:9000}},a.token,201);assert.equal(adaptive.targetElo,7800);
let fixed=await api('/v1/games','POST',{kind:'bots',mode:'chess960',settings:{chess960Index:518,botEloByColor:{white:500,black:2000}}},a.token,201);
assert.equal(fixed.settings.chess960Index,518);assert.deepEqual(fixed.botTargets,{white:500,black:2000});
let fixed2=await api('/v1/games','POST',{kind:'solo',mode:'chess960',settings:{chess960Index:518}},a.token,201);assert.equal(fixed.fen,fixed2.fen);
let timed=await api('/v1/games','POST',{kind:'human',mode:'standard',settings:{timeSeconds:10,incrementSeconds:2}},a.token,201);assert.equal(timed.clocks.white,10000);assert.equal(timed.turnStartedAt,null);
timed=await api('/v1/games/join','POST',{code:timed.code},b.token);
assert(timed.turnStartedAt>0);timed=await api('/v1/games/'+timed.id+'/move','POST',{uci:'e2e4',revision:timed.revision},a.token);assert(timed.clocks.white>11000&&timed.clocks.white<=12000);
let timed4=await api('/v1/games','POST',{kind:'bots',mode:'four-player',settings:{timeSeconds:10,promotionRank:9,promotion:'rook',botEloByColor:{red:5,blue:2000}}},a.token,201);
assert.equal(timed4.botTargets.red,5);assert.equal(timed4.settings.promotionRank,9);assert.equal(timed4.clocks.blue,10000);
await new Promise(r=>setTimeout(r,10500));
timed=await api('/v1/games/'+timed.id,'GET',undefined,a.token);assert.equal(timed.status,'finished');assert.equal(timed.reason,'timeout');assert.equal(timed.winner,'white');assert.equal(timed.clocks.black,0);
await api('/v1/games/'+timed.id+'/move','POST',{uci:'e7e5',revision:timed.revision},b.token,409);
timed4=await api('/v1/games/'+timed4.id,'GET',undefined,a.token);assert.equal(timed4.status,'active');assert.equal(timed4.turn,'blue');assert.deepEqual(timed4.alive,['blue','yellow','green']);assert.equal(timed4.eliminated[0].reason,'timeout');assert.equal(timed4.clocks.red,0);
timed4=await api('/v1/games/'+timed4.id+'/bot','POST',{revision:timed4.revision},a.token);assert.equal(timed4.turn,'yellow');
// Review is private, only after completion, covers every actual move, and
// is based on a real native engine run, not fabricated client classifications.
await api('/v1/games/'+ch.id+'/review','GET',undefined,a.token,409);
await api('/v1/games/'+g.id+'/review','GET',undefined,c.token,404);
assert.equal((await api('/v1/games/'+g.id+'/review','GET',undefined,a.token)).review,null);
const review=await reviewNative(g);
await api('/v1/games/'+g.id+'/review','POST',{...review,revision:g.revision+1},a.token,409);
await api('/v1/games/'+g.id+'/review','POST',{...review,moves:review.moves.slice(0,1)},a.token,400);
const saved=await api('/v1/games/'+g.id+'/review','POST',review,a.token);
assert.equal(saved.review.moves.length,g.history.length);assert.equal(saved.review.source,'client-engine');assert.equal(saved.review.engine,'unreal-native');
assert.equal((await api('/v1/games/'+g.id+'/review','GET',undefined,a.token)).review.moves.length,g.history.length);
assert.equal((await api('/v1/games/'+g.id+'/review','GET',undefined,b.token)).review,null);
await api('/v1/games/'+g.id+'/review','POST',{...review,engine:'stockfish-17.1-lite',depth:6},a.token,400);
await api('/v1/me/ratings','POST',{provider:'unknown',username:'Example'},a.token,400);
await api('/v1/me/ratings','POST',{provider:'lichess',username:'https://example.com'},a.token,400);
await api('/v1/me/ratings','POST',{provider:'lichess',username:'Example'},b.token,403);
assert.deepEqual((await api('/v1/me/ratings','GET',undefined,a.token)).imports,[]);
await api('/v1/me/ratings/lichess','DELETE',undefined,a.token);
if(process.env.TEST_REAL_RATINGS==='1'){
 for(const [provider,username] of [['lichess','DrNykterstein'],['chess.com','hikaru']]){
  const res=await fetch(base+'/v1/me/ratings',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({provider,username})});const j=await res.json();
  if(res.status===200){assert.equal(j.import.provider,provider);assert.equal(j.import.ownershipVerified,false);assert(Object.keys(j.import.ratings).length>0);const list=await api('/v1/me/ratings','GET',undefined,a.token);assert(list.imports.some(x=>x.provider===provider));assert.deepEqual((await api('/v1/me/ratings','GET',undefined,b.token)).imports,[]);await api('/v1/me/ratings/'+provider,'DELETE',undefined,a.token);console.log(provider+' live public import: PASS');}
  else {assert([429,502,504].includes(res.status),JSON.stringify(j));console.log(provider+' live public import temporarily unavailable: '+res.status);}
  checks++;
 }
}
// Personality bots: real create, revision transitions and authoritative policies.
const catalogue=await api('/v1/modes');assert.equal(catalogue.modes.length,37);
for(const [mode,elo] of [['brilliantfish',2000],['trickyfish',2000],['premovefish',2000],['gamblefish',1650]]){
 let p=await api('/v1/games','POST',{kind:'solo',mode,...(mode==='gamblefish'?{settings:{blunderChance:100}}:{})},a.token,201);assert.equal(p.targetElo,elo);
 if(mode==='premovefish'){assert(p.botState.premoveQueued);assert.equal(p.botState.plannedMove,null);await api('/v1/games/'+p.id+'/premove','POST',{revision:p.revision,uci:'e7e5'},a.token);}
 p=await api('/v1/games/'+p.id+'/move','POST',{revision:p.revision,uci:'e2e4'},a.token);assert(p.isBotTurn);
 await api('/v1/games/'+p.id+'/move','POST',{revision:p.revision,uci:p.legalMoves[0]},a.token,403);
 if(mode==='premovefish'){assert.equal(p.botState.plannedMove,'e7e5');p=await api('/v1/games/'+p.id+'/bot','POST',{revision:p.revision,uci:'d7d5'},a.token);assert.equal(p.history.at(-1).uci,'e7e5');assert.equal(p.history.at(-1).botAction,'premove-hit');}
 else if(mode==='gamblefish'){assert(p.botState.pendingBlunder);p=await api('/v1/games/'+p.id+'/bot','POST',{revision:p.revision},a.token);assert.equal(p.history.at(-1).botAction,'gamble-worst');}
 else {p=await api('/v1/games/'+p.id+'/bot','POST',{revision:p.revision,uci:p.legalMoves[0]},a.token);assert.equal(p.turn,'white');}
}
await api('/v1/games','POST',{kind:'solo',mode:'guessyfish'},a.token,400);
await api('/v1/games','POST',{kind:'solo',mode:'guessyfish',settings:{guessNumber:10001}},a.token,400);
let guess=await api('/v1/games','POST',{kind:'solo',mode:'guessyfish',settings:{guessNumber:42}},a.token,201);assert.equal(guess.targetElo,800);
guess=await api('/v1/games/'+guess.id+'/move','POST',{revision:guess.revision,uci:'e2e4'},a.token);
assert.equal(guess.botState.guesses,1);assert(guess.botState.lastGuess>=1&&guess.botState.lastGuess<=10000);assert.equal(guess.botState.matched,guess.botState.lastGuess===42);assert.equal(guess.targetElo,guess.botState.matched?1200:800);
guess=await api('/v1/games/'+guess.id+'/bot','POST',{revision:guess.revision},a.token);assert.equal(guess.turn,'white');
// A deterministic fixture in the disposable D1 database tests the true API after a match;
// no live data is changed and production exposes no test/reseed endpoint.
if(process.env.TEST_PERSIST_PATH){
 const {execFileSync}=await import('node:child_process');
 const fixture=await api('/v1/games','POST',{kind:'solo',mode:'guessyfish',fen:'4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1',settings:{guessNumber:42}},a.token,201);
 const state={type:'guess',matched:true,immortalSquare:'d5',lastGuess:42,guesses:1,turns:1,plannedMove:null,pendingBlunder:false,lastAction:'number-guessed',initial:{type:'guess',matched:true,immortalSquare:'d5'}};
 const safe=JSON.stringify(state).replace(/'/g,"''");
 assert(/^[a-f0-9-]{36}$/.test(fixture.id));
 execFileSync('./node_modules/.bin/wrangler',['d1','execute','unrealchess','--local','--persist-to',process.env.TEST_PERSIST_PATH,'--command',"UPDATE games SET bot_state_json='"+safe+"' WHERE id='"+fixture.id+"'"],{stdio:'ignore',env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_HIDE_BANNER:'true'}});
 const enchanted=await api('/v1/games/'+fixture.id,'GET',undefined,a.token);
 assert.equal(enchanted.targetElo,1200);assert(enchanted.board.d5.immortal);assert(!enchanted.legalMoves.includes('e4d5'));
 await api('/v1/games/'+fixture.id+'/move','POST',{revision:enchanted.revision,uci:'e4d5'},a.token,422);
}
await api('/v1/auth/logout','POST',{},a.token);
await api('/v1/me','GET',undefined,a.token,401);
console.log(checks+' HTTP integration checks passed (local synthetic accounts only).');
