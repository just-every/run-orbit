import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {join} from 'node:path';

/** A copied installation can contain the same saved native review. Reject the
 * wrong destination before the CLI sends even its local authentication request. */
export async function checkReceiptOrigin(directory:string,digest:string){
 let requests=0;
 const server=createServer((_request,response)=>{requests++;response.writeHead(403).end();});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  const origin='http://127.0.0.1:'+ (server.address() as AddressInfo).port;
  const receipt=join(directory,'receipt.json'),key=join(directory,'dev-key.env');
  await writeFile(receipt,JSON.stringify({origin:'https://original.example.test',digest}),{mode:0o600});
  await writeFile(key,'RER_DEV_KEY='+randomBytes(32).toString('base64url'),{mode:0o600});
  const child=spawn(process.execPath,['--import','tsx','scripts/move-hubspot.ts','apply','--origin',origin,
   '--manifest',join(directory,'manifest.json'),'--receipt-file',receipt,'--dev-key-file',key],{stdio:'ignore'});
  const [status]=await once(child,'exit');
  assert.equal(status,1);
  assert.equal(requests,0);
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
}
