import {consumeRateLimit,publicIdentity} from './public-rate-limit';
/** Called only after the route verifies the configured provider's exact signed bytes. */
export function signedMailRateLimit(db:D1Database,now=Date.now()){
 return consumeRateLimit(db,`signed-mail:${Math.floor(now/60000)}`,600,now);
}
/** The same for a connected source: all signed requests share it. */
export function signedSignalRateLimit(db:D1Database,now=Date.now()){
 return consumeRateLimit(db,`signed-signals:${Math.floor(now/60000)}`,600,now);
}
/** Invalid/unconfigured traffic cannot spend the authenticated budget of a provider or a source. */
export async function rejectedRateLimit(db:D1Database,request:Request,now=Date.now()){
 return consumeRateLimit(db,`public:${await publicIdentity(request,now)}`,300,now);
}
