// Timing patterns in finished human games. A flag asks an admin to look; it is never proof and never bans.
// `ms` is measured by the server: time from the opponent's move being saved to this move being saved.
export const FLAG_SCORE=40;
const OPENING=5;
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const median=a=>{const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const target=uci=>(/^(?:[PNBRQ]@|[a-h][1-8])([a-h][1-8])/.exec(uci)||[])[1];
export function analyseTiming(history,color){
 const own=history.map((m,i)=>({...m,prev:history[i-1]})).filter(m=>m.color===color&&Number.isFinite(m.ms)&&m.uci!=='timeout').slice(OPENING);
 const times=own.map(m=>m.ms),signals=[];
 if(times.length<8)return {moves:times.length,meanMs:null,variation:null,score:0,signals};
 const avg=mean(times),mid=median(times),variation=Math.sqrt(mean(times.map(t=>(t-avg)**2)))/avg;
 const add=(id,points,detail)=>signals.push({id,points,detail});
 // The site shows a move after up to about two seconds, so replies this quick need a script.
 const instant=times.filter(t=>t<250).length;
 if(instant>=5&&instant/times.length>=.3)add('instant-replies',50,instant+' of '+times.length+' moves came within a quarter of a second');
 // People speed up and slow down. Copying from an engine tends to take the same time every move.
 if(times.length>=12&&avg>=2500){
  if(variation<.22)add('steady-rhythm',45,'Almost the same time on every move');
  else if(variation<.32)add('steady-rhythm',25,'Unusually even time on each move');
 }
 if(times.length>=15&&mid>=3500&&Math.min(...times)>mid*.6)add('no-quick-moves',20,'Never played a quick move, even an obvious one');
 const recaptures=own.filter(m=>m.capture&&m.prev?.capture&&target(m.uci)&&target(m.uci)===target(m.prev.uci)).map(m=>m.ms);
 if(recaptures.length>=3&&mid>=3500&&mean(recaptures)>=mid*.85)add('slow-recaptures',15,'Simple recaptures took as long as hard moves');
 return {moves:times.length,meanMs:Math.round(avg),variation:Math.round(variation*100)/100,score:Math.min(100,signals.reduce((n,s)=>n+s.points,0)),signals};
}
const between=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export function validEngineCheck(e){
 if(!e||typeof e!=='object'||!Number.isInteger(e.moves)||!between(e.moves,0,600)||!between(e.matchPercent,0,100)||!between(e.averageLoss,0,60000)||!Number.isInteger(e.depth)||!between(e.depth,6,18))throw Error('Invalid engine check.');
 return {moves:e.moves,matchPercent:Math.round(e.matchPercent),averageLoss:Math.round(e.averageLoss),depth:e.depth};
}
