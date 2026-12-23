import assert from 'node:assert/strict';

/** Signs a person in through the link Orbit mails them, which shows that they are there. Returns the confirmed response. */
export async function signInByMail({request,origin,email,returnTo,mail}) {
 const post=(path,body)=>request(new URL(path,origin).href,{method:'POST',redirect:'manual',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const requested=await post('/auth/magic-link',{email,returnTo});
 assert.equal(requested.status,202);
 await requested.body?.cancel();
 // The answer does not wait for the mail, which would tell a stranger whether the address is known.
 const arrived=()=>mail.read().flatMap(message=>message.text.match(/https:\/\/[^\s]+/g)??[]).map(value=>new URL(value)).find(url=>url.pathname==='/auth/confirm');
 let link=arrived();
 for(let i=0;!link&&i<100;i++){await new Promise(done=>setTimeout(done,100));link=arrived();}
 assert.ok(link,'the native mail edge admitted the sign-in message');
 assert.equal(link.origin,origin);
 const preview=await request(link.href,{redirect:'manual'});
 assert.equal(preview.status,200,'opening the confirmation page is inert');
 await preview.body?.cancel();
 const confirmed=await post('/auth/confirm',{token:link.searchParams.get('token')});
 assert.equal(confirmed.status,303);
 return confirmed;
}

export const cookiesOf=response=>response.headers.getSetCookie().map(value=>value.split(';',1)[0]).join('; ');
