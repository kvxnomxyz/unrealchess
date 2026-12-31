import {reviewNative} from './native-review.mjs';
self.onmessage=async e=>{try{
 const result=await reviewNative(e.data.game,{onProgress:progress=>self.postMessage({type:'progress',progress})});
 self.postMessage({type:'done',result});
}catch(err){self.postMessage({type:'error',message:err?.message||'Review failed'});}};
