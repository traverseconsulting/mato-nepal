// Deterministic testnet round rules. No wallet secrets or network side effects.
import {createHash,createPublicKey} from 'node:crypto';
export const NETWORK='test';
export const ROUND_MS=600000;
export const roundAt=ms=>Math.floor(ms/ROUND_MS);
const hash=b=>createHash('sha256').update(b).digest('hex');
export function validKey(key){
 if(typeof key!=='string'||!/^(02|03)[0-9a-f]{64}$/.test(key))return false;
 try{createPublicKey({key:Buffer.concat([Buffer.from('3036301006072a8648ce3d020106052b8104000a032200','hex'),Buffer.from(key,'hex')]),format:'der',type:'spki'});return true}catch{return false}
}
// Caller must supply independently verified confirmed registrations and seed block.
export function selectWinner({round,cutoffHeight,seedHeight,blockHash,registrations}){
 if(!Number.isSafeInteger(round)||round<0||!Number.isSafeInteger(cutoffHeight)||cutoffHeight<0||seedHeight!==cutoffHeight+1||!/^[0-9a-f]{64}$/.test(blockHash))throw Error('Invalid round or seed');
 const keys=[...new Set(registrations.filter(r=>r.round===round&&Number.isSafeInteger(r.height)&&r.height>=0&&r.height<=cutoffHeight&&validKey(r.publicKey)).map(r=>r.publicKey))];
 const scores=keys.map(publicKey=>({publicKey,score:hash(Buffer.concat([Buffer.from(blockHash,'hex'),Buffer.from(publicKey,'hex')]))})).sort((a,b)=>a.score.localeCompare(b.score)||a.publicKey.localeCompare(b.publicKey));
 return scores[0]??null;
}
export function registrationPayload(round,publicKey){
 if(!Number.isSafeInteger(round)||round<0||!validKey(publicKey))throw Error('Invalid registration');
 return JSON.stringify({protocol:'MATO',version:1,type:'NODE_REGISTER',network:NETWORK,round,publicKey});
}
export function clickPayload(button){
 if(typeof button!=='string'||!button.trim()||Buffer.byteLength(button)>128)throw Error('Invalid button label');
 return Buffer.from(button,'utf8');
}
