// UnrealChess 4-player free-for-all: 14×14 cross, royal kings, last survivor.
// Each player owns a rotated army. No castling or en passant in this variant.
export const COLORS=['red','blue','yellow','green'];
export const DIR={red:[0,1],blue:[1,0],yellow:[0,-1],green:[-1,0]};
const ROLES=['rook','knight','bishop','queen','king','bishop','knight','rook'];
const PROMOS={q:'queen',r:'rook',b:'bishop',n:'knight'};
const ORTH=[[0,1],[0,-1],[1,0],[-1,0]], DIAG=[[1,1],[1,-1],[-1,1],[-1,-1]], KING=[...ORTH,...DIAG];
const KNIGHT=[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const FILES='abcdefghijklmn';
const values={pawn:1,knight:3,bishop:3,rook:5,queen:9,king:0};
export const valid=(x,y)=>x>=0&&x<14&&y>=0&&y<14&&!( (x<3||x>10)&&(y<3||y>10) );
const sq=(x,y)=>FILES[x]+(y+1);
const xy=s=>[FILES.indexOf(s[0]),Number(s.slice(1))-1];
const rotate=(x,y,n)=>{for(let i=0;i<n;i++)[x,y]=[y,13-x];return [x,y]};
export const FOUR_MASK=Array.from({length:196},(_,i)=>[i%14,Math.floor(i/14)]).filter(([x,y])=>valid(x,y)).map(([x,y])=>sq(x,y));
export function fourStart(){
 const board={};for(let c=0;c<4;c++){for(let i=0;i<8;i++){const color=COLORS[c];board[sq(...rotate(i+3,0,c))]={color,role:ROLES[i]};board[sq(...rotate(i+3,1,c))]={color,role:'pawn'};}}
 return {four:true,board,turn:'red',alive:[...COLORS],eliminated:[],ply:0};
}
export function fourFen(p){return '4pc:'+JSON.stringify({turn:p.turn,alive:p.alive,eliminated:p.eliminated,ply:p.ply,board:p.board});}
export function fourRead(fen,settings){if(!fen)return {...fourStart(),settings};if(!fen.startsWith('4pc:'))throw Error('invalid_four_state');const d=JSON.parse(fen.slice(4));if(!COLORS.includes(d.turn)||!Array.isArray(d.alive)||!d.board||!Array.isArray(d.eliminated)||!Number.isInteger(d.ply))throw Error('invalid_four_state');return {...d,four:true,settings};}
const onStart=(color,x,y)=>({red:y===1,blue:x===1,yellow:y===12,green:x===12})[color];
const promotes=(color,x,y,rank=8)=>({red:y===rank-1,blue:x===rank-1,yellow:y===14-rank,green:x===14-rank})[color];
function pseudo(board,from,piece,attacks=false){
 const [x,y]=xy(from),out=[];
 const push=(xx,yy)=>{if(!valid(xx,yy))return false;const t=sq(xx,yy),q=board[t];if(!q||q.color!==piece.color||attacks)out.push(t);return !q;};
 if(piece.role==='pawn'){
  const [dx,dy]=DIR[piece.color];for(const side of [-1,1]){const xx=x+dx+side*dy,yy=y+dy+side*dx;
   if(valid(xx,yy)&&(attacks||(board[sq(xx,yy)]&&board[sq(xx,yy)].color!==piece.color)))out.push(sq(xx,yy));}
  if(!attacks&&valid(x+dx,y+dy)&&!board[sq(x+dx,y+dy)]){out.push(sq(x+dx,y+dy));if(onStart(piece.color,x,y)&&valid(x+2*dx,y+2*dy)&&!board[sq(x+2*dx,y+2*dy)])out.push(sq(x+2*dx,y+2*dy));}
 }else if(piece.role==='knight'||piece.role==='king'){for(const [dx,dy] of piece.role==='knight'?KNIGHT:KING)push(x+dx,y+dy);}
 else {for(const [dx,dy] of piece.role==='rook'?ORTH:piece.role==='bishop'?DIAG:KING){for(let n=1;n<14;n++)if(!push(x+dx*n,y+dy*n))break;}}
 return out;
}
// Test attack on one square directly, without generating legal moves recursively.
export function fourAttacked(board,target,color){
 const [x,y]=xy(target);
 for(const [from,p] of Object.entries(board)){
  if(p.color===color)continue;const [fx,fy]=xy(from),dx=x-fx,dy=y-fy,ax=Math.abs(dx),ay=Math.abs(dy);
  if(p.role==='pawn'){const [vx,vy]=DIR[p.color];if(dx===vx&&Math.abs(dy-vy)===1&&vx!==0||dy===vy&&Math.abs(dx-vx)===1&&vy!==0)return true;continue;}
  if(p.role==='knight'){if(ax*ay===2&&ax+ay===3)return true;continue;}
  if(p.role==='king'){if(Math.max(ax,ay)===1)return true;continue;}
  const straight=(dx===0)!==(dy===0),diagonal=ax===ay&&ax>0;if(!(p.role==='queen'&&(straight||diagonal)||p.role==='rook'&&straight||p.role==='bishop'&&diagonal))continue;
  const sx=Math.sign(dx),sy=Math.sign(dy);let clear=true;
  for(let i=1;i<Math.max(ax,ay);i++){if(!valid(fx+sx*i,fy+sy*i)||board[sq(fx+sx*i,fy+sy*i)]){clear=false;break;}}
  if(clear)return true;
 }
 return false;
}
export function fourCheck(p,color=p.turn){const king=Object.entries(p.board).find(([,x])=>x.color===color&&x.role==='king');return !!king&&fourAttacked(p.board,king[0],color);}
export function fourParseMove(uci){const m=/^([a-n](?:1[0-4]|[1-9]))-([a-n](?:1[0-4]|[1-9]))([qrbn]?)$/.exec(uci);return m?{from:m[1],to:m[2],promotion:PROMOS[m[3]],uci}:null;}
function playBoard(board,move){const b={...board},p=b[move.from];delete b[move.from];b[move.to]=move.promotion?{...p,role:move.promotion,promoted:true}:p;return b;}
export function fourMoves(p,color=p.turn){
 if(p.alive.length<=1||!p.alive.includes(color))return [];const moves=[];
 for(const [from,piece] of Object.entries(p.board)){if(piece.color!==color)continue;
  for(const to of pseudo(p.board,from,piece)){
   if(p.board[to]?.role==='king')continue;
   const promote=piece.role==='pawn'&&promotes(color,...xy(to),p.settings?.promotionRank??8);
   for(const suffix of promote?Object.keys(PROMOS).filter(k=>!p.settings?.promotion||p.settings.promotion==='any'||PROMOS[k]===p.settings.promotion):['']){
    const uci=from+'-'+to+suffix,move=fourParseMove(uci),board=playBoard(p.board,move);
    if(!fourCheck({board,turn:color},color))moves.push(uci);
   }
  }
 }return moves;
}
function nextColor(p,from){const i=COLORS.indexOf(from);for(let n=1;n<=4;n++){const c=COLORS[(i+n)%4];if(p.alive.includes(c))return c;}return from;}
export function fourApply(p,uci){
 if(!fourMoves(p).includes(uci))throw Error('illegal_move');
 const move=fourParseMove(uci),color=p.turn,piece=p.board[move.from],taken=p.board[move.to];
 const q={four:true,board:playBoard(p.board,move),alive:[...p.alive],eliminated:[...p.eliminated],ply:p.ply+1,turn:color,settings:p.settings},removed=[];
 q.turn=nextColor(q,color);
 const stopped=settle(q,removed);
 const fen=fourFen(q),ended=q.alive.length===1||stopped;
 return {fen,move:{uci,san:piece.role==='pawn'?uci:piece.role[0].toUpperCase()+uci,color,fen,capture:taken?.role??null,eliminated:removed},winner:ended&&!stopped?q.alive[0]:null,reason:stopped?'stalemate':ended?'last_survivor':null,status:ended?'finished':'active'};
}
function removeArmy(q,loser,reason,removed){
 q.alive=q.alive.filter(c=>c!==loser);for(const [square,x] of Object.entries(q.board))if(x.color===loser)delete q.board[square];
 const eliminated={color:loser,reason,ply:q.ply};q.eliminated.push(eliminated);removed.push(eliminated);q.turn=nextColor(q,loser);
}
function settle(q,removed){
 while(q.alive.length>1&&fourMoves(q).length===0){const loser=q.turn,reason=fourCheck(q)?'checkmate':'stalemate';
  if(reason==='stalemate'&&q.settings?.stalemateEndsGame)return true;
  removeArmy(q,loser,reason,removed);
 }return false;
}
export function fourTimeout(p){
 const color=p.turn,q={...p,board:{...p.board},alive:[...p.alive],eliminated:[...p.eliminated],ply:p.ply+1},removed=[];
 removeArmy(q,color,'timeout',removed);const stopped=settle(q,removed),fen=fourFen(q),ended=stopped||q.alive.length===1;
 return {fen,move:{uci:'timeout',san:'Timeout: '+color,color,fen,eliminated:removed},winner:ended&&!stopped?q.alive[0]:null,reason:stopped?'stalemate':ended?'last_survivor':null,status:ended?'finished':'active'};
}
export function fourMaterial(p,color){return Object.values(p.board).filter(x=>x.color===color).reduce((n,x)=>n+values[x.role],0);}
export function fourBot(p){
 const moves=fourMoves(p);if(!moves.length)return null;
 const elo=p.settings?.botEloByColor?.[p.turn]??p.settings?.botElo??1500;if(elo<=5||(elo<1320&&Math.random()>(elo-5)/1315))return moves[Math.floor(Math.random()*moves.length)];
 let best=null,high=-Infinity;for(const uci of moves){
  const m=fourParseMove(uci),piece=p.board[m.from],target=p.board[m.to],b=playBoard(p.board,m),[x,y]=xy(m.to);
  let score=(target?values[target.role]*10:0)+(m.promotion?values[m.promotion]*5:0);
  if(fourAttacked(b,m.to,p.turn))score-=values[piece.role]*6;
  score+=(7-Math.abs(x-6.5)+7-Math.abs(y-6.5))*0.15+Math.random()*1.25;
  if(score>high){high=score;best=uci;}
 }return best;
}
