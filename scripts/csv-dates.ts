import {numericDate} from '../src/core/features/imports/source-time';
import {sendTimes, type DateOrder} from '../src/core/features/switch-on/send-times';

const dateFields = ['close_date','created_at','closed_at','occurred_at','due_at'];
/** Old tools write 05/01/2027 the way the exporting person's country does, so each file says which way that is. Such dates then travel as
 * 2027-01-05, with their time still on the workspace clock. */
export function datesInOrder(name:string, headers:string[], rows:string[][], mapping:Record<string,string>, order?:DateOrder){
 const found = dateFields.flatMap(field=>{
  const at = mapping[field]===undefined ? -1 : headers.indexOf(mapping[field]);
  return at<0 ? [] : rows.flatMap((values,index)=>numericDate.test(values[at]??'') ? [{values,at,row:index+2,text:values[at].trim()}] : []);
 });
 if(!found.length) return;
 const texts = found.map(({text})=>text), looks = sendTimes(texts,'UTC').order;
 if(!order){
  const {text,at} = found[0], day = (chosen:DateOrder) => {const time = sendTimes([text],'UTC',chosen).read(text); return 'at' in time ? new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'long'}).format(new Date(time.at)) : '';};
  const readings = [...new Set([day('day-first'),day('month-first')])].filter(Boolean);
  throw new Error(`${name}: the column “${headers[at]}” holds dates like ${text}${readings.length>1 ? `, which is ${readings.join(' or ')}` : ''}. Add "dates": "day-first" or "dates": "month-first" to this file in the manifest.${looks==='day-first' || looks==='month-first' ? ` Its own dates look ${looks}.` : ''}`);
 }
 const wall = sendTimes(texts,'UTC',order), elsewhere = sendTimes(texts,'Asia/Tokyo',order);
 for(const {values,at,row,text} of found){
  if(Number(numericDate.exec(text)![order==='day-first' ? 2 : 1])>12) throw new Error(`${name} row ${row}: ${text} in “${headers[at]}” cannot be ${order}. Correct the date, or the "dates" of this file in the manifest.`);
  const time = wall.read(text), other = elsewhere.read(text);
  // A date nobody can read stays as it is, and the plan lists its row. A time with an offset of its own is the same moment on every clock.
  if('at' in time && 'at' in other) values[at] = time.at===other.at ? time.at : time.dayOnly ? time.at.slice(0,10) : time.at.slice(0,19).replace('T',' ');
 }
}
