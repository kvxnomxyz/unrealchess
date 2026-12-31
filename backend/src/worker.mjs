import {MODES,getMode,position,fenOf,boardView,boardMaterial,legalMoves,strengthTarget,applyMove,isEnded,isChecked,occupiedCount,boardInfo,checksGiven,chooseBotMove,effectiveRule,timeoutFour} from './rules.mjs';
import {uuid,randomToken,hash,validUsername,validPassword,passwordHash,equal,bearer,validToken,contentType} from './security.mjs';
import * as bindb from './bindb.mjs';
import {isPersonality,initialPersonality,advancePersonality,botTarget,publicBotState,snapshot,isBlackIntent,choosePersonality} from './personalities.mjs';
import {analyseTiming,validEngineCheck,FLAG_SCORE} from './anticheat.mjs';
import {normalizeReview} from './review.mjs';
import {validProvider,normalizeUsername,fetchRatings} from './ratings.mjs';
import {settingsFields,defaultsFor,validateSettings,botSeats,supportedKind,botStrength,newClocks,elapsedClocks} from './settings.mjs';
import {poolOf,ANY_MOD,PLACEMENT_ELO,RATED_CLOCKS,FIRST_MOVE_MS,ratingChange,searchRange,placementLoss,placementRating} from './rated.mjs';

const API='0.8.0', DAY=86400000;
class HttpError extends Error{constructor(status,code,message){super(message);this.status=status;this.code=code;}}
const bad=(status,code,message)=>{throw new HttpError(status,code,message)}
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const row=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const rows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
const exec=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const changes=r=>r.meta?.changes??0;
const now=()=>Date.now();
const accountView=a=>({id:a.id,username:a.username,guest:!!a.guest,avatarUrl:a.avatar_id?'/v1/avatars/'+a.id:null,rating:a.rating??null,modRating:a.mod_rating??null,...(a.is_admin?{admin:true}:{})});
const banned=()=>bad(403,'banned','This account has been banned for unfair play.');
function originAllowed(req,env){const o=req.headers.get('Origin');return !o||String(env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).includes(o)}
function cors(req,res){const o=req.headers.get('Origin');if(o){res.headers.set('Access-Control-Allow-Origin',o);res.headers.append('Vary','Origin');}res.headers.set('Access-Control-Allow-Methods','GET,POST,PUT,DELETE,OPTIONS');res.headers.set('Access-Control-Allow-Headers','Content-Type,Authorization');res.headers.set('Access-Control-Max-Age','600');return res}
async function boundedBody(req,max=16384){const len=req.headers.get('content-length');if(len&&Number(len)>max)bad(413,'body_too_large','Request body is too large.');if(!req.body)bad(400,'missing_body','Request body required.');const reader=req.body.getReader(),pieces=[];let total=0;try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();bad(413,'body_too_large','Request body is too large.')}pieces.push(value)}}finally{reader.releaseLock()}const merged=new Uint8Array(total);let n=0;for(const x of pieces){merged.set(x,n);n+=x.length}return merged;}
async function body(req,max=16384){if(!(req.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))bad(415,'content_type','Use application/json.');const bytes=await boundedBody(req,max);try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v}catch{bad(400,'invalid_json','Expected a JSON object.')}}
async function rate(env,key,limit,windowMs){const date=now();const k=await hash(key);const result=await row(env.DB,'INSERT INTO limits(key,count,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset_at<=? THEN 1 ELSE count+1 END,reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END RETURNING count',k,date+windowMs,date,date);if(!result||result.count>limit)bad(429,'rate_limited','Too many requests. Try again later.')}
function ip(req){return req.headers.get('CF-Connecting-IP')||'local'}
async function authenticated(req,env){const token=bearer(req);if(!validToken(token))bad(401,'unauthorized','Sign in or create a guest session.');const h=await hash(token);const a=await row(env.DB,'SELECT a.*,s.token_hash,r.rating,COALESCE(r.mod_rating,r.start_rating) AS mod_rating FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN ratings r ON r.account_id=a.id WHERE s.token_hash=? AND s.expires_at>?',h,now());if(!a)bad(401,'unauthorized','Session invalid or expired.');if(a.banned_at&&new URL(req.url).pathname!=='/v1/auth/logout')banned();return a}
async function session(env,a){const token=randomToken(),expiresAt=now()+(a.guest?DAY:7*DAY);await exec(env.DB,'INSERT INTO sessions(token_hash,account_id,expires_at) VALUES(?,?,?)',await hash(token),a.id,expiresAt);return {token,expiresAt,account:accountView(a)}}
async function createAuth(req,env,route){const d=await body(req);await rate(env,'auth:'+ip(req),20,60*1000);if(route==='guest'){const id=uuid();const username='Guest_'+id.slice(0,8);const a={id,username,guest:1};await exec(env.DB,'INSERT INTO accounts(id,username,guest,created_at) VALUES(?,?,1,?)',id,username,now());return json(await session(env,a),201)}
if(!validUsername(d.username)||!validPassword(d.password))bad(400,'invalid_credentials','Username: 3–24 letters, numbers or underscores. Password: 12–128 characters.');const key=d.username.toLowerCase();await rate(env,'auth-name:'+key+':'+ip(req),8,5*60*1000);
// The admin name is reserved: the source is public, so the name alone must not grant admin.
const isAdmin=route==='register'&&!!env.ADMIN_USERNAME&&key===String(env.ADMIN_USERNAME).toLowerCase();
if(isAdmin&&(!env.ADMIN_SETUP_CODE||typeof d.setupCode!=='string'||!equal(await hash(d.setupCode.trim()),await hash(env.ADMIN_SETUP_CODE))))bad(403,'setup_code_required','This name is reserved. Enter its setup code to register it.');
if(route==='register'){const existing=await row(env.DB,'SELECT id FROM accounts WHERE username_key=?',key);if(existing)bad(409,'username_taken','Username is unavailable.');const p=await passwordHash(d.password);const id=uuid();try{await exec(env.DB,'INSERT INTO accounts(id,username,username_key,salt,password_hash,guest,created_at,is_admin) VALUES(?,?,?,?,?,0,?,?)',id,d.username,key,p.salt,p.password_hash,now(),isAdmin?1:0)}catch{bad(409,'username_taken','Username is unavailable.')}return json(await session(env,{id,username:d.username,guest:0,is_admin:isAdmin?1:0}),201)}
const a=await row(env.DB,'SELECT a.*,r.rating,COALESCE(r.mod_rating,r.start_rating) AS mod_rating FROM accounts a LEFT JOIN ratings r ON r.account_id=a.id WHERE a.username_key=? AND a.guest=0',key);const check=await passwordHash(d.password,a?.salt||'00'.repeat(32));if(!a||!equal(check.password_hash,a.password_hash))bad(401,'invalid_credentials','Username or password is incorrect.');if(a.banned_at)banned();return json(await session(env,a));}
function owns(g,a){return g.white_id===a.id||g.black_id===a.id||g.creator_id===a.id}
function playerColor(g,a){return g.white_id===a.id?(g.mode==='four-player'?'red':'white'):g.black_id===a.id?'black':null}
function botColors(g){return botSeats(getMode(g.mode),g.kind)}
function gameSettings(g){return validateSettings(getMode(g.mode),g.kind,JSON.parse(g.settings_json||'{}'));}
function gameState(g){return g.bot_state_json?JSON.parse(g.bot_state_json):null;}
function gamePosition(g){return position(g.mode,g.fen,gameSettings(g),gameState(g));}
function gameClocks(g){return g.clocks_json?JSON.parse(g.clocks_json):null;}
function canControl(g,a){return (g.kind==='solo'||g.kind==='bots')&&g.creator_id===a.id}
// Runs once per finished human game. A failure here must never affect the game result.
async function scanGame(env,id){
 try{
  const g=await row(env.DB,'SELECT * FROM games WHERE id=?',id);if(!g||g.kind!=='human'||g.status!=='finished')return;
  const h=JSON.parse(g.history);
  for(const [color,account] of [['white',g.white_id],['black',g.black_id]]){
   if(!account)continue;const a=analyseTiming(h,color);if(a.score<FLAG_SCORE)continue;
   await exec(env.DB,'INSERT OR IGNORE INTO reports(game_id,account_id,score,signals_json,created_at,updated_at) VALUES(?,?,?,?,?,?)',id,account,a.score,JSON.stringify(a.signals),now(),now());
  }
 }catch{/* the game itself is already saved */}
}
async function reportPlayer(req,env,a,id){
 await body(req);const g=await getGame(env,id,a);if(g.kind!=='human'||g.status!=='finished'||!g.black_id)bad(409,'not_reportable','You can report an opponent after a game with another player ends.');
 const other=g.white_id===a.id?g.black_id:g.white_id;if(!other||other===a.id)bad(409,'not_reportable','There is no opponent to report.');
 await rate(env,'report:'+a.id,10,DAY);
 const color=other===g.white_id?'white':'black',t=analyseTiming(JSON.parse(g.history),color),at=now();
 await exec(env.DB,'INSERT INTO reports(game_id,account_id,score,signals_json,player_reported,created_at,updated_at) VALUES(?,?,?,?,1,?,?) ON CONFLICT(game_id,account_id) DO UPDATE SET player_reported=1',id,other,t.score,JSON.stringify(t.signals),at,at);
 return json({ok:true});
}
async function adminRoute(req,env,a,url){
 if(!a.is_admin)bad(404,'not_found','Endpoint not found.');
 const path=url.pathname,method=req.method;let m;
 if(method==='GET'&&path==='/v1/admin/reports'){
  const status=url.searchParams.get('status')||'open';if(!['open','cleared','confirmed'].includes(status))bad(400,'invalid_status','Unknown report status.');
  const list=await rows(env.DB,"SELECT r.*,g.mode,g.history,g.white_id,g.winner,g.reason,p.username,p.guest,p.banned_at,o.username AS opponent,(SELECT COUNT(*) FROM reports x WHERE x.account_id=r.account_id AND x.game_id<>r.game_id AND x.status<>'cleared') AS others FROM reports r JOIN games g ON g.id=r.game_id JOIN accounts p ON p.id=r.account_id LEFT JOIN accounts o ON o.id=CASE WHEN g.white_id=r.account_id THEN g.black_id ELSE g.white_id END WHERE r.status=? ORDER BY r.score+r.player_reported*20 DESC,r.updated_at DESC LIMIT 50",status);
  return json({reports:list.map(r=>{const color=r.white_id===r.account_id?'white':'black',t=analyseTiming(JSON.parse(r.history),color);return {gameId:r.game_id,accountId:r.account_id,username:r.username,guest:!!r.guest,banned:!!r.banned_at,opponent:r.opponent,color,mode:r.mode,winner:r.winner,reason:r.reason,score:r.score,signals:JSON.parse(r.signals_json),timing:{moves:t.moves,meanMs:t.meanMs,variation:t.variation},playerReported:!!r.player_reported,otherReports:r.others,engine:r.engine_json?JSON.parse(r.engine_json):null,status:r.status,createdAt:r.created_at};})});
 }
 if(method==='GET'&&(m=/^\/v1\/admin\/games\/([a-f0-9-]{36})$/.exec(path))){const g=await row(env.DB,"SELECT * FROM games WHERE id=? AND kind='human' AND status='finished'",m[1]);if(!g)bad(404,'game_not_found','Game not found.');return json(await gameView(env,g,a));}
 if(method==='POST'&&(m=/^\/v1\/admin\/reports\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(path))){
  const d=await body(req),r=await row(env.DB,'SELECT * FROM reports WHERE game_id=? AND account_id=?',m[1],m[2]);if(!r)bad(404,'report_not_found','Report not found.');
  const status=d.status??r.status;if(!['open','cleared','confirmed'].includes(status))bad(400,'invalid_status','Unknown report status.');
  let engine=r.engine_json;if(d.engine!==undefined){try{engine=JSON.stringify(validEngineCheck(d.engine));}catch(e){bad(400,'invalid_engine_check',e.message);}}
  await exec(env.DB,'UPDATE reports SET status=?,engine_json=?,updated_at=? WHERE game_id=? AND account_id=?',status,engine,now(),m[1],m[2]);return json({ok:true});
 }
 if(method==='GET'&&path==='/v1/admin/accounts'){
  const q=(url.searchParams.get('q')||'').trim();if(!/^[A-Za-z0-9_]{2,24}$/.test(q))bad(400,'invalid_search','Search with 2 to 24 letters, numbers or underscores.');
  const list=await rows(env.DB,"SELECT id,username,guest,is_admin,banned_at,created_at FROM accounts WHERE username LIKE ? ESCAPE '\\' ORDER BY username LIMIT 25",'%'+q.replaceAll('_','\\_')+'%');
  return json({accounts:list.map(x=>({id:x.id,username:x.username,guest:!!x.guest,admin:!!x.is_admin,banned:!!x.banned_at,createdAt:x.created_at}))});
 }
 if(method==='POST'&&(m=/^\/v1\/admin\/accounts\/([a-f0-9-]{36})\/ban$/.exec(path))){
  const d=await body(req);if(typeof d.banned!=='boolean')bad(400,'invalid_ban','Say whether the account is banned.');
  const p=await row(env.DB,'SELECT id,is_admin FROM accounts WHERE id=?',m[1]);if(!p)bad(404,'account_not_found','Account not found.');if(p.is_admin)bad(403,'admin_protected','Admins cannot be banned.');
  const at=now(),jobs=[env.DB.prepare('UPDATE accounts SET banned_at=? WHERE id=?').bind(d.banned?at:null,p.id)];
  // Free opponents who would otherwise wait for a player who cannot come back.
  if(d.banned)jobs.push(env.DB.prepare("UPDATE games SET winner=CASE WHEN status='waiting' THEN NULL WHEN white_id=?1 THEN 'black' ELSE 'white' END,reason=CASE WHEN status='waiting' THEN 'cancelled' ELSE 'banned' END,status='finished',turn_started_at=NULL,revision=revision+1,updated_at=?2 WHERE kind='human' AND status IN('active','waiting') AND (white_id=?1 OR black_id=?1)").bind(p.id,at));
  await env.DB.batch(jobs);return json({ok:true,banned:d.banned});
 }
 bad(404,'not_found','Endpoint not found.');
}
async function expireGame(env,g,at=now()){
 if(g.status!=='active'||!g.clocks_json||g.turn_started_at==null)return g;
 const settings=gameSettings(g),p=position(g.mode,g.fen,settings,gameState(g)),clocks=elapsedClocks(gameClocks(g),p.turn,g.turn_started_at,at);
 const h=JSON.parse(g.history),noShow=g.rated&&h.length<2&&at-g.turn_started_at>=FIRST_MOVE_MS;let next;
 if(clocks[p.turn]>0&&!noShow)return g;
 if(noShow)next={fen:g.fen,status:'finished',winner:null,reason:'cancelled'};else
 if(p.four){next=timeoutFour(g.fen,settings);h.push(next.move);if(h.length>=settings.moveLimit&&next.status==='active'){next.status='finished';next.winner=null;next.reason='move_limit';}}
 else{
  const other=p.turn==='white'?'black':'white',rule=effectiveRule(g.mode,settings);
  const draw=p.rules==='chess'&&!rule.checksToWin&&!rule.captureWins&&!rule.centerWins&&p.hasInsufficientMaterial(other);
  next={fen:g.fen,status:'finished',winner:draw?null:other,reason:draw?'timeout_draw':'timeout'};
 }
 await exec(env.DB,'UPDATE games SET fen=?,history=?,status=?,winner=?,reason=?,clocks_json=?,turn_started_at=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND status=?',next.fen,JSON.stringify(h),next.status,next.winner,next.reason,JSON.stringify(clocks),next.status==='active'?at:null,at,g.id,g.revision,'active');
 if(next.status==='finished')await scanGame(env,g.id);
 return await row(env.DB,'SELECT * FROM games WHERE id=?',g.id);
}
// Applies a finished rated game to both ratings exactly once. The guard and the marker share one transaction.
async function settleRating(env,g){
 if(!g.rated||g.status!=='finished'||g.rating_json)return g;
 try{
  const at=now(),counts=JSON.parse(g.history).length>=2&&!['cancelled','banned'].includes(g.reason);
  const pre=poolOf(g.mode)==='mod'?'mod_':'',current=pre?'COALESCE(mod_rating,start_rating)':'rating';
  const [w,b]=await Promise.all([g.white_id,g.black_id].map(id=>row(env.DB,'SELECT '+current+' AS rating,'+pre+'games AS games FROM ratings WHERE account_id=?',id)));
  const result={},jobs=[];
  if(counts&&w&&b)for(const [color,id,own,other] of [['white',g.white_id,w,b],['black',g.black_id,b,w]]){
   const score=g.winner===null?.5:g.winner===color?1:0,change=ratingChange(own.rating,other.rating,score,own.games);
   result[color]={before:own.rating,after:own.rating+change,change};
   jobs.push(env.DB.prepare('UPDATE ratings SET '+pre+'rating='+current+'+?,'+pre+'games='+pre+'games+1,'+pre+'wins='+pre+'wins+?,'+pre+'losses='+pre+'losses+?,'+pre+'draws='+pre+'draws+?,updated_at=? WHERE account_id=? AND EXISTS(SELECT 1 FROM games WHERE id=? AND rating_json IS NULL)').bind(change,score===1?1:0,score===0?1:0,score===.5?1:0,at,id,g.id));
  }
  jobs.push(env.DB.prepare('UPDATE games SET rating_json=? WHERE id=? AND rating_json IS NULL').bind(JSON.stringify(result),g.id));
  await env.DB.batch(jobs);return await row(env.DB,'SELECT * FROM games WHERE id=?',g.id);
 }catch{return g;/* tried again the next time the game is read */}
}
async function getGame(env,id,a){const g=await row(env.DB,'SELECT * FROM games WHERE id=?',id);if(!g||!owns(g,a))bad(404,'game_not_found','Game not found.');return settleRating(env,await expireGame(env,g));}
function preferredEngine(m,rule){return m.engine==='stockfish'&&m.rules==='chess'&&(rule.noEp||rule.singleStep||rule.mustCapture||rule.onlyPromotion||rule.checksToWin||rule.captureWins||rule.queenWins||rule.promotionWins||rule.centerWins)?'unreal-bot':m.engine;}
async function gameView(env,g,a){
 const settings=gameSettings(g),state=gameState(g),p=position(g.mode,g.fen,settings,state),m=getMode(g.mode),rule=effectiveRule(g.mode,settings),color=playerColor(g,a),bots=botColors(g),isBotTurn=bots.includes(p.turn);
 const canMove=g.status==='active'&&(canControl(g,a)||color===p.turn),humanCanMove=canMove&&color===p.turn&&!isBotTurn;
 const white=g.white_id?await row(env.DB,'SELECT a.id,a.username,a.guest,a.avatar_id,r.rating,COALESCE(r.mod_rating,r.start_rating) AS mod_rating FROM accounts a LEFT JOIN ratings r ON r.account_id=a.id WHERE a.id=?',g.white_id):null;
 const black=g.black_id?await row(env.DB,'SELECT a.id,a.username,a.guest,a.avatar_id,r.rating,COALESCE(r.mod_rating,r.start_rating) AS mod_rating FROM accounts a LEFT JOIN ratings r ON r.account_id=a.id WHERE a.id=?',g.black_id):null;
 if(poolOf(g.mode)==='mod')for(const p of [white,black])if(p)p.rating=p.mod_rating;
 const players={},material={},botTargets={},history=JSON.parse(g.history);
 for(const [i,c] of m.colors.entries()){
  const person=i===0?white:i===1?black:null;
  players[c]=person?accountView(person):bots.includes(c)?{id:null,username:(m.engine==='stockfish'?'Chess':m.name)+' Bot '+(i+1),bot:true}:null;
  material[c]=boardMaterial(p,c);if(bots.includes(c))botTargets[c]=state?botTarget(g.mode,state,settings):strengthTarget(g.mode,p,c)??botStrength(settings,c);
 }
 const info=boardInfo(p),at=now(),clocks=elapsedClocks(gameClocks(g),p.turn,g.status==='active'?g.turn_started_at:null,at);

 return {id:g.id,code:g.code,mode:g.mode,kind:g.kind,status:g.status,revision:g.revision,fen:g.fen,startFen:g.start_fen,board:boardView(p),turn:p.turn,check:isChecked(p),history:history.map(({ms,...m})=>m),winner:g.winner,reason:g.reason,material,targetElo:bots.length===1?botTargets[bots[0]]:null,botTargets,personality:m.personality??null,botState:publicBotState(state,p.turn),settings,clocks,serverNow:at,turnStartedAt:g.turn_started_at,pockets:p.pockets?{white:{...p.pockets.white},black:{...p.pockets.black}}:null,legalMoves:canMove?legalMoves(p):[],you:color,canMove,humanCanMove,isBotTurn:g.status==='active'&&isBotTurn,botColor:bots.length===1?bots[0]:null,botColors:bots,engine:preferredEngine(m,rule),serverBot:'unreal-bot',uciChess960:!!m.uciChess960,checkCounts:(rule.checksToWin||m.rules==='3check')?checksGiven(history):null,checksToWin:rule.checksToWin||(m.rules==='3check'?3:null),unrated:!g.rated,rated:!!g.rated,pool:poolOf(g.mode),placement:g.placement??null,ratingChange:g.rating_json&&g.rating_json!=='{}'?JSON.parse(g.rating_json):null,firstMoveBy:g.rated&&g.status==='active'&&history.length<2?g.turn_started_at+FIRST_MOVE_MS:null,players,...info,createdAt:g.created_at,updatedAt:g.updated_at};
}
async function createGame(req,env,a){
 const d=await body(req),m=getMode(d.mode),kind=d.kind;
 if(!m||!supportedKind(m,kind))bad(400,'unsupported_mode','Unsupported mode or opponent type.');
 let settings;try{settings=validateSettings(m,kind,d.settings===undefined?{}:d.settings);}catch(e){bad(400,'invalid_settings',e.message);}
 if(m.personality==='guess'&&!Number.isInteger(settings.guessNumber))bad(400,'invalid_settings','Enter a secret number from 1 to 10000.');
 if(d.fen!==undefined&&settings.chess960Index!==undefined&&settings.chess960Index!==null)bad(400,'invalid_settings','Choose either a Chess960 index or a custom FEN.');
 await rate(env,'game-create:'+a.id,30,DAY);
 let start;try{
  if(d.fen!==undefined){if(m.rules==='four-player'||typeof d.fen!=='string'||d.fen.length>300)throw Error();start=position(m.id,d.fen,settings)}
  else start=position(m.id,undefined,settings);
  if(isEnded(start)||occupiedCount(start)>64||!legalMoves(start).length)throw Error();
 }catch{bad(400,'invalid_position','Invalid or finished starting position.')}
 const fen=fenOf(start),id=uuid(),code=randomToken().slice(0,12).toUpperCase(),t=now(),status=kind==='human'?'waiting':'active',clocks=newClocks(m,settings),state=initialPersonality(m.id,fen,settings);
 await exec(env.DB,'INSERT INTO games(id,code,mode,kind,white_id,creator_id,status,start_fen,fen,created_at,updated_at,settings_json,clocks_json,turn_started_at,bot_state_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,code,m.id,kind,kind==='bots'?null:a.id,a.id,status,fen,fen,t,t,JSON.stringify(settings),clocks?JSON.stringify(clocks):null,clocks&&status==='active'?t:null,state?JSON.stringify(state):null);
 return json(await gameView(env,await getGame(env,id,a),a),201);
}
function insertGame(env,g){
 const cols=Object.keys(g);return {sql:'INSERT INTO games('+cols.join(',')+') ',marks:cols.map(()=>'?').join(','),args:Object.values(g)};
}
function newGame(mode,kind,input,extra){
 const m=getMode(mode),settings=validateSettings(m,kind,input),fen=fenOf(position(m.id,undefined,settings)),t=now(),clocks=newClocks(m,settings);
 return {id:uuid(),code:randomToken().slice(0,12).toUpperCase(),mode:m.id,kind,status:'active',start_fen:fen,fen,created_at:t,updated_at:t,settings_json:JSON.stringify(settings),clocks_json:clocks?JSON.stringify(clocks):null,turn_started_at:clocks?t:null,...extra};
}
// Three games against fixed bots. The browser analyses them, the rating itself is worked out here.
async function placementState(env,a){
 const list=await rows(env.DB,'SELECT p.slot,p.game_id FROM placements p WHERE p.account_id=? ORDER BY p.slot',a.id),games=[],scored=[];
 for(const [slot,elo] of PLACEMENT_ELO.entries()){
  const p=list.find(x=>x.slot===slot);if(!p){games.push({slot,elo,gameId:null,status:'open',result:null,analysed:false});continue;}
  const g=await getGame(env,p.game_id,a),finished=g.status==='finished',score=!finished?null:g.winner==='white'?1:g.winner?0:.5;
  const r=finished?await row(env.DB,'SELECT revision,review_json FROM game_reviews WHERE game_id=? AND account_id=?',g.id,a.id):null;
  const review=r&&r.revision===g.revision?JSON.parse(r.review_json):null,empty=finished&&!JSON.parse(g.history).length,analysed=!!review||empty;
  const loss=placementLoss(review);if(analysed)scored.push({...loss,elo,score});
  games.push({slot,elo,gameId:g.id,status:g.status,result:score===null?null:score===1?'win':score?'draw':'loss',analysed,averageLoss:loss.averageLoss});
 }
 if(scored.length===PLACEMENT_ELO.length&&a.rating==null){
  const r=placementRating(scored),at=now();
  await exec(env.DB,'INSERT OR IGNORE INTO ratings(account_id,rating,start_rating,mod_rating,placement_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',a.id,r.rating,r.rating,r.rating,JSON.stringify(r),at,at);
 }
 const own=await row(env.DB,'SELECT * FROM ratings WHERE account_id=?',a.id);
 return {games,rating:own?{rating:own.rating,start:own.start_rating,games:own.games,wins:own.wins,losses:own.losses,draws:own.draws,mod:{rating:own.mod_rating??own.start_rating,games:own.mod_games,wins:own.mod_wins,losses:own.mod_losses,draws:own.mod_draws}}:null};
}
const needAccount=a=>{if(a.guest)bad(403,'guest_not_allowed','Create an account to get a rating.');};
async function startPlacement(req,env,a){
 await body(req);needAccount(a);const state=await placementState(env,a);if(state.rating)bad(409,'already_placed','You already have a rating.');
 const open=state.games.find(g=>g.status!=='finished');if(!open)bad(409,'analysis_pending','Finish the analysis of your games first.');
 if(!open.gameId){
  const g=newGame('standard','solo',{botElo:open.elo},{white_id:a.id,creator_id:a.id,placement:open.slot}),q=insertGame(env,g);
  // The primary key lets only one of two simultaneous starts through.
  try{await env.DB.batch([env.DB.prepare(q.sql+'VALUES('+q.marks+')').bind(...q.args),env.DB.prepare('INSERT INTO placements(account_id,slot,game_id) VALUES(?,?,?)').bind(a.id,open.slot,g.id)]);open.gameId=g.id;}
  catch(e){const p=await row(env.DB,'SELECT game_id FROM placements WHERE account_id=? AND slot=?',a.id,open.slot);if(!p)throw e;open.gameId=p.game_id;}
 }
 return json(await gameView(env,await getGame(env,open.gameId,a),a),201);
}
const SEEN_MS=8000,MODS=MODES.filter(m=>m.human&&m.id!=='standard').map(m=>m.id);
async function activeRated(env,a){
 for(const {id} of await rows(env.DB,"SELECT id FROM games WHERE rated=1 AND status='active' AND (white_id=? OR black_id=?)",a.id,a.id)){const g=await getGame(env,id,a);if(g.status==='active')return g.id;}
 return null;
}
// Called every couple of seconds while someone searches. Each call also looks for an opponent.
async function matchmake(req,env,a){
 const d=await body(req);needAccount(a);if(a.rating==null)bad(409,'placement_required','Play your three placement games first.');
 if(typeof d.clock!=='string'||!Object.hasOwn(RATED_CLOCKS,d.clock))bad(400,'invalid_clock','Choose 3+2, 10+0 or 15+10.');
 const mode=d.mode===undefined?'standard':d.mode;if(typeof mode!=='string'||(mode!==ANY_MOD&&!getMode(mode)?.human))bad(400,'unsupported_mode','This mode has no online games.');
 const own=poolOf(mode)==='mod'?a.mod_rating:a.rating;
 const current=await activeRated(env,a);if(current){await exec(env.DB,'DELETE FROM matchmaking WHERE account_id=?',a.id);return json({status:'matched',gameId:current});}
 const at=now(),old=await row(env.DB,'SELECT * FROM matchmaking WHERE account_id=?',a.id);
 if(old?.game_id&&(await row(env.DB,'SELECT status FROM games WHERE id=?',old.game_id))?.status==='active')return json({status:'matched',gameId:old.game_id});
 const fresh=!old||old.game_id||old.clock!==d.clock||old.mode!==mode||old.seen_at<at-SEEN_MS;if(fresh)await rate(env,'matchmaking:'+a.id,60,10*60000);
 const joined=fresh?at:old.joined_at;
 await exec(env.DB,'INSERT INTO matchmaking(account_id,clock,rating,joined_at,seen_at,game_id,mode) VALUES(?1,?2,?3,?4,?5,NULL,?7) ON CONFLICT(account_id) DO UPDATE SET mode=?7,clock=?2,rating=?3,joined_at=?4,seen_at=?5,game_id=CASE WHEN game_id IS ?6 THEN NULL ELSE game_id END',a.id,d.clock,own,joined,at,old?.game_id??null,mode);
 const range=searchRange(at-joined),others=await rows(env.DB,"SELECT account_id,rating,joined_at,mode FROM matchmaking WHERE clock=?1 AND seen_at>=?2 AND game_id IS NULL AND account_id<>?3 AND (mode=?5 OR (mode<>'standard' AND ?5<>'standard' AND (mode='mod' OR ?5='mod'))) ORDER BY ABS(rating-?4),joined_at LIMIT 20",d.clock,at-SEEN_MS,a.id,own,mode);
 // Nobody is matched outside their own range, so the pair must suit both players.
 const fits=(gap,r)=>r===null||gap<=r;
 for(const o of others){
  const gap=Math.abs(o.rating-own);if(!fits(gap,range)||!fits(gap,searchRange(at-o.joined_at)))continue;
  const white=crypto.getRandomValues(new Uint8Array(1))[0]&1,[timeSeconds,incrementSeconds]=RATED_CLOCKS[d.clock];
  // "Any mod" takes the other player's choice, or a random mod when neither has one.
  const wanted=mode!==ANY_MOD?mode:o.mode!==ANY_MOD?o.mode:MODS[crypto.getRandomValues(new Uint32Array(1))[0]%MODS.length];
  const g=newGame(wanted,'human',{timeSeconds,incrementSeconds},{white_id:white?a.id:o.account_id,black_id:white?o.account_id:a.id,creator_id:a.id,rated:1}),q=insertGame(env,g);
  g.turn_started_at=q.args[Object.keys(g).indexOf('turn_started_at')]=g.created_at+3000;
  const made=await env.DB.batch([
   env.DB.prepare(q.sql+'SELECT '+q.marks+' WHERE (SELECT COUNT(*) FROM matchmaking WHERE game_id IS NULL AND ((account_id=? AND mode=?) OR (account_id=? AND mode=?)))=2').bind(...q.args,a.id,mode,o.account_id,o.mode),
   env.DB.prepare('UPDATE matchmaking SET game_id=? WHERE account_id IN(?,?) AND EXISTS(SELECT 1 FROM games WHERE id=?)').bind(g.id,a.id,o.account_id,g.id)
  ]);
  if(changes(made[0])===1)return json({status:'matched',gameId:g.id});
 }
 // Someone else's call may have paired us in the meantime.
 const paired=await row(env.DB,'SELECT game_id FROM matchmaking WHERE account_id=?',a.id);if(paired?.game_id)return json({status:'matched',gameId:paired.game_id});
 return json({status:'searching',waitedMs:at-joined,mode,rating:own,range,others:others.length});
}
async function stopMatchmaking(env,a){await exec(env.DB,'DELETE FROM matchmaking WHERE account_id=?',a.id);return json({gameId:a.guest?null:await activeRated(env,a)});}
async function joinGame(req,env,a){const d=await body(req);if(typeof d.code!=='string'||!/^[A-Fa-f0-9]{12}$/.test(d.code))bad(400,'invalid_code','Invalid invite code.');await rate(env,'join:'+a.id,20,60000);const g=await row(env.DB,'SELECT * FROM games WHERE code=? AND kind=?',d.code.toUpperCase(),'human');if(!g)bad(404,'game_not_found','Game not found.');if(owns(g,a))return json(await gameView(env,await getGame(env,g.id,a),a));const r=await exec(env.DB,'UPDATE games SET black_id=?,status=?,revision=revision+1,updated_at=?,turn_started_at=? WHERE id=? AND status=? AND black_id IS NULL',a.id,'active',now(),g.clocks_json?now():null,g.id,'waiting');if(changes(r)!==1)bad(409,'game_full','Game already joined.');return json(await gameView(env,await getGame(env,g.id,a),a))}
async function commitMove(env,g,a,uci,execution=null){
 const settings=gameSettings(g),state=gameState(g),h=JSON.parse(g.history),p=position(g.mode,g.fen,settings,state),at=now();
 const clocks=elapsedClocks(gameClocks(g),p.turn,g.turn_started_at,at);
 if(clocks&&clocks[p.turn]<=0){await expireGame(env,g,at);bad(409,'stale_revision','Clock expired. Refresh the game.');}
 let next;try{next=applyMove(g.mode,g.fen,uci,h,g.start_fen,settings,state)}catch{bad(422,'illegal_move','Move is illegal in this mode.')}
 if(g.kind==='human')next.move.ms=Math.max(0,at-g.updated_at);
 h.push(next.move);
 if(h.length>=settings.moveLimit&&next.status==='active'){next.status='finished';next.reason='move_limit';next.winner=null}
 const nextState=advancePersonality(g.mode,next,settings,h,g.start_fen,state,execution);
 if(nextState){
  next.move.botStateAfter=snapshot(nextState);if(execution)next.move.botAction=execution;
  if(next.status==='active'){const q=position(g.mode,next.fen,settings,nextState);if(!legalMoves(q).length){next.status='finished';next.reason=isChecked(q)?'checkmate':'stalemate';next.winner=isChecked(q)?p.turn:null;}}
 }
 if(clocks)clocks[p.turn]+=settings.incrementSeconds*1000;
 const r=await exec(env.DB,'UPDATE games SET fen=?,history=?,status=?,winner=?,reason=?,clocks_json=?,turn_started_at=?,bot_state_json=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND status=?',next.fen,JSON.stringify(h),next.status,next.winner,next.reason,clocks?JSON.stringify(clocks):null,clocks&&next.status==='active'?at:null,nextState?JSON.stringify(nextState):null,at,g.id,g.revision,'active');
 if(changes(r)!==1)bad(409,'stale_revision','Refresh the game before moving.');
 if(next.status==='finished')await scanGame(env,g.id);
 return json(await gameView(env,await getGame(env,g.id,a),a));
}
function verifyRevision(g,d){if(!Number.isInteger(d.revision)||d.revision<0)bad(400,'invalid_move','Provide current revision.');if(g.revision!==d.revision)bad(409,'stale_revision','Refresh the game before moving.');if(g.status!=='active')bad(409,'not_active','Game is not active.');}
async function moveGame(req,env,a,id){
 const d=await body(req);if(typeof d.uci!=='string'||d.uci.length>12)bad(400,'invalid_move','Provide legal move and current revision.');
 const g=await getGame(env,id,a);verifyRevision(g,d);
 const p=gamePosition(g);if(g.kind==='human'&&playerColor(g,a)!==p.turn)bad(403,'not_your_turn','It is not your turn.');
 if(g.kind!=='human'&&!canControl(g,a))bad(403,'forbidden','Not your game.');
 if(isPersonality(g.mode)&&botColors(g).includes(p.turn))bad(403,'use_bot_endpoint','Use the personality bot endpoint for its turn.');
 return commitMove(env,g,a,d.uci);
}
async function stepBot(req,env,a,id){
 const d=await body(req),g=await getGame(env,id,a);verifyRevision(g,d);
 if(!canControl(g,a)||!botColors(g).includes(gamePosition(g).turn))bad(403,'not_bot_turn','It is not a bot turn.');
 await rate(env,'bot-step:'+a.id,180,60000);
 if(isPersonality(g.mode)){
  const state=gameState(g);let choice;
  try{choice=choosePersonality(g.mode,g.fen,gameSettings(g),JSON.parse(g.history),g.start_fen,state,d.uci,d.decision);}catch{bad(422,'illegal_move','Move is illegal in this mode.');}
  if(!choice)bad(409,'no_legal_moves','No legal bot moves.');
  return commitMove(env,g,a,choice.uci,choice.action);
 }
 const uci=chooseBotMove(g.mode,g.fen,JSON.parse(g.history),gameSettings(g));if(!uci)bad(409,'no_legal_moves','No legal bot moves.');
 return commitMove(env,g,a,uci);
}
async function setPremove(req,env,a,id){
 const d=await body(req),g=await getGame(env,id,a);verifyRevision(g,d);
 const state=gameState(g),p=gamePosition(g);
 if(!canControl(g,a)||state?.type!=='premove'||p.turn!=='white')bad(403,'not_premove_phase','Plan only during the human turn.');
 if(!isBlackIntent(p,d.uci))bad(400,'invalid_premove','Choose a black-piece move intent.');
 await rate(env,'premove:'+a.id,120,60000);
 const update={...state,plannedMove:d.uci,planSource:'client-engine'};
 const r=await exec(env.DB,'UPDATE games SET bot_state_json=? WHERE id=? AND revision=? AND status=?',JSON.stringify(update),id,g.revision,'active');
 if(changes(r)!==1)bad(409,'stale_revision','Refresh the game.');
 return json({ok:true,revision:g.revision});

}
async function resignGame(req,env,a,id){
 const d=await body(req),g=await getGame(env,id,a);
 if(!Number.isInteger(d.revision)||g.revision!==d.revision)bad(409,'stale_revision','Refresh the game.');
 if(g.status!=='active'&&g.status!=='waiting')bad(409,'not_active','Game already ended.');
 const cancelled=g.status==='waiting'||(g.rated&&JSON.parse(g.history).length<2)||g.mode==='four-player'||g.kind==='bots',winner=cancelled?null:playerColor(g,a)==='white'?'black':'white';
 const at=now(),clocks=elapsedClocks(gameClocks(g),gamePosition(g).turn,g.turn_started_at,at);
 const r=await exec(env.DB,'UPDATE games SET status=?,winner=?,reason=?,clocks_json=?,turn_started_at=NULL,revision=revision+1,updated_at=? WHERE id=? AND revision=?','finished',winner,cancelled?'cancelled':'resigned',clocks?JSON.stringify(clocks):null,at,id,g.revision);
 if(changes(r)!==1)bad(409,'stale_revision','Refresh the game.');
 await scanGame(env,id);
 return json(await gameView(env,await getGame(env,id,a),a));
}
function requireReviewable(g){if(g.status!=='finished')bad(409,'game_not_finished','Engine review is available after the game ends.');if(!JSON.parse(g.history).length)bad(409,'no_moves','This game has no moves to review.');}
async function reviewRead(env,a,id){
 const g=await getGame(env,id,a);requireReviewable(g);
 const r=await row(env.DB,'SELECT revision,review_json,updated_at FROM game_reviews WHERE game_id=? AND account_id=?',id,a.id);
 return json({review:r&&r.revision===g.revision?{...JSON.parse(r.review_json),revision:r.revision,updatedAt:r.updated_at}:null});
}
async function reviewSave(req,env,a,id){
 const g=await getGame(env,id,a);requireReviewable(g);
 const d=await body(req,256*1024);if(d.engine==='stockfish-17.1-lite'&&preferredEngine(getMode(g.mode),effectiveRule(g.mode,gameSettings(g)))!=='stockfish')bad(400,'invalid_review','Stockfish cannot review this variant.');if(d.revision!==g.revision)bad(409,'stale_revision','Refresh the game before reviewing.');
 await rate(env,'review-save:'+a.id,20,DAY);let review;try{review=normalizeReview(g,d);}catch(e){bad(400,'invalid_review',e.message);}
 const at=now();
 await exec(env.DB,'INSERT INTO game_reviews(game_id,account_id,revision,review_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(game_id,account_id) DO UPDATE SET revision=excluded.revision,review_json=excluded.review_json,updated_at=excluded.updated_at',id,a.id,g.revision,JSON.stringify(review),at);
 return json({review:{...review,revision:g.revision,updatedAt:at}});
}
async function getRatings(env,a){const data=await rows(env.DB,'SELECT data_json,imported_at FROM external_ratings WHERE account_id=? ORDER BY provider',a.id);return json({imports:data.map(r=>({...JSON.parse(r.data_json),importedAt:r.imported_at}))});}
async function importRating(req,env,a){
 if(a.guest)bad(403,'guest_not_allowed','Create an account to save imported ratings.');
 const d=await body(req),provider=d.provider;if(!validProvider(provider))bad(400,'invalid_provider','Choose chess.com or lichess.');
 let username;try{username=normalizeUsername(d.username);}catch(e){bad(400,'invalid_username',e.message);}
 await rate(env,'rating-import:'+a.id,8,DAY);
 await rate(env,'rating-import-ip:'+ip(req),15,60000);
 const providerKey=await hash('rating-provider-backoff:'+provider),backoff=await row(env.DB,'SELECT reset_at FROM limits WHERE key=?',providerKey);
 if(backoff?.reset_at>now())bad(429,'provider_rate_limited','Rating provider is busy. Wait at least a minute.');
 let data;try{data=await fetchRatings(provider,username);}catch(e){
  if(e.message==='provider_not_found')bad(404,'provider_not_found','Public chess profile not found.');
  if(e.message==='provider_rate_limited'){await exec(env.DB,'INSERT INTO limits(key,count,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET reset_at=excluded.reset_at',providerKey,now()+60000);bad(429,'provider_rate_limited','Rating provider is busy. Wait at least a minute.');}
  bad(502,'provider_unavailable','Public rating provider is unavailable. Try again later.');
 }
 const at=now();await exec(env.DB,'INSERT INTO external_ratings(account_id,provider,username,data_json,imported_at) VALUES(?,?,?,?,?) ON CONFLICT(account_id,provider) DO UPDATE SET username=excluded.username,data_json=excluded.data_json,imported_at=excluded.imported_at',a.id,provider,username,JSON.stringify(data),at);
 return json({import:{...data,importedAt:at}});
}
async function deleteRating(env,a,provider){if(!validProvider(provider))bad(400,'invalid_provider','Choose chess.com or lichess.');await exec(env.DB,'DELETE FROM external_ratings WHERE account_id=? AND provider=?',a.id,provider);return json({ok:true});}
async function avatarUpload(req,env,a){if(a.guest)bad(403,'guest_not_allowed','Create an account first.');if(!bindb.configured(env))bad(503,'storage_unconfigured','Avatar storage is not configured.');await rate(env,'avatar:'+a.id,5,DAY);const bytes=await boundedBody(req,1024*1024);const mime=contentType(bytes);if(!mime||req.headers.get('Content-Type')?.split(';')[0]!==mime)bad(415,'invalid_image','Upload a PNG, JPEG or WebP under 1 MiB.');const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[mime];let id;try{id=await bindb.uploadPrivate(env,'avatar-'+a.id+'-'+uuid()+'.'+ext,bytes)}catch{bad(502,'storage_error','Could not save your avatar.')}await exec(env.DB,'UPDATE accounts SET avatar_id=?,avatar_mime=? WHERE id=?',id,mime,a.id);return json({avatarUrl:'/v1/avatars/'+a.id})}
async function avatarRead(req,env,id){const a=await row(env.DB,'SELECT avatar_id,avatar_mime FROM accounts WHERE id=?',id);if(!a?.avatar_id)bad(404,'avatar_not_found','No avatar.');let response;try{response=await bindb.downloadPrivate(env,a.avatar_id)}catch{bad(502,'storage_error','Could not load avatar.')}return new Response(response.body,{headers:{'Content-Type':a.avatar_mime,'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'",'Cache-Control':'private, max-age=60'}})}
async function route(req,env){const url=new URL(req.url),path=url.pathname,method=req.method;if(method==='OPTIONS')return new Response(null,{status:204});if(method==='GET'&&path==='/v1/health')return json({status:'ok',version:API,storage:bindb.configured(env)?'configured':'unconfigured'});if(method==='GET'&&path==='/v1/modes')return json({modes:MODES.map(m=>({...m,settingsUrl:'/v1/modes/'+m.id+'/settings'})),planned:['duck','fog-of-war']});
if(method==='GET'&&/^\/v1\/modes\/[a-z0-9-]+\/settings$/.test(path)){
 const m=getMode(path.split('/')[3]),kind=url.searchParams.get('kind')||'solo';if(!m||!supportedKind(m,kind))bad(400,'unsupported_mode','Unsupported mode or opponent type.');
 return json({mode:m.id,kind,fields:settingsFields(m,kind),defaults:defaultsFor(m,kind),customFen:m.rules!=='four-player'});
}
if(method==='POST'&&/^\/v1\/auth\/(register|login|guest)$/.test(path))return createAuth(req,env,path.split('/').at(-1));if(!path.startsWith('/v1/'))bad(404,'not_found','Endpoint not found.');const a=await authenticated(req,env);
if(path.startsWith('/v1/admin/'))return adminRoute(req,env,a,url);
if(method==='GET'&&path==='/v1/me')return json({account:accountView(a)});
if(method==='GET'&&path==='/v1/me/ratings')return getRatings(env,a);
if(method==='POST'&&path==='/v1/me/ratings')return importRating(req,env,a);
if(method==='DELETE'&&path.startsWith('/v1/me/ratings/'))return deleteRating(env,a,path.split('/').at(-1));
if(path==='/v1/placement'){if(method==='GET'){needAccount(a);return json(await placementState(env,a));}if(method==='POST')return startPlacement(req,env,a);}
if(path==='/v1/matchmaking'){if(method==='POST')return matchmake(req,env,a);if(method==='DELETE')return stopMatchmaking(env,a);}
if(method==='POST'&&path==='/v1/auth/logout'){await exec(env.DB,'DELETE FROM sessions WHERE token_hash=?',a.token_hash);return json({ok:true})}
if(method==='PUT'&&path==='/v1/me/avatar')return avatarUpload(req,env,a);if(method==='GET'&&/^\/v1\/avatars\/[a-f0-9-]{36}$/.test(path))return avatarRead(req,env,path.split('/').at(-1));
if(method==='POST'&&path==='/v1/games')return createGame(req,env,a);if(method==='POST'&&path==='/v1/games/join')return joinGame(req,env,a);
if(method==='GET'&&path==='/v1/games'){const list=await rows(env.DB,'SELECT id,mode,kind,status,revision,winner,rated,placement,updated_at FROM games WHERE white_id=? OR black_id=? OR creator_id=? ORDER BY updated_at DESC LIMIT 50',a.id,a.id,a.id);return json({games:list})}
const matches=path.match(/^\/v1\/games\/([a-f0-9-]{36})(?:\/(move|resign|bot|review|premove|report))?$/);if(matches){const [,id,action]=matches;if(method==='GET'&&!action)return json(await gameView(env,await getGame(env,id,a),a));if(method==='POST'&&action==='move')return moveGame(req,env,a,id);if(method==='POST'&&action==='bot')return stepBot(req,env,a,id);if(method==='POST'&&action==='premove')return setPremove(req,env,a,id);if(method==='GET'&&action==='review')return reviewRead(env,a,id);if(method==='POST'&&action==='review')return reviewSave(req,env,a,id);if(method==='POST'&&action==='report')return reportPlayer(req,env,a,id);if(method==='POST'&&action==='resign')return resignGame(req,env,a,id)}
bad(404,'not_found','Endpoint not found.');}
// Rated games that both players left still need a result.
async function finishAbandoned(env){for(const g of await rows(env.DB,"SELECT * FROM games WHERE rated=1 AND status='active' AND updated_at<? ORDER BY updated_at LIMIT 6",now()-2*3600000)){try{await settleRating(env,await expireGame(env,g));}catch{/* next run */}}}
export default {async scheduled(event,env,ctx){ctx.waitUntil(Promise.all([finishAbandoned(env),exec(env.DB,'DELETE FROM matchmaking WHERE seen_at<?',now()-3600000),exec(env.DB,'DELETE FROM sessions WHERE expires_at<=?',now()),exec(env.DB,'DELETE FROM limits WHERE reset_at<=?',now())]));},async fetch(req,env){if(!originAllowed(req,env))return json({error:{code:'origin_denied',message:'Origin is not allowed.'}},403);try{return cors(req,await route(req,env))}catch(e){if(e instanceof HttpError)return cors(req,json({error:{code:e.code,message:e.message}},e.status));return cors(req,json({error:{code:'internal_error',message:'Something went wrong.'}},500))}}};
