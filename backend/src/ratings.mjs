const PROVIDERS=['chess.com','lichess'];
export function validProvider(p){return PROVIDERS.includes(p);}
export function normalizeUsername(name){if(typeof name!=='string'||!/^[A-Za-z0-9_-]{2,30}$/.test(name))throw Error('Use a valid public chess username.');return name.toLowerCase();}
const rating=v=>Number.isInteger(v)&&v>0&&v<=10000?v:null;
const nonnegative=v=>Number.isInteger(v)&&v>=0&&v<=100000000?v:null;
const CHESS_MODES={chess_bullet:'bullet',chess_blitz:'blitz',chess_rapid:'rapid',chess_daily:'daily',chess960_daily:'chess960_daily'};
const LICHESS_MODES=['ultraBullet','bullet','blitz','rapid','classical','correspondence','chess960','crazyhouse','atomic','antichess','horde','kingOfTheHill','racingKings','threeCheck'];
export function parseRatings(provider,username,json){
 const name=normalizeUsername(username),ratings={};
 if(!json||typeof json!=='object'||Array.isArray(json))throw Error('Invalid public provider response.');
 if(provider==='chess.com'){
  for(const [key,mode] of Object.entries(CHESS_MODES)){
   const x=json[key],r=rating(x?.last?.rating);if(!r)continue;
   const count=x.record?['win','loss','draw'].map(k=>nonnegative(x.record[k])):[];
   ratings[mode]={rating:r,games:count.length&&count.every(n=>n!==null)?count.reduce((a,b)=>a+b,0):null,provisional:null,lastRatedAt:nonnegative(x.last.date)===null?null:x.last.date*1000};
  }
 }else if(provider==='lichess'){
  if(!json.perfs||typeof json.perfs!=='object')throw Error('Invalid Lichess result.');
  for(const mode of LICHESS_MODES){const x=json.perfs[mode],r=rating(x?.rating),games=nonnegative(x?.games);if(!r||games===null||games===0)continue;ratings[mode]={rating:r,games,provisional:!!x.prov,lastRatedAt:null};}
 }else throw Error('Unsupported rating provider.');
 return {provider,username:name,profileUrl:provider==='chess.com'?'https://www.chess.com/member/'+name:'https://lichess.org/@/'+name,ratings,ownershipVerified:false};
}
export async function fetchRatings(provider,name,fetcher=fetch){
 if(!validProvider(provider))throw Error('unsupported_provider');
 const username=normalizeUsername(name),url=provider==='chess.com'?'https://api.chess.com/pub/player/'+encodeURIComponent(username)+'/stats':'https://lichess.org/api/user/'+encodeURIComponent(username);
 let res;try{res=await fetcher(url,{headers:{Accept:'application/json','User-Agent':'UnrealChess/0.4 (+https://unrealchess.space)'},redirect:'error',signal:AbortSignal.timeout(8000)});}catch{throw Error('provider_unavailable');}
 if(res.status===404)throw Error('provider_not_found');
 if(res.status===429)throw Error('provider_rate_limited');
 if(!res.ok)throw Error('provider_unavailable');
 try{const t=await res.text();if(t.length>1048576)throw Error();return parseRatings(provider,username,JSON.parse(t));}catch{throw Error('provider_unavailable');}
}
