import test from 'node:test';
import assert from 'node:assert/strict';
import {MODES,getMode,position,fenOf,legalMoves,applyMove,chess960Fen,strengthTarget,timeoutFour} from '../src/rules.mjs';
import {settingsFields,defaultsFor,validateSettings,elapsedClocks,newClocks,botStrength} from '../src/settings.mjs';
import {fourRead,fourFen,fourMoves,fourApply} from '../src/fourplayer.mjs';
const settings=(id,kind,values={})=>validateSettings(getMode(id),kind,values);
test('all supported mode/opponent combinations have valid default schema, clocks and move limits',()=>{
 let n=0;
 for(const m of MODES)for(const kind of ['human','solo','bots'].filter(k=>m[k])){
  const f=settingsFields(m,kind),s=settings(m.id,kind);
  assert(f.length>=3);assert.deepEqual(s,defaultsFor(m,kind));assert.equal(s.timeSeconds,0);
  assert.equal(newClocks(m,s),null);assert(legalMoves(position(m.id,undefined,s)).length>0,m.id);n++;
 }assert(n>=85);
});
test('settings reject unknown, malformed, incompatible, invalid clock and target options',()=>{
 for(const bad of [{nonsense:1},{botElo:4000},{timeSeconds:1},{timeSeconds:0,incrementSeconds:1},{mandatoryCapture:'false'},{promotion:'king'},{botEloByColor:{red:1000}},{botEloByColor:{black:0}},{moveLimit:601}])assert.throws(()=>settings('standard','solo',bad));
 assert.throws(()=>settings('atomic','solo',{allowCastling:false}));assert.throws(()=>settings('four-player','solo',{promotionRank:15}));
 assert.throws(()=>settings('materialfish','solo',{minimumElo:100,maximumElo:5}));assert.throws(()=>settings('standard','human',{botElo:900}));assert.throws(()=>settings('four-player','human',{}));
});
test('mode rule presets may be overridden, and chosen constraints are enforced',()=>{
 const s=settings('standard','solo',{allowCastling:false,pawnDoubleStep:false,allowEnPassant:false,mandatoryCapture:true,promotion:'rook'}),f='4k3/P7/8/3p4/4P3/8/8/R3K2R w KQ - 0 1';
 assert.deepEqual(legalMoves(position('standard',f,s)),['e4d5']);assert.throws(()=>applyMove('standard',f,'e1g1',[],f,s));
 const g='4k3/P7/8/8/8/8/7p/4K3 w - - 0 1';assert.deepEqual(legalMoves(position('standard',g,s)).filter(m=>m.startsWith('a7a8')),['a7a8r']);
 let no=settings('no-castling','solo',{allowCastling:true});const h='4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1';assert(legalMoves(position('no-castling',h,no)).includes('e1g1'));
});
test('custom victory condition and number of checks are effective',()=>{
 let f='4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';let s=settings('standard','solo',{winCondition:'first-capture'});assert.equal(applyMove('standard',f,'e4d5',[],f,s).winner,'white');
 s=settings('first-blood','solo',{winCondition:'checkmate'});assert.equal(applyMove('first-blood',f,'e4d5',[],f,s).status,'active');
 f='4k3/8/8/8/8/8/R7/4K3 w - - 0 1';s=settings('standard','solo',{winCondition:'checks',checksToWin:2});
 assert.equal(applyMove('standard',f,'a2a8',[],f,s).status,'active');assert.equal(applyMove('standard',f,'a2a8',[{check:true,color:'white',fen:f}],f,s).reason,'check_limit');
 s=settings('three-check','solo',{checksToWin:1});assert.equal(applyMove('three-check',f,'a2a8',[],f,s).winner,'white');
 f='4k3/8/8/8/8/4K3/7P/8 w - - 0 1';s=settings('standard','solo',{winCondition:'king-center'});assert.equal(applyMove('standard',f,'e3e4',[],f,s).reason,'king_center');
});
test('chosen Chess960 index and per-bot targets persist',()=>{
 const s=settings('chess960','bots',{chess960Index:518,botElo:1000,botEloByColor:{white:700,black:1800}});
 assert.equal(fenOf(position('chess960',undefined,s)),fenOf(position('chess960',chess960Fen(518))));assert.equal(botStrength(s,'white'),700);assert.equal(botStrength(s,'black'),1800);
});
test('adaptive targets use custom multiplier, minimum, maximum, and baseline',()=>{
 const s=settings('materialfish','solo',{materialMultiplier:200,minimumElo:10,maximumElo:9000});assert.equal(strengthTarget('materialfish',position('materialfish',undefined,s)),7800);
 const f='4k3/8/8/8/8/8/7P/4K3 w - - 0 1';assert.equal(strengthTarget('materialfish',position('materialfish',f,s)),10);
 const r=settings('reversefish','solo',{startingMaterial:40,materialMultiplier:150,maximumElo:6000});assert.equal(strengthTarget('reversefish',position('reversefish',undefined,r)),150);
});
test('clock is per seat, decreases only current player and clamps at zero',()=>{
 const s=settings('four-player','bots',{timeSeconds:60,incrementSeconds:2}),c=newClocks(getMode('four-player'),s);assert.deepEqual(c,{red:60000,blue:60000,yellow:60000,green:60000});assert.equal(elapsedClocks(c,'red',1000,1200).red,59800);assert.equal(elapsedClocks(c,'red',1000,90000).red,0);assert.equal(c.red,60000);
});
test('four-player promotion rank and promotion piece can be changed',()=>{
 const s=settings('four-player','solo',{promotionRank:9,promotion:'rook'}),p={four:true,turn:'blue',alive:['red','blue'],eliminated:[],ply:0,settings:s,board:{d1:{color:'red',role:'king'},a7:{color:'blue',role:'king'},h7:{color:'blue',role:'pawn'}}};
 assert.deepEqual(fourMoves(p).filter(x=>x.startsWith('h7-i7')),['h7-i7r']);const r=fourApply(p,'h7-i7r');assert.equal(fourRead(r.fen,s).board.i7.role,'rook');
});
test('four-player timeout removes only timed-out army and advances to next player',()=>{
 const s=settings('four-player','bots',{timeSeconds:60}),p=position('four-player',undefined,s),r=timeoutFour(fourFen(p),s),q=fourRead(r.fen,s);assert.equal(r.status,'active');assert.deepEqual(q.alive,['blue','yellow','green']);assert.equal(q.turn,'blue');assert.equal(r.move.eliminated[0].reason,'timeout');assert(!Object.values(q.board).some(x=>x.color==='red'));
});
