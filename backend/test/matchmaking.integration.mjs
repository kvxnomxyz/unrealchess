// Placement, matchmaking and Elo over HTTP. Local development server only.
import assert from 'node:assert/strict';
const base=process.env.TEST_API||'http://127.0.0.1:8789';const url=new URL(base);if(url.hostname!=='127.0.0.1'||url.protocol!=='http:')throw Error('Local test only');
let checks=0;
async function api(path,method='GET',data,token,status=200){const res=await fetch(base+path,{method,headers:{...(data!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});const j=await res.json();if(status!==null)assert.equal(res.status,status,method+' '+path+' '+JSON.stringify(j).slice(0,300));checks++;return status===null?{status:res.status,...j}:j;}
const tag=crypto.randomUUID().slice(0,8),reg=n=>api('/v1/auth/register','POST',{username:n+'_'+tag,password:'test-only-password-1234'},null,201);
const review=(g,loss)=>({engine:'stockfish-17.1-lite',depth:10,revision:g.revision,moves:g.history.map((m,index)=>({index,uci:m.uci,bestMove:m.uci,bestCp:0,playedCp:m.color==='white'?-loss:0,bestMate:null,playedMate:null,bestGapCp:0,replyGapCp:0,replyMove:null,forced:false}))});
async function place(p,loss,line=['f2f3','e7e5','g2g4','d8h4']){
 const t=p.token;for(let i=0;i<3;i++){
  let g=await api('/v1/placement','POST',{},t,201);assert.equal(g.placement,i);assert.equal(g.targetElo,[300,550,900][i]);assert.equal(g.clocks,null);
  assert.equal((await api('/v1/placement','POST',{},t,201)).id,g.id,'an open game is resumed');
  for(const uci of line)g=await api('/v1/games/'+g.id+'/move','POST',{uci,revision:g.revision},t);
  assert(g.history.every(m=>!('ms' in m)),'bot games have no move times');
  if(g.status==='active')g=await api('/v1/games/'+g.id+'/resign','POST',{revision:g.revision},t);
  if(i===2){const s=await api('/v1/placement','GET',undefined,t);assert.equal(s.rating,null);assert.equal(s.games[2].analysed,false);await api('/v1/placement','POST',{},t,409);}
  await api('/v1/games/'+g.id+'/review','POST',review(g,loss),t);
 }
 const s=await api('/v1/placement','GET',undefined,t);assert(s.rating);assert.equal((await api('/v1/me','GET',undefined,t)).account.rating,s.rating.rating);await api('/v1/placement','POST',{},t,409);return s.rating.rating;
}
const [a,b,c]=await Promise.all(['ma','mb','mc'].map(reg)),guest=await api('/v1/auth/guest','POST',{},null,201);
assert.equal(a.account.rating,null);await api('/v1/placement','GET',undefined,guest.token,403);await api('/v1/matchmaking','POST',{clock:'10+0'},guest.token,403);
assert.equal((await api('/v1/matchmaking','POST',{clock:'10+0'},a.token,409)).error.code,'placement_required');
const two=await Promise.all([api('/v1/placement','POST',{},c.token,201),api('/v1/placement','POST',{},c.token,201)]);assert.equal(two[0].id,two[1].id,'simultaneous starts share one game');
const mate=['e2e4','e7e5','d1h5','b8c6','f1c4','g8f6','h5f7'];
const [ra,rb,rc]=await Promise.all([place(a,150),place(b,150),place(c,5,mate)]);assert.equal(ra,rb);assert(rc>ra+300);console.log('placement ratings',ra,rb,rc);
const mm=(p,clock='10+0')=>api('/v1/matchmaking','POST',{clock},p.token);
for(const clock of ['5+0','__proto__',null])await api('/v1/matchmaking','POST',{clock},a.token,400);
// Different clocks and distant ratings do not meet.
assert.equal((await mm(a)).status,'searching');assert.equal((await mm(b,'3+2')).status,'searching');assert.equal((await mm(c)).status,'searching');
await api('/v1/matchmaking','DELETE',undefined,c.token);await api('/v1/matchmaking','DELETE',undefined,b.token);
// Both ask at the same moment, repeatedly: one shared game.
await api('/v1/matchmaking','DELETE',undefined,a.token);
await Promise.all([mm(a),mm(b),mm(a),mm(b)]);const [x,y]=[await mm(a),await mm(b)];assert.equal(x.status,'matched');assert.equal(x.gameId,y.gameId);
const all=[...(await api('/v1/games','GET',undefined,a.token)).games].filter(g=>g.rated);assert.equal(all.length,1,'only one rated game');
let g=await api('/v1/games/'+x.gameId,'GET',undefined,a.token);assert(g.rated&&!g.unrated&&g.firstMoveBy);assert.deepEqual([g.players.white.rating,g.players.black.rating],[ra,ra]);
await api('/v1/games/'+g.id,'GET',undefined,c.token,404);
const W=g.you==='white'?a:b,B=W===a?b:a;
for(const [i,uci] of ['f2f3','e7e5','g2g4','d8h4'].entries())g=await api('/v1/games/'+g.id+'/move','POST',{uci,revision:g.revision},(i%2?B:W).token);
assert(g.history.every(m=>Number.isInteger(m.ms)&&m.ms>=0),'move times are shown');
assert.equal(g.winner,'black');assert.deepEqual([g.ratingChange.white.change,g.ratingChange.black.change],[-32,32]);
// Reading a finished game again, from both sides at once, never pays out twice.
await Promise.all([W,B,W,B].map(p=>api('/v1/games/'+g.id,'GET',undefined,p.token)));
const [sw,sb]=await Promise.all([W,B].map(p=>api('/v1/placement','GET',undefined,p.token)));assert.deepEqual([sw.rating.rating,sw.rating.losses,sw.rating.games],[ra-32,1,1]);assert.deepEqual([sb.rating.rating,sb.rating.wins,sb.rating.games],[ra+32,1,1]);
// Leaving before both sides moved costs nothing.
// Mod ELO is separate: it starts from placement and only mod games move it.
const mod=(p,mode,clock='10+0')=>api('/v1/matchmaking','POST',{clock,mode},p.token);
for(const mode of ['materialfish','four-player','nope','__proto__',7])await api('/v1/matchmaking','POST',{clock:'10+0',mode},W.token,400);
assert.equal((await mm(W)).status,'searching');assert.equal((await mod(B,'mod')).status,'searching','classic and mod never mix');
assert.equal((await mod(W,'atomic')).gameId!==undefined,true,'any mod accepts a chosen mod');
let mg=await api('/v1/games/'+(await mod(B,'mod')).gameId,'GET',undefined,W.token);assert.equal(mg.mode,'atomic');assert.equal(mg.pool,'mod');assert.deepEqual([mg.players.white.rating,mg.players.black.rating],[ra,ra]);
const me=async p=>(await api('/v1/me','GET',undefined,p.token)).account,before=await Promise.all([W,B].map(me));
for(let i=0;i<2;i++)mg=await api('/v1/games/'+mg.id+'/move','POST',{uci:['e2e4','e7e5'][i],revision:mg.revision},((mg.turn===(await api('/v1/games/'+mg.id,'GET',undefined,W.token)).you)?W:B).token);
mg=await api('/v1/games/'+mg.id+'/resign','POST',{revision:mg.revision},W.token);const after=await Promise.all([W,B].map(me));
assert.deepEqual(after.map((x,i)=>x.modRating-before[i].modRating),[-32,32]);assert.deepEqual(after.map(x=>x.rating),before.map(x=>x.rating),'Regular ELO untouched');
const ps=await api('/v1/placement','GET',undefined,W.token);assert.deepEqual([ps.rating.mod.games,ps.rating.mod.losses,ps.rating.games],[1,1,1]);
// Two different chosen mods wait; two "any" searches get a random mod.
assert.equal((await mod(W,'atomic')).status,'searching');assert.equal((await mod(B,'horde')).status,'searching');assert.equal((await mod(W,'mod')).status,'matched');
mg=await api('/v1/games/'+(await mod(B,'horde')).gameId,'GET',undefined,B.token);assert.equal(mg.mode,'horde');await api('/v1/games/'+mg.id+'/resign','POST',{revision:mg.revision},B.token);
await mod(W,'mod');mg=await api('/v1/games/'+(await mod(B,'mod')).gameId,'GET',undefined,B.token);assert.notEqual(mg.mode,'standard');await api('/v1/games/'+mg.id+'/resign','POST',{revision:mg.revision},B.token);
await mm(W);let n=await mm(B);assert.equal(n.status,'matched');g=await api('/v1/games/'+n.gameId,'GET',undefined,W.token);assert.notEqual(g.id,x.gameId);
g=await api('/v1/games/'+g.id+'/resign','POST',{revision:g.revision},W.token);assert.equal(g.reason,'cancelled');assert.equal(g.ratingChange,null);
// Cancelling while matched hands back the game; a no-show is cancelled after the first-move limit.
await mm(W);n=await mm(B);assert.equal((await api('/v1/matchmaking','DELETE',undefined,W.token)).gameId,n.gameId);assert.equal((await mm(W,'3+2')).gameId,n.gameId);
await new Promise(r=>setTimeout(r,33500));g=await api('/v1/games/'+n.gameId,'GET',undefined,B.token);assert.equal(g.reason,'cancelled');assert.equal((await api('/v1/me','GET',undefined,W.token)).account.rating,ra-32);
console.log('PASS '+checks+' matchmaking checks');
