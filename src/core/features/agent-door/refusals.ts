import {defineTool,ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {createCompanyRelay} from '../../platform/company-relay';
import {carriedStopStatement} from '../records/company-stops';
import {contactEmailKey} from '../records/identity';
import {formerOwnersSql} from '../records/former-addresses';
import {audit,timeline} from '../records/shared';
import {contactSuppressionStatements,erasedAddressPredicate,suppressionHashes,suppressionPredicate,suppressionStatements} from '../records/suppression';
import {contactStopStatements} from '../records/suppression-effects';
import {contactSchema} from '../records/schema';
import {AgentAccess,agentDatabase} from './native-access';
import {objectSchema,resultSchema,standard} from './records';

/** Someone asked to be left alone. Orbit keeps a keyed proof of the address, never the address
 * itself, so a person who is not in the CRM does not enter it by refusing. */
export function refusalTools(bindings:PlatformBindings) {
  const address=(args:Record<string,unknown>)=>{
    let key:string|null=null;
    try{key=contactEmailKey(String(args.email));}catch{/* Not one address: refused by name below. */}
    if(!key||!contactSchema.safeParse({email:key}).success)throw new ToolRefusal('invalid_arguments','Give one email address.',{field:'email'});
    return key;
  };
  return [defineTool({
    name:'orbit.contacts.record_refusal',title:'Record that an address asked to be left alone',
    description:'Use this when a person asked, in any tool or conversation, not to be contacted. Orbit then refuses email to the address and refuses it as a lead. '
      +'No contact is created and the address itself is not kept. A person already in the CRM becomes do-not-contact, and their scheduled email is cancelled. '
      +'Where the company’s mail relay carries mail, that also ends every newsletter and list the company sends them, from any tool. '
      +'Sending it again is a new request, with its own time for the company’s other tools: send it once each time they ask. Only a person can lift a refusal, in Orbit.',
    scope:'records:write',readOnly:false,classes:['standard'],clauses:['RECORD-012'],
    outputSchema:resultSchema({refused:{type:'boolean'},changed:{type:'boolean'},contact:{type:['object','null'],additionalProperties:true},next:{type:'string'}}),
    inputSchema:objectSchema({email:{type:'string',minLength:3,maxLength:320},source:{type:'string',minLength:1,maxLength:100,description:'Where they said it: the tool or channel, never their name or address.'}}),
    classify:async(_args,ctx)=>{await new AgentAccess(bindings,ctx).fullOperator();return standard();},
    summary:args=>({target:{name:`An address at ${address(args).split('@')[1]}`},items:['Refuse all email to this address',`Said in: ${args.source}`]}),
    run:async(args,ctx)=>{
      const email=address(args),at=new Date().toISOString(),access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),db=agentDatabase(bindings.DB,access,actor,ctx);
      // Whoever has the address now comes first. Whoever had it before asked as well.
      const [known,...others]=(await bindings.DB.prepare(`WITH now AS (SELECT id FROM contacts WHERE email_key=?1 UNION SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key=?1)
        SELECT id,contactability FROM contacts WHERE id IN now OR id IN(SELECT id FROM (${formerOwnersSql('json_array(?1)')})) ORDER BY id IN now DESC,id`).bind(email).all<{id:string;contactability:string}>()).results;
      const refused=await bindings.DB.prepare(`SELECT 1 WHERE ${suppressionPredicate(await suppressionHashes(bindings.DB,email))}`).first();
      const erased=await bindings.DB.prepare(`SELECT 1 WHERE ${erasedAddressPredicate(await suppressionHashes(bindings.DB,email))}`).first();
      const changed=!refused||[known,...others].some(person=>person&&person.contactability!=='do_not_contact');
      const said={at,said_to:`Orbit, recorded by an agent: ${args.source}`,asked:true as const};
      // The company's mail relay hears every refusal, also from somebody Orbit already held back for another reason.
      await db.batch([
        // Somebody Orbit has no record of is written down nowhere else, so their proof says when and where, unless they were erased. It waits for a
        // relay not yet connected too.
        ...!known?[...await suppressionStatements(db,[email],undefined,erased?undefined:said),
          ...createCompanyRelay(bindings)?[carriedStopStatement(db,[{email,at}])]:[]]:changed
          ?[...await contactStopStatements(db,known.id,[email],'asked',{at}),...timeline(db,ctx.person.id,'contact',known.id,'contactability.stopped',{source:args.source},at)]
          // Their own proof, so that undoing an import that held them back for a missing permission does not lift what they said.
          :await contactSuppressionStatements(db,known.id,'asked',said),
        ...(await Promise.all(others.filter(person=>person.contactability!=='do_not_contact').map(async({id})=>[
          ...await contactStopStatements(db,id,[],'asked',{at}),...timeline(db,ctx.person.id,'contact',id,'contactability.stopped',{source:args.source},at)]))).flat(),
        // The receipt names who recorded it and where it was said, never the address.
        ...known||changed?[audit(db,ctx.person.id,'contact.refusal_recorded',known?'contact':'mailbox',known?.id??'not-in-crm',{source:args.source},at)]:[],
      ]);
      return {result:{refused:true,changed,contact:known?{id:known.id,contactability:'do_not_contact'}:null,
        next:'The refusal is recorded, and Orbit writes to this address no more. It covers Orbit’s own mail, and the company’s mail relay where Orbit sends through one. '
          +'Record the stop in every other tool that can email this person too, with the scope they gave it, such as news but not bills.'},did:changed?'Recorded the refusal. Orbit writes to this address no more.':'This refusal was already recorded. Orbit writes to this address no more.'};
    },
  })];
}
