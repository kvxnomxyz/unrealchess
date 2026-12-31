// Example adapter for Claude's frontend: no DOM dependencies, no credentials,
// caller owns the session token and current game. One in-flight bot move only.
// api(path, method, data) must send the Bearer token and reject non-2xx responses.
export function createBotLoop({api,onGame,onError,chooseDelay=()=>650,pickEngineMove=null,pickPersonalityMove=null}){
 let timer=null, generation=0, enabled=false,game=null,busy=false;
 const clear=()=>{clearTimeout(timer);timer=null;};
 const pause=()=>{enabled=false;generation++;clear();};
 function schedule(){
  clear();
  if(!enabled||busy||!game||game.status!=='active'||!game.isBotTurn)return;
  const g=game,id=generation;
  timer=setTimeout(async()=>{
   if(!enabled||id!==generation||game?.id!==g.id||game?.revision!==g.revision)return;
   busy=true;
   try{
    let next;
    if(g.personality){
     // Personality effects and precommitted moves are enforced by the /bot endpoint.
     const choice=pickPersonalityMove?await pickPersonalityMove(g):{};
     if(!enabled||id!==generation||game?.id!==g.id||game?.revision!==g.revision)return;
     next=await api('/v1/games/'+g.id+'/bot','POST',{revision:g.revision,...choice});
    }else if(pickEngineMove&&g.engine==='stockfish'){
     // For Chess960 the browser engine receives UCI_Chess960 true.
     const uci=await pickEngineMove(g);
     if(!enabled||id!==generation||game?.id!==g.id||game?.revision!==g.revision)return;
     if(!g.legalMoves.includes(uci))throw Error('Bot returned an illegal move');
     next=await api('/v1/games/'+g.id+'/move','POST',{revision:g.revision,uci});
    }else{
     next=await api('/v1/games/'+g.id+'/bot','POST',{revision:g.revision});
    }
    // A request already in flight cannot be recalled, but stale responses must
    // never update a different game or restart a paused loop.
    if(game?.id===g.id&&game.revision<=next.revision){game=next;onGame(next);}
   }catch(e){if(id===generation){pause();onError(e);}}
   finally{busy=false;schedule();}
  },g.personality==='premove'&&g.botState?.plannedMove&&g.legalMoves.includes(g.botState.plannedMove)?0:Math.max(350,Number(chooseDelay())||650));
 }
 return {setGame(next){if(game?.id!==next?.id){generation++;clear();}game=next;schedule();},resume(){enabled=true;schedule();},pause,dispose(){pause();game=null;}};
}
