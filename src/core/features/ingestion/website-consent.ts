/** What the words a person agreed to on another website allow. Orbit reads only these line openings and the older
 * exact sentence. Any other wording allows nothing and waits for a person. */
const replyLine='Reply to this enquiry, not marketing: ',marketingLine='Email marketing: ';
const olderReplySentence='Please reply to me by email about this enquiry.';

/** GLOB matches case and, unlike LIKE, needs no escape. The class asks for words after the opening. */
const text="json_extract(s.payload_json,'$.data.consent.text')",dated="json_extract(s.payload_json,'$.data.consent.at') IS NOT NULL";
const opens=(line:string)=>`(char(10)||${text}) GLOB '*'||char(10)||'${line}[^ '||char(9,10,13)||']*'`;
/** For a signal aliased s: the enquiry may have one direct answer. */
export const websiteReplySql=`(${dated} AND (${text}='${olderReplySentence}' OR ${opens(replyLine)}))`;
/** For a signal aliased s: the person asked for email marketing. */
export const websiteMarketingSql=`(${dated} AND ${opens(marketingLine)})`;

/** The same rule for an enquiry that is arriving: the marketing line is returned as the person saw it. */
export function websiteConsent(consent:{text?:string|null;at?:string|null}|null|undefined){
 if(!consent?.text||!consent.at)return {reply:false,marketing:null};
 const line=(opening:string)=>consent.text!.split('\n').find(value=>value.startsWith(opening)&&/^[^ \t\r]/.test(value.slice(opening.length)))?.trim()??null;
 return {reply:consent.text===olderReplySentence||line(replyLine)!==null,marketing:line(marketingLine)};
}
