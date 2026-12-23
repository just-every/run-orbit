import type {MiddlewareHandler} from 'hono';
import {importsClosed} from '../../../owner-claim/import-switch.mjs';
import {publicProductConfig} from '../../app/mounts/public-config';

/** Every step that brings records of another product in asks the owner's switch, whoever is signed in. An undo, a
 * disconnected source and every read stay open. Orbit without a Business link is never refused here. */
export function importGuard(db:D1Database,{setting,origin}:{setting?:string;origin?:string}):MiddlewareHandler{
 return async(c,next)=>{
  if(c.req.method==='POST'&&!/\/(undo|disconnect)$/.test(c.req.path)){
   const closed=await importsClosed(db,{setting,app:publicProductConfig.name,origin:origin??new URL(c.req.url).origin});
   if(closed)return c.json({error:`${closed.message} ${closed.next}`,code:closed.code,next:closed.next},403);
  }
  await next();
 };
}
