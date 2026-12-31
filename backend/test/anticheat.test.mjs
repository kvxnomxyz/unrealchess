import test from 'node:test';import assert from 'node:assert/strict';
import {analyseTiming,validEngineCheck,FLAG_SCORE} from '../src/anticheat.mjs';
const game=(times,extra={})=>times.flatMap((ms,i)=>[{color:'white',uci:'e2e4',ms,...(extra[i]||{})},{color:'black',uci:'e7e5',ms:4000+i*900,...(extra['b'+i]||{})}]);
// Seeded, so a failure is repeatable.
const rng=s=>()=>{s=(s*1664525+1013904223)>>>0;return s/2**32;};
test('even timing is flagged',()=>{const r=rng(3),a=analyseTiming(game(Array.from({length:30},()=>6000+r()*1500)),'white');assert(a.score>=FLAG_SCORE);assert(a.signals.some(s=>s.id==='steady-rhythm'));});
test('instant replies are flagged',()=>{assert(analyseTiming(game(Array(20).fill(90)),'white').signals.some(s=>s.id==='instant-replies'));});
test('human-like timing is rarely flagged',()=>{const r=rng(11);let flagged=0;for(let g=0;g<500;g++){const times=Array.from({length:35},()=>{const z=Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r());return Math.exp(Math.log(5000)+z*.8)+r()*1800;});if(analyseTiming(game(times),'white').score>=FLAG_SCORE)flagged++;}assert(flagged<=2,'flagged '+flagged);});
test('fast blitz play is not flagged',()=>{const r=rng(5);assert.equal(analyseTiming(game(Array.from({length:40},()=>500+r()*2200)),'white').score,0);});
test('short games, old games and the other colour are ignored',()=>{assert.equal(analyseTiming(game(Array(12).fill(90)),'white').score,0);assert.equal(analyseTiming(game(Array(30).fill(undefined)),'white').score,0);assert.equal(analyseTiming(game(Array(30).fill(6000)),'black').score,0);});
test('slow recaptures add to the score',()=>{const x={};for(const i of [8,12,16]){x['b'+(i-1)]={uci:'d7d5',capture:'pawn'};x[i]={uci:'e4d5',capture:'pawn'};}assert(analyseTiming(game(Array(25).fill(6000),x),'white').signals.some(s=>s.id==='slow-recaptures'));});
test('engine checks are validated',()=>{assert.deepEqual(validEngineCheck({moves:20,matchPercent:91.4,averageLoss:8.2,depth:12}),{moves:20,matchPercent:91,averageLoss:8,depth:12});for(const bad of [null,{},{moves:1,matchPercent:101,averageLoss:1,depth:12},{moves:1,matchPercent:NaN,averageLoss:1,depth:12}])assert.throws(()=>validEngineCheck(bad));});
