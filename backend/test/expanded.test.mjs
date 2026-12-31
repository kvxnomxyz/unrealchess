import test from 'node:test';
import assert from 'node:assert/strict';
import {MODES,position,fenOf,legalMoves,applyMove,chess960Fen,chooseBotMove,boardMaterial,boardView,boardInfo,isChecked} from '../src/rules.mjs';
import {fourStart,fourMoves,fourApply,fourCheck,fourRead,fourFen,FOUR_MASK} from '../src/fourplayer.mjs';

test('37 unique, usable mode identifiers with requested bot configurations',()=>{
 assert.equal(MODES.length,37);assert.equal(new Set(MODES.map(m=>m.id)).size,37);
 for(const id of ['standard','chess960','four-player']){let m=MODES.find(m=>m.id===id);assert(m.solo);assert(m.bots);}
});
test('all 960 positions are unique and have correct bishop, queen, king, and rook placement',()=>{
 const seen=new Set();
 for(let i=0;i<960;i++){
  const f=chess960Fen(i),p=position('chess960',f),back=Object.entries(boardView(p)).filter(([s])=>s.endsWith('1')).sort().map(([,x])=>x.role);
  assert.equal(back.length,8);const bs=back.flatMap((x,i)=>x==='bishop'?[i]:[]),rs=back.flatMap((x,i)=>x==='rook'?[i]:[]);assert.equal(bs.length,2);assert.notEqual(bs[0]%2,bs[1]%2);assert(rs[0]<back.indexOf('king')&&rs[1]>back.indexOf('king'));assert.equal(back.filter(x=>x==='queen').length,1);assert(legalMoves(p).length>0);seen.add(f);
 }assert.equal(seen.size,960);assert.throws(()=>chess960Fen(960));
});
test('Chess960 king-to-rook castling moves both king and rook, including an adjacent rook',()=>{
 let f='4k3/8/8/8/8/8/8/RK5R w AH - 0 1';let p=position('chess960',f);assert(legalMoves(p).includes('b1h1'));assert(legalMoves(p).includes('b1a1'));
 let r=applyMove('chess960',f,'b1h1'),b=boardView(position('chess960',r.fen));assert.equal(b.g1.role,'king');assert.equal(b.f1.role,'rook');assert.equal(r.move.san,'O-O');
 r=applyMove('chess960',f,'b1a1');b=boardView(position('chess960',r.fen));assert.equal(b.c1.role,'king');assert.equal(b.d1.role,'rook');
});
test('no castling and no en-passant are actually enforced',()=>{
 const castles='r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';assert(!legalMoves(position('no-castling',castles)).includes('e1g1'));assert.throws(()=>applyMove('no-castling',castles,'e1g1'));
 const ep='4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1';assert(legalMoves(position('standard',ep)).includes('e5d6'));assert(!legalMoves(position('no-en-passant',ep)).includes('e5d6'));assert.throws(()=>applyMove('no-en-passant',ep,'e5d6'));
});
test('single step pawns cannot double move; mandatory capture preserves check legality',()=>{
 assert.equal(legalMoves(position('single-step')).length,12);assert.throws(()=>applyMove('single-step',fenOf(position('single-step')),'e2e4'));
 const f='4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';assert.deepEqual(legalMoves(position('must-capture',f)),['e4d5']);assert.throws(()=>applyMove('must-capture',f,'e4e5'));
});
test('first and fifth checks finish, with ordinary fourth check nonterminal',()=>{
 const f='4k3/8/8/8/8/8/R7/4K3 w - - 0 1';assert.equal(applyMove('one-check',f,'a2a8').winner,'white');
 const h=Array.from({length:3},()=>({check:true,color:'white',fen:f}));
 const fourth=applyMove('five-check',f,'a2a8',h,f);assert.equal(fourth.status,'active');
 h.push({check:true,color:'white',fen:f});const fifth=applyMove('five-check',f,'a2a8',h,f);assert.equal(fifth.winner,'white');assert.equal(fifth.reason,'check_limit');
 assert.equal(applyMove('one-check','4k3/8/8/8/8/8/B7/4K3 w - - 0 1','a2f7').winner,'white');
});
test('first blood, queen hunt and promotion race really end on their win conditions',()=>{
 assert.equal(applyMove('first-blood','4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1','e4d5').reason,'first_capture');
 assert.equal(applyMove('queen-hunt','4k3/8/8/8/3q4/4P3/8/4K3 w - - 0 1','e3d4').reason,'queen_captured');
 assert.equal(applyMove('promotion-race','4k3/P7/8/8/8/8/7p/4K3 w - - 0 1','a7a8q').reason,'first_promotion');
});
test('promotion constraints forbid every other promotion',()=>{
 const f='4k3/P7/8/8/8/8/7p/4K3 w - - 0 1';
 for(const [id,allowed,forbidden] of [['knight-promotion','a7a8n','a7a8q'],['queen-promotion','a7a8q','a7a8n']]){
  assert.deepEqual(legalMoves(position(id,f)).filter(x=>x.startsWith('a7a8')),[allowed]);assert.throws(()=>applyMove(id,f,forbidden));assert.equal(applyMove(id,f,allowed).move.uci,allowed);
 }
});
test('every army, odds and Dunsany preset contains the promised pieces',()=>{
 for(const [id,role] of [['knight-army','knight'],['bishop-army','bishop'],['rook-army','rook']])for(const color of ['white','black'])assert.equal(Object.values(boardView(position(id))).filter(x=>x.color===color&&x.role===role).length,7);
 assert.equal(boardMaterial(position('queenless'),'white'),30);
 assert.equal(boardMaterial(position('pawn-endgame'),'white'),8);
 assert.equal(boardMaterial(position('knight-odds'),'white'),36);
 assert.equal(boardMaterial(position('rook-odds'),'white'),34);
 assert.equal(boardMaterial(position('queen-odds'),'white'),30);
 let p=position('dunsany');assert.equal(boardMaterial(p,'white'),32);assert.equal(p.turn,'black');
});
test('four-player board has 160 playable squares and 64 pieces; rotation and turns legal',()=>{
 let p=fourStart();assert.equal(FOUR_MASK.length,160);assert.equal(Object.keys(p.board).length,64);assert(!FOUR_MASK.includes('a1'));assert(FOUR_MASK.includes('g7'));assert.equal(p.turn,'red');assert(fourMoves(p).includes('d2-d4'));assert.throws(()=>fourApply(p,'d2-a1'));
 const first=fourApply(p,'d2-d4');p=fourRead(first.fen);assert.equal(p.turn,'blue');assert.equal(p.board.d4.color,'red');assert(!fourMoves(p).includes('d4-d5'));assert(fourMoves(p).includes('b11-d11'));p=fourRead(fourApply(p,'b11-d11').fen);assert.equal(p.turn,'yellow');assert.deepEqual(boardInfo(p).alive,['red','blue','yellow','green']);
});
test('four-player cannot expose its king and checkmates eliminate an army',()=>{
 let p={four:true,turn:'red',alive:['red','blue'],eliminated:[],ply:0,board:{d1:{color:'blue',role:'king'},f3:{color:'red',role:'king'},e3:{color:'red',role:'queen'}}};
 let r=fourApply(p,'e3-e2');assert.equal(r.status,'finished');assert.equal(r.winner,'red');assert.equal(r.reason,'last_survivor');assert.equal(r.move.eliminated[0].reason,'checkmate');assert(!fourRead(r.fen).board.d1);
 p={four:true,turn:'red',alive:['red','blue'],eliminated:[],ply:0,board:{d1:{color:'red',role:'king'},d3:{color:'red',role:'rook'},d8:{color:'blue',role:'rook'},h10:{color:'blue',role:'king'}}};
 assert(!fourMoves(p).includes('d3-e3'));assert.throws(()=>fourApply(p,'d3-e3'));
});
test('four-player pawns rotate their attacks and promote on their own eighth rank',()=>{
 const p={four:true,turn:'blue',alive:['red','blue'],eliminated:[],ply:0,board:{d1:{color:'red',role:'king'},a7:{color:'blue',role:'king'},g7:{color:'blue',role:'pawn'}}};
 assert(fourMoves(p).includes('g7-h7q'));const r=fourApply(p,'g7-h7q');assert.equal(fourRead(r.fen).board.h7.role,'queen');
});
test('bot moves are legal across every mode for up to 24 consecutive plies',()=>{
 for(const mode of MODES){let p=position(mode.id),start=fenOf(p),f=start,h=[];
  for(let turn=0;turn<24;turn++){
   const uci=chooseBotMove(mode.id,f,h);assert(uci,mode.id);assert(legalMoves(position(mode.id,f)).includes(uci),mode.id+' '+uci);
   const result=applyMove(mode.id,f,uci,h,start);h.push(result.move);f=result.fen;if(result.status==='finished')break;
  }assert(h.length>0,mode.id);
 }
});
