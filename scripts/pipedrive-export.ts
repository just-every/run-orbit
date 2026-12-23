import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {email, positive} from '../src/core/features/imports/source';
import {activities, notes, type Links} from './pipedrive-activities';
import type {Item} from './pipedrive-batches';
import {addresses, copies, find, manifest, mergeRows, plain, readTable, website, type Finding, type Row, type Table} from './pipedrive-tables';

const valueColumn = 'Value in Pipedrive', addressColumn = 'Other email addresses in Pipedrive';
const text = (row:Row, column:string|undefined) => column ? row.values[column] : '';

/** Read a Pipedrive export into the rows Orbit's importer knows. Whatever cannot come is named, never dropped. */
export async function readPipedriveExport(manifestPath:string, clock:{now:number; timezone:string}){
 const hash = createHash('sha256'), read = (bytes:Buffer) => {hash.update(createHash('sha256').update(bytes).digest());};
 const settings = await readFile(manifestPath); read(settings);
 const choices = manifest.parse(JSON.parse(settings.toString('utf8'))), {files} = choices;
 const load = (name:keyof typeof files) => files[name] ? readTable(manifestPath,name,files[name],read) : null;
 const organizations = (await load('organizations'))!, people = (await load('people'))!, deals = (await load('deals'))!;
 const done = await load('activities'), written = await load('notes'), leads = await load('leads');
 const items:Item[] = [], rejected:Finding[] = [], warnings:Finding[] = [];
 const origin = (kind:string, table:Table, row:Row) => ({kind, file:table.file, row:row.line, id:row.id});

 const merged = {organization:mergeRows(organizations,choices.mergeCopies.organizations), person:mergeRows(people,choices.mergeCopies.people)};
 const known = {organization:new Set(organizations.rows.map(row=>row.id)), person:new Set(people.rows.map(row=>row.id)), deal:new Set(deals.rows.map(row=>row.id))};
 const into = {organization:choices.mergeCopies.organizations, person:choices.mergeCopies.people, deal:{} as Record<string,string>};
 for(const kind of ['organization','person'] as const){
  rejected.push(...merged[kind].gone.map(finding=>({...finding,kind})));
  warnings.push(...merged[kind].differs.map(finding=>({...finding,kind})));
 }
 const link = (kind:keyof typeof known, table:Table, row:Row, label:string) => {
  const column = table.headers.find(header=>plain(header)===`${kind} id`), id = text(row,column);
  if(!id) return '';
  if(known[kind].has(id)) return into[kind][id] ?? id;
  warnings.push({...origin(label,table,row),reason:`Its ${kind} ${id} is not in the export or stays behind, so this comes without that link.`});
  return '';
 };
 /** Every filled column nobody has a place for becomes a custom field with its own name. The name beside an ID says nothing the link does not. */
 const custom = (table:Table, row:Row, taken:(string|undefined)[]) => Object.fromEntries(table.headers.filter(header=>row.values[header] && !taken.includes(header) &&
  !choices.leaveOut.includes(header) && !/ id$/.test(plain(header)) && !/^(person organization|deal organization|deal contact person|lead organization|lead contact person)$/.test(plain(header))).map(header=>[header,row.values[header]]));

 const site = organizations.column('domain'), companyName = organizations.column('name'), siteOf = (row:Row) => website(text(row,site));
 const sharedWebsites = copies(merged.organization.rows,siteOf,{},row=>text(row,companyName)), siteTaken = new Set<string>();
 for(const row of merged.organization.rows){
  const domain = siteOf(row), own = domain && !siteTaken.has(domain) ? domain : '', owner = organizations.column('owner');
  if(domain && !own) warnings.push({...origin('organization',organizations,row),reason:`Another organization has the website ${domain}. Orbit keeps it on that one; this one comes with the website as a custom field.`});
  siteTaken.add(domain);
  items.push({kind:'company', origin:origin('organization',organizations,row), cells:{id:row.id,name:text(row,companyName),domain:own,owner:text(row,owner)},
   custom:custom(organizations,row,[organizations.headers.find(header=>plain(header)==='organization id'),companyName,owner,own ? site : undefined])});
 }

 for(const column of choices.stopColumns) if(!people.headers.includes(column)) throw new Error(`stopColumns: ${people.file} has no column “${column}”.`);
 const permission = people.column('permission'), stops = new Map<string,string>();
 const said = (row:Row) => choices.stopColumns.some(column=>positive(row.values[column])) ? 'Do not contact' : /^unsubscribed$/i.test(text(row,permission)) ? 'Unsubscribed' : /^bounced$/i.test(text(row,permission)) ? 'Bounced' : '';
 /** A no belongs to the person, whichever copy carries it and whether or not they have an address. A bounce belongs to the address. */
 const refused = new Map<string,string>();
 for(const row of people.rows){const word = said(row), id = into.person[row.id] ?? row.id; if(word && word!=='Bounced' && refused.get(id)!=='Do not contact') refused.set(id,word);}
 for(const row of people.rows) if(said(row)==='Bounced') for(const address of addresses(people,row).valid) stops.set(address,'Bounced');
 for(const row of people.rows){const word = refused.get(into.person[row.id] ?? row.id); if(word) for(const address of addresses(people,row).valid) stops.set(address,word);}
 const mail = (row:Row) => addresses(people,row).valid[0] ?? '', personName = people.column('name'), mailTaken = new Set<string>();
 const sharedAddresses = copies(merged.person.rows,mail,{},row=>text(row,personName));
 for(const row of merged.person.rows){
  const {columns,typed} = addresses(people,row), address = mail(row), own = address && !mailTaken.has(address) ? address : '', from = origin('person',people,row);
  if(address && !own) warnings.push({...from,reason:`Another person has the address ${address}. Orbit keeps it on that one, so this one comes without an address to write to.`});
  if(typed.length && !address) warnings.push({...from,reason:`“${typed.join(', ')}” is not an address mail can reach. The person comes without one; the text stays as a custom field.`});
  mailTaken.add(address);
  const phone = people.column('phone'), job = people.column('job_title'), other = find(people.headers,'phone mobile','phone home','phone other'), number = text(row,phone) || text(row,other), owner = people.column('owner'), rest = typed.filter(value=>email(value)!==own);
  items.push({kind:'contact', origin:from, cells:{id:row.id,name:text(row,personName),email:own,phone:number,job_title:text(row,job),company_ids:link('organization',people,row,'person'),owner:text(row,owner),
   permission:text(row,permission),dnc:refused.get(row.id) ?? (stops.get(own)==='Bounced' ? '' : stops.get(own) ?? ''),bounce:stops.get(own)==='Bounced' ? 'Bounced' : ''},
   custom:{...custom(people,row,[personName,...columns,number===text(row,phone) ? phone : undefined,number && number!==text(row,phone) ? other : undefined,job,owner]),...rest.length ? {[addressColumn]:rest.join(', ')} : {}}});
 }
 for(const [address,reason] of stops) items.push({kind:'suppression', origin:{kind:'stop',file:people.file,row:0,id:address}, cells:{id:address,email:address,reason}});

 const [title,stage,pipeline,amount,currency,status,owner,created,closed,won,lost,expected] = [deals.column('title'),deals.column('stage'),find(deals.headers,'pipeline'),deals.column('amount'),deals.column('currency'),deals.column('status'),deals.column('owner'),deals.column('created_at'),deals.column('closed_at'),find(deals.headers,'won time'),find(deals.headers,'lost time'),deals.column('close_date')];
 if(!stage || !status || !amount || !currency) throw new Error(`${deals.file} needs the columns Stage, Status, Value and Currency, or a deal cannot keep what it is worth and how it ended.`);
 const stageOf = (row:Row) => [text(row,pipeline),row.values[stage]].filter(Boolean).join(': ');
 const missing = [...new Set(deals.rows.map(stageOf))].filter(name=>!choices.stages[name]);
 for(const row of deals.rows){
  const from = origin('deal',deals,row), outcome = row.values[status].toLowerCase(), code = row.values[currency].toUpperCase(), foreign = code!==choices.currency && !choices.rates[code], price = row.values[amount], original = foreign ? `${price || 'No value'} ${row.values[currency]}` : price ? '' : 'No value';
  if(foreign ? !choices.otherCurrencies : !price && !choices.dealsWithoutValue){
   rejected.push({...from,reason:foreign ? `Its value is in ${row.values[currency]}. An Orbit workspace counts in one currency. Say in “rates” what 1 ${code} is worth in ${choices.currency}.` : 'Pipedrive has no value for it. Orbit has no empty value and would show 0.'}); known.deal.delete(row.id); continue;
  }
  if(original) warnings.push({...from,reason:foreign ? `Its value is in ${row.values[currency]}. It counts as 0 in every total in Orbit, and the custom field “${valueColumn}” keeps the amount.` : `Pipedrive has no value for it. Orbit shows 0 until someone prices it, and the custom field “${valueColumn}” says so.`});
  items.push({kind:'deal', origin:from, cells:{id:row.id,title:text(row,title),company_ids:link('organization',deals,row,'deal'),contact_ids:link('person',deals,row,'deal'),stage:stageOf(row),owner:text(row,owner),amount:original ? '0' : price,close_date:text(row,expected),
   status:outcome,currency:original ? choices.currency : code,created_at:text(row,created),closed_at:outcome==='open' ? '' : text(row,outcome==='won' ? won : lost) || text(row,closed)},
   custom:{...custom(deals,row,[title,pipeline,stage,amount,currency,status,owner,created,closed,won,lost,expected]),...original ? {[valueColumn]:original} : {}}});
 }
 if(leads) for(const row of leads.rows){
  const from = origin('lead',leads,row), name = text(row,find(leads.headers,'title'));
  if(!choices.leads){rejected.push({...from,reason:'Orbit takes a lead from this export as an open deal. Name a pipeline and stage for them in “leads”.'}); continue;}
  items.push({kind:'deal', origin:from, cells:{id:`lead-${row.id}`,title:name,company_ids:link('organization',leads,row,'lead'),contact_ids:link('person',leads,row,'lead'),stage:'leads',owner:text(row,find(leads.headers,'owner')),amount:'0',close_date:'',
   status:'open',currency:choices.currency,created_at:text(row,find(leads.headers,'lead created')),closed_at:''}, custom:{...custom(leads,row,[find(leads.headers,'title'),find(leads.headers,'owner'),find(leads.headers,'lead created')]),[valueColumn]:text(row,find(leads.headers,'value')) || 'No value'}});
 }

 // A lead comes as an open deal, and what was written on it comes with it.
 const leadDeals = new Set(items.filter(item=>item.origin.kind==='lead').map(item=>item.cells.id));
 const leadDeal = (table:Table, row:Row) => {const id = `lead-${text(row,table.headers.find(header=>plain(header)==='lead id'))}`; return leadDeals.has(id) ? id : '';};
 const links = (table:Table, label:string) => (row:Row):Links => ({company_ids:link('organization',table,row,label),contact_ids:link('person',table,row,label),deal_ids:link('deal',table,row,label) || leadDeal(table,row)});
 const names = new Map(merged.person.rows.map(row=>[row.id,text(row,personName)]));
 if(done){const result = activities(done,choices,links(done,'activity'),id=>names.get(id)!,clock); items.push(...result.entries); rejected.push(...result.rejected); warnings.push(...result.warnings);}
 if(written){const result = notes(written,links(written,'note'),clock); items.push(...result.entries); rejected.push(...result.rejected);}
 const unnamed = [...new Set(items.filter(item=>['company','contact','deal','task'].includes(item.kind)).map(item=>item.cells.owner).filter(Boolean))].filter(name=>!Object.hasOwn(choices.owners,name));
 const undecided = [missing.length ? `Say in “stages” which Orbit pipeline and stage each of these is: ${missing.join('; ')}.` : '',
  unnamed.length ? `Say in “owners” whose work this becomes, by the email of an Orbit user, or null for nobody: ${unnamed.join('; ')}.` : ''].filter(Boolean);
 if(undecided.length) throw new Error(undecided.join('\n'));
 return {choices, items, rejected, warnings, sharedWebsites, sharedAddresses, digest:hash.digest('hex')};
}
export type PipedriveExport = Awaited<ReturnType<typeof readPipedriveExport>>;
