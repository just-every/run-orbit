/** Sites where many firms keep a page. A page there says nothing of the domain a firm has, and two firms must not become one for it. */
const sharedSites=/(^|\.)(facebook\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|youtube\.com|tiktok\.com|pinterest\.com|xing\.com|yelp\.com|linktr\.ee|sites\.google\.com|business\.site)$/;

/** Other systems export a company's website as a full address. Its domain is the host, without `www.`; null when it is only a page on a shared site. */
export function websiteDomain(value:string|undefined){
 const website=value?.trim().toLowerCase();
 if(!website)return null;
 const address=website.includes('//')?website:`https://${website}`,url=URL.canParse(address)?new URL(address):null;
 const domain=(url&&!url.username?url.hostname:website).replace(/^www\./,'');
 return url&&url.pathname!=='/'&&sharedSites.test(domain)?null:domain;
}
export const isDomain=(domain:string)=>/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain);
