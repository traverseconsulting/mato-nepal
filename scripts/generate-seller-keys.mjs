// Run locally in Node.js 18+ from the repository root. Never upload the private output.
import {createECDH,createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {homedir} from 'node:os';
const catalog=JSON.parse(readFileSync('catalog.json','utf8'));
if(catalog.some(x=>x.publicKey||x.receivingAddress))throw Error('Existing keys detected; refusing to rotate');
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const sha=b=>createHash('sha256').update(b).digest();
function base58(b){let n=BigInt('0x'+b.toString('hex')),s='';while(n){s=alphabet[Number(n%58n)]+s;n/=58n}for(const x of b){if(x!==0)break;s='1'+s}return s}
const secrets=[];
for(const item of catalog){const ec=createECDH('secp256k1');ec.generateKeys();const pub=ec.getPublicKey(null,'compressed');const payload=Buffer.concat([Buffer.from([0]),createHash('ripemd160').update(sha(pub)).digest()]);const address=base58(Buffer.concat([payload,sha(sha(payload)).subarray(0,4)]));item.publicKey=pub.toString('hex');item.receivingAddress=address;secrets.push({id:item.image.split('/').pop().replace(/\.jpg$/,''),address,privateKeyHex:ec.getPrivateKey().toString('hex').padStart(64,'0')});}
const backup=resolve(homedir(),'mato-seller-keys-'+Date.now()+'.json');
writeFileSync(backup,JSON.stringify(secrets,null,2),{mode:0o600,flag:'wx'});
writeFileSync('catalog.json',JSON.stringify(catalog,null,2)+'\n');
console.log('Private key backup saved outside repository:',backup);
console.log('Secure and verify backup before committing ONLY catalog.json. Never commit private keys.');
