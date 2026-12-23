import type {MiddlewareHandler} from 'hono';
import {importsClosed} from '../../../owner-claim/import-switch.mjs';
import {publicProductConfig} from '../../app/mounts/public-config';

/** Every step that brings records of another product in asks the owner's switch, whoever is signed in. An undo, a
 * disconnected source and every read stay open. Only an Orbit deployed with a Business link asks. A form posted
 * without scripts goes back to its `page` with the refusal. */
export function importGuard(db:D1Database,{setting,origin,page}:{setting?:string;origin?:string;page?:string}):MiddlewareHandler{
 return async(c,next)=>{
  if(c.req.method==='POST'&&!/\/(undo|disconnect)$/.test(c.req.path)){
   const closed=await importsClosed(db,{setting,app:publicProductConfig.name,origin:origin??new URL(c.req.url).origin});
   if(closed){
    const error=`${closed.message} ${closed.next}`;
    if(page&&(c.req.header('accept')??'').includes('text/html'))return c.redirect(`${page}?error=${encodeURIComponent(error)}`,303);
    return c.json({error,code:closed.code,next:closed.next},403);
   }
  }
  await next();
 };
}
