/** Mail domains anyone can sign up for. Sharing one says nothing about sharing an employer. */
export const publicMailDomains = [
  'gmail.com','googlemail.com',
  'outlook.com','hotmail.com','hotmail.co.uk','hotmail.fr','hotmail.de','hotmail.it','hotmail.es','live.com','live.co.uk','live.nl','msn.com','outlook.com.au','outlook.de','outlook.fr',
  'yahoo.com','yahoo.co.uk','yahoo.co.in','yahoo.co.jp','yahoo.com.au','yahoo.com.br','yahoo.ca','yahoo.de','yahoo.es','yahoo.fr','yahoo.it','ymail.com','rocketmail.com',
  'icloud.com','me.com','mac.com','aol.com','aim.com',
  'proton.me','protonmail.com','pm.me','tutanota.com','tuta.com','fastmail.com','hey.com','zoho.com','zohomail.com','mail.com','email.com','inbox.com','hushmail.com',
  'gmx.com','gmx.net','gmx.de','gmx.at','gmx.ch','web.de','t-online.de','freenet.de',
  'orange.fr','wanadoo.fr','free.fr','laposte.net','sfr.fr','libero.it','virgilio.it','tiscali.it','ziggo.nl','kpnmail.nl','planet.nl','home.nl','telenet.be','skynet.be',
  'btinternet.com','sky.com','virginmedia.com','talktalk.net','ntlworld.com','blueyonder.co.uk',
  'comcast.net','verizon.net','att.net','sbcglobal.net','bellsouth.net','cox.net','charter.net','earthlink.net','optonline.net','juno.com','shaw.ca','rogers.com','sympatico.ca','telus.net',
  'bigpond.com','bigpond.net.au','optusnet.com.au','iinet.net.au','xtra.co.nz',
  'mail.ru','yandex.ru','yandex.com','bk.ru','list.ru','inbox.ru','rambler.ru','seznam.cz','wp.pl','o2.pl','onet.pl','interia.pl',
  'qq.com','163.com','126.com','sina.com','foxmail.com','naver.com','daum.net','hanmail.net','rediffmail.com','uol.com.br','bol.com.br','terra.com.br',
];

/** The free-mail list in force. An owner's own list is used exactly as saved. Until
 * there is one, the common public domains apply, in new and existing workspaces alike. */
export function freeMailDomains(stored:string|null|undefined):string[] {
  const own = JSON.parse(stored||'[]') as string[];
  return own.length ? own : publicMailDomains;
}

/** What to save. The untouched common list stays unsaved, so it can grow with the product. */
export function ownFreeMailDomains(domains:string[]) {
  const common = new Set(publicMailDomains);
  return domains.length===common.size && domains.every(domain=>common.has(domain)) ? [] : domains;
}
