import test from 'node:test';import assert from 'node:assert/strict';
import {expectedScore,kFactor,ratingChange,searchRange,placementLoss,lossToElo,placementRating,RATING_FLOOR,PLACEMENT_CAP} from '../src/rated.mjs';
test('Elo: even game, upset, favourite, draw',()=>{
 assert.equal(expectedScore(1000,1000),.5);assert.equal(ratingChange(1000,1000,1,30),10);assert.equal(ratingChange(1000,1000,0,30),-10);assert.equal(ratingChange(1000,1000,.5,30),0);
 assert(ratingChange(1000,1400,1,30)>ratingChange(1000,1000,1,30));assert(ratingChange(1400,1000,1,30)<=2);assert(ratingChange(1000,1400,.5,30)>0);
 assert.equal(ratingChange(800,900,1,50),-ratingChange(900,800,0,50));
});
test('new ratings move faster and never fall under the floor',()=>{assert(kFactor(0)>kFactor(10)&&kFactor(10)>kFactor(30));assert.equal(ratingChange(RATING_FLOOR,100,0,0),0);assert.equal(110+ratingChange(110,100,0,0),RATING_FLOOR);});
test('search widens, then opens up',()=>{assert.equal(searchRange(0),100);assert.equal(searchRange(20000),300);assert.equal(searchRange(89000),600);assert.equal(searchRange(90000),null);assert.equal(searchRange(-5),100);});
const m=(bestCp,playedCp,o={})=>({color:'white',bestCp,playedCp,forced:false,classification:'good',...o});
test('loss skips the opponent, forced moves, timeouts and decided positions',()=>{
 assert.deepEqual(placementLoss({moves:[m(50,0),m(0,-100),m(0,-900,{color:'black'}),m(0,-900,{forced:true}),m(0,0,{classification:'event'}),m(29000,1200),m(-1500,-3000)]}),{moves:2,averageLoss:75});
 assert.deepEqual(placementLoss({moves:[m(29000,0)]}),{moves:1,averageLoss:1000});assert.deepEqual(placementLoss(null),{moves:0,averageLoss:null});
});
const set=(loss,scores,moves=30)=>[300,550,900].map((elo,i)=>({elo,score:scores[i],averageLoss:loss,moves}));
test('placement rises with better moves and better results',()=>{
 const a=placementRating(set(195,[.5,0,0])).rating,b=placementRating(set(125,[1,1,0])).rating,c=placementRating(set(56,[1,1,1])).rating,d=placementRating(set(12,[1,1,1])).rating;
 assert(a<b&&b<c&&c<d);assert(a>150&&a<500,String(a));assert(b>600&&b<900,String(b));assert(c>1000&&c<1300,String(c));assert(d>1300&&d<=PLACEMENT_CAP,String(d));
 assert(placementRating(set(100,[1,1,1])).rating>placementRating(set(100,[0,0,0])).rating);
});
test('three instant resignations give a low but valid rating',()=>{const r=placementRating([300,550,900].map(elo=>({elo,score:0,averageLoss:null,moves:0})));assert(r.rating>=RATING_FLOOR&&r.rating<500,String(r.rating));assert.equal(r.averageLoss,null);assert.equal(lossToElo(5000),RATING_FLOOR);});
