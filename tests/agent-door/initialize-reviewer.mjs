import assert from 'node:assert/strict';
import {cookiesOf,signInByMail} from './mailed-link.mjs';

/** Independent person admission through Orbit's ordinary invite and email proof. */
export default async function initializeReviewer({request,origin,email,owner,returnTo,mail}) {
 const invited=await request(new URL('/api/v1/settings/operators',origin).href,{method:'POST',redirect:'manual',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner.cookie},body:JSON.stringify({email,displayName:'Jamie Rivera'})});
 assert.equal(invited.status,201,'the owner invites the native reviewer');
 await invited.body?.cancel();
 const confirmed=await signInByMail({request,origin,email,returnTo,mail}),cookie=cookiesOf(confirmed);
 assert.ok(cookie);assert.notEqual(cookie,owner.cookie);
 const page=await request(new URL('/agents',origin).href,{headers:{Cookie:cookie}});
 assert.equal(page.status,200,'the independently signed-in native reviewer can read Agents');
 await page.body?.cancel();
 return confirmed;
}
