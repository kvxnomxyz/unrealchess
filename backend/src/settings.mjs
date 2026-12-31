// Validation and UI schema share one source of truth. No arbitrary rule scripts.
const int=(key,label,min,max,value,extra={})=>({key,label,type:'integer',min,max,default:value,...extra});
const bool=(key,label,value)=>({key,label,type:'boolean',default:value});
const select=(key,label,options,value)=>({key,label,type:'select',options,default:value});
const PROMOTIONS=['any','queen','rook','bishop','knight'];
export function botSeats(mode,kind){return kind==='bots'?[...mode.colors]:kind==='solo'?mode.colors.slice(1):[];}
export function supportedKind(mode,kind){return ['human','solo','bots'].includes(kind)&&!!mode[kind];}
export function settingsFields(mode,kind){
 if(!mode||!supportedKind(mode,kind))throw Error('unsupported_mode');
 const four=mode.rules==='four-player',orthodox=mode.rules==='chess',adaptive=['materialfish','reversefish'].includes(mode.id);
 const bots=botSeats(mode,kind),maxMoves=four?240:600;
 const f=[
  int('timeSeconds','Time per player (seconds; 0 = untimed)',0,7200,0),
  int('incrementSeconds','Increment per move (seconds)',0,60,0),
  int('moveLimit','Maximum total half-moves',10,maxMoves,maxMoves)
 ];
 if(bots.length&&!adaptive&&mode.id!=='guessyfish'){
  f.push(int('botElo','Default bot strength target',5,3900,mode.defaultBotElo??1500));
  f.push({key:'botEloByColor',label:'Individual bot strength targets',type:'color-integer-map',colors:bots,min:5,max:3900,default:{}});
 }
 if(adaptive){
  f.push(int('materialMultiplier','Strength per material point',1,500,100),int('minimumElo','Minimum target / lone king strength',5,3900,5),int('maximumElo','Maximum adaptive target',5,10000,3900));
  if(mode.id==='reversefish')f.push(int('startingMaterial','Material baseline for Reversefish',1,100,39));
 }
 if(mode.id==='gamblefish')f.push(int('blunderChance','Chance of deliberately blundering (%)',0,100,10));
 if(mode.id==='guessyfish')f.push({key:'guessNumber',label:'Your secret number (1–10000)',type:'nullable-integer',min:1,max:10000,default:null,required:true,placeholder:'Enter a number'});
 if(mode.id==='chess960')f.push({key:'chess960Index',label:'Starting position number (null = random)',type:'nullable-integer',min:0,max:959,default:null});
 if(orthodox){
  const victory=mode.checksToWin?'checks':mode.captureWins?'first-capture':mode.queenWins?'queen-capture':mode.promotionWins?'first-promotion':'checkmate';
  f.push(bool('allowCastling','Allow castling',!mode.noCastle),bool('allowEnPassant','Allow en passant',!mode.noEp),bool('pawnDoubleStep','Allow initial two-square pawn step',!mode.singleStep),bool('mandatoryCapture','Mandatory capture when available',!!mode.mustCapture));
  f.push(select('promotion','Allowed promotions',PROMOTIONS,mode.onlyPromotion||'any'));
  f.push(select('winCondition','Victory condition',['checkmate','checks','first-capture','queen-capture','first-promotion','king-center'],victory),int('checksToWin','Checks needed (if victory = checks)',1,10,mode.checksToWin||3,{showWhen:{winCondition:'checks'}}));
 }else if(mode.rules==='3check'){
  f.push(int('checksToWin','Checks needed to win',1,10,3));
 }else if(four){
  f.push(select('promotion','Allowed promotions',PROMOTIONS,'any'),int('promotionRank','Pawn promotion at relative rank',6,14,8),bool('stalemateEndsGame','Stalemate draws the whole match',false));
 }
 return f;
}
export function defaultsFor(mode,kind){return Object.fromEntries(settingsFields(mode,kind).map(f=>[f.key,structuredClone(f.default)]));}
export function validateSettings(mode,kind,input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('settings must be an object');
 const fields=settingsFields(mode,kind),defs=new Map(fields.map(f=>[f.key,f])),out=defaultsFor(mode,kind);
 for(const [key,value] of Object.entries(input)){
  const f=defs.get(key);if(!f)throw Error('Unsupported setting: '+key);
  if(f.type==='integer'||f.type==='nullable-integer'){
   if(value===null&&f.type==='nullable-integer'){out[key]=null;continue;}
   if(!Number.isInteger(value)||value<f.min||value>f.max)throw Error(key+' must be an integer from '+f.min+' to '+f.max);
  }else if(f.type==='boolean'){if(typeof value!=='boolean')throw Error(key+' must be true or false');}
  else if(f.type==='select'){if(!f.options.includes(value))throw Error('Invalid '+key);}
  else if(f.type==='color-integer-map'){
   if(!value||typeof value!=='object'||Array.isArray(value))throw Error(key+' must be an object');
   for(const [color,n] of Object.entries(value))if(!f.colors.includes(color)||!Number.isInteger(n)||n<f.min||n>f.max)throw Error('Invalid bot strength for '+color);
   out[key]=Object.fromEntries(Object.entries(value));continue;
  }
  out[key]=value;
 }
 if(out.timeSeconds>0&&out.timeSeconds<10)throw Error('Time must be zero or at least 10 seconds.');
 if(out.timeSeconds===0&&out.incrementSeconds>0)throw Error('Increment requires a timed game.');
 if(out.minimumElo!==undefined&&out.maximumElo<out.minimumElo)throw Error('Maximum target must not be below minimum target.');
 return out;
}
export function botStrength(settings,color){return settings?.botEloByColor?.[color]??settings?.botElo??1500;}
export function newClocks(mode,settings){return settings.timeSeconds?Object.fromEntries(mode.colors.map(c=>[c,settings.timeSeconds*1000])):null;}
export function elapsedClocks(clocks,turn,startedAt,at){if(!clocks)return null;const c={...clocks};if(startedAt!==null&&startedAt!==undefined&&turn in c)c[turn]=Math.max(0,c[turn]-Math.max(0,at-startedAt));return c;}
