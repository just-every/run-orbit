/** Other systems export a company's website as a full address. Its domain is the host, without `www.`. */
export function websiteDomain(value:string|undefined){
 const website=value?.trim().toLowerCase();
 if(!website)return null;
 return (/^https?:\/\//.test(website)?URL.canParse(website)?new URL(website).hostname:website:website).replace(/^www\./,'');
}
