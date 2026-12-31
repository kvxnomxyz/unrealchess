const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const fromHex=h=>Uint8Array.from(h.match(/../g)||[],x=>parseInt(x,16));
export const uuid=()=>crypto.randomUUID();
export const randomToken=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
export async function hash(value){return hex(await crypto.subtle.digest('SHA-256',enc.encode(value)))}
export function validUsername(value){return typeof value==='string'&&/^[a-zA-Z0-9_]{3,24}$/.test(value)}
export function validPassword(value){return typeof value==='string'&&value.length>=12&&value.length<=128}
export async function passwordHash(password,salt=randomToken()){const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:fromHex(salt),iterations:600000},key,256);return {salt,password_hash:hex(bits)}}
export function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
export function validToken(token){return typeof token==='string'&&/^[0-9a-f]{64}$/.test(token)}
export function bearer(req){const h=req.headers.get('authorization')||'';return h.startsWith('Bearer ')?h.slice(7):null}
export function contentType(bytes){if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return'image/png';if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return'image/jpeg';if(bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return'image/webp';return null}
