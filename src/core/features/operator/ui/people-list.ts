/** A pasted or uploaded list of people, one per line: "Name, email", "Name <email>", "email, Name", a bare email, or a
 * spreadsheet's rows (tabs, commas or semicolons). A header row naming its columns is read by those names and skipped.
 * No ID column and nothing else is needed. */
export interface ListPerson {line:number;name:string;email:string;nameFromEmail:boolean}
export interface ListProblem {line:number;text:string;reason:string}

const emailPattern=/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const angle=/^(.*?)<([^<>]+)>\s*$/;

/** One line split on its delimiter, honouring double quotes ("Nair, Priya",priya@example.org). */
function cells(line:string){
 const delimiter=line.includes('\t')?'\t':line.includes(';')&&!line.includes(',')?';':',';
 const out:string[]=[];let cell='',quoted=false;
 for(let i=0;i<line.length;i++){const ch=line[i]!;
  if(ch==='"'){if(quoted&&line[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(ch===delimiter&&!quoted){out.push(cell);cell='';}
  else cell+=ch;}
 out.push(cell);return out.map(value=>value.trim());
}

/** "priya.nair" → "Priya Nair": a readable name when a line gives only an address. */
function nameFromEmail(email:string){return email.split('@')[0]!.split(/[._+-]+/).filter(part=>part&&!/^\d+$/.test(part)).map(part=>part[0]!.toUpperCase()+part.slice(1)).join(' ')||email;}

type Header={email:number;name:number[]};
/** A row with no address whose cells name an email column is a header; its name columns are read in order. */
function header(row:string[]):Header|null{
 const names=row.map(value=>value.toLowerCase().replace(/[^a-z]/g,''));
 const email=names.findIndex(value=>value==='email'||value==='emailaddress'||value==='mail'||value==='email1');
 if(email<0)return null;
 const full=names.findIndex(value=>value==='name'||value==='fullname'||value==='contactname'||value==='displayname');
 const first=names.findIndex(value=>value==='firstname'||value==='givenname'),last=names.findIndex(value=>value==='lastname'||value==='surname'||value==='familyname');
 return {email,name:full>=0?[full]:[first,last].filter(index=>index>=0)};
}

export function readPeopleList(text:string){
 const people:ListPerson[]=[],problems:ListProblem[]=[],seen=new Map<string,number>();
 let columns:Header|null=null;
 text.split(/\r?\n/).forEach((raw,index)=>{
  const line=index+1,trimmed=raw.trim();if(!trimmed)return;
  let name='',email='';
  const bracket=trimmed.match(angle);
  if(bracket){name=bracket[1]!.replace(/[",;\t]+$/,'').replace(/^"|"$/g,'').trim();email=bracket[2]!.trim();}
  else{
   const row=cells(trimmed);
   if(!row.some(value=>emailPattern.test(value))){const found=header(row);if(found&&!people.length&&!columns){columns=found;return;}problems.push({line,text:trimmed,reason:'No email address on this line.'});return;}
   if(columns&&emailPattern.test(row[columns.email]??'')){email=row[columns.email]!;name=columns.name.map(at=>row[at]??'').filter(Boolean).join(' ');}
   else{email=row.find(value=>emailPattern.test(value))!;name=row.filter(value=>value&&value!==email&&!emailPattern.test(value)).slice(0,2).join(' ');}
  }
  email=email.toLowerCase();
  if(!emailPattern.test(email)){problems.push({line,text:trimmed,reason:'This email address is not valid.'});return;}
  const before=seen.get(email);if(before){problems.push({line,text:trimmed,reason:`Same email as line ${before}.`});return;}
  seen.set(email,line);
  // "Okafor, Marta" (a contacts export's Last, First) reads "Marta Okafor", so a first-name greeting opens with Marta.
  const flipped=name.match(/^\s*([^,]+),\s*([^,]+?)\s*$/);
  const given=(flipped?`${flipped[2]} ${flipped[1]}`:name).slice(0,200).trim();
  people.push({line,email,name:given||nameFromEmail(email),nameFromEmail:!given});
 });
 return {people,problems};
}
