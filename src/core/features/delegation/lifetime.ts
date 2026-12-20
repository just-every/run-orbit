/** The original NOT NULL TEXT column stores an ISO deadline. Only an explicit
 * native choice writes this tag. A missing or malformed deadline is never open. */
export const untilRevoked='until-revoked';
export const withinLifetime=`((g.id GLOB 'selected-*' AND g.expires_at='${untilRevoked}') OR (g.expires_at GLOB '????-??-??T??:??:??*Z' AND julianday(g.expires_at)>julianday('now')))`;
export const expiresAt=(stored:string)=>stored===untilRevoked?null:stored;
export function expiryFor(duration:'30-days'|typeof untilRevoked,now:number){
 return duration===untilRevoked?untilRevoked:new Date(now+30*86400000).toISOString();
}
