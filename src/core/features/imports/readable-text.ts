const named:Record<string,string> = {amp:'&',lt:'<',gt:'>',quot:'"',apos:'’',nbsp:' ',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',ndash:'–',mdash:'—',hellip:'…',euro:'€',bull:'•'};
const entity = (whole:string,code:string) => {
 if(code[0]!=='#') return named[code.toLowerCase()] ?? whole;
 const point = /^#x/i.test(code) ? parseInt(code.slice(2),16) : Number(code.slice(1));
 return Number.isInteger(point) && point>0 && point<=0x10ffff ? String.fromCodePoint(point) : whole;
};
/** Some CRMs keep rich text as HTML. People read the words; text without markup passes unchanged. */
export function readableText(value:string){
 if(!/<\/?(?:p|div|br|span|a|ul|ol|li|strong|b|em|i|u|h[1-6]|table|tr|td|img|blockquote)\b[^>]*>/i.test(value)) return value;
 return value.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  .replace(/<a\b[^>]*?href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,(_,href:string,text:string)=>text.includes(href) ? text : `${text} (${href})`)
  .replace(/<li\b[^>]*>/gi,'- ').replace(/<br\b[^>]*>|<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi,'\n').replace(/<[^>]+>/g,'')
  .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi,entity).replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
