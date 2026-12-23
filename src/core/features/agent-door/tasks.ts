import {z} from 'zod';
import {defineTool,ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {agentTaskAuthority} from '../tasks/authority';
import {TaskError,type SalesTask} from '../tasks/contracts';
import {createTask,updateTask} from '../tasks/mutations';
import {listTasks,readTask} from '../tasks/repository';
import {refused,reread} from './answers';
import {fullSeller} from './evidence';
import {agentDatabase} from './native-access';
import {kindSchema,nativeRecords,objectSchema,outputSchema,recordUri,standard,string} from './records';

const operator={type:['string','null'],maxLength:26};
const fields={title:{type:'string',minLength:1,maxLength:300},due_at:{type:'string',format:'date-time'},owner_id:operator,
  priority:{type:'string',enum:['low','normal','high','urgent']},type:{type:'string',enum:['call','email','meeting','follow_up','other']},notes:{type:'string',maxLength:20000}};
const shown=(task:SalesTask)=>({id:task.id,title:task.title,status:task.status,due_at:task.dueAt,priority:task.priority,type:task.type,notes:task.notes,
  record:{kind:task.recordType,id:task.recordId,name:task.recordLabel},owner_id:task.ownerId,owner:task.ownerName,recurrence:task.recurrence,revision:task.revision});

function instant(value:unknown) {
  const parsed=z.iso.datetime({offset:true}).safeParse(value);
  if(!parsed.success)throw new ToolRefusal('invalid_arguments','due_at must be a time with its UTC offset, such as 2027-01-12T09:00:00Z.',{field:'due_at',reason:'invalid'});
  return new Date(parsed.data).toISOString();
}
/** Tasks keep their own words for a refusal; the door names what to do next. */
async function native<T>(work:()=>Promise<T>):Promise<T> {
  try {return await work();} catch(error) {
    if(!(error instanceof TaskError))throw error;
    if(error.status===403||error.status===404)throw refused('resource_unavailable');
    if(error.status===503)throw refused('unavailable');
    throw new ToolRefusal(error.status===409?'revision_conflict':'invalid_arguments',error.message,error.status===409?{next:reread}:{});
  }
}

/** TASK-001: the same native tasks a person sees on the Tasks page. Internal work only; nothing here writes to a customer. */
export function taskTools(bindings:PlatformBindings) {
  const read=async(args:Record<string,unknown>,ctx:ToolContext)=>{await fullSeller(bindings,ctx);return native(()=>readTask(bindings.DB,String(args.id)));};
  const writer=async(ctx:ToolContext)=>{
    const {access,actor}=await nativeRecords(bindings,ctx);
    return {db:agentDatabase(bindings.DB,access,actor,ctx),actor:{operatorId:ctx.person.id},authority:agentTaskAuthority(ctx.person.id)};
  };
  return [
    defineTool({name:'orbit.tasks.list',title:'Read the team’s tasks',
      description:'Open tasks in due order for the whole team, each with its record, owner, notes and revision. Set due_through (a date in the workspace’s time zone) for what is due by the end of that day, overdue work included: the last day of the week gives this week’s work. owner_id narrows to one person, or unassigned. Set include_finished for completed and cancelled tasks too.',
      scope:'records:read',readOnly:true,inputSchema:objectSchema({due_through:{type:'string',format:'date'},owner_id:string,include_finished:{type:'boolean'},offset:{type:'integer',minimum:0,maximum:1000000}},[]),
      outputSchema,classes:['standard'],clauses:['TASK-001'],untrusted:true,
      classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},
      run:async(args,ctx)=>{
        await fullSeller(bindings,ctx);
        const list=await listTasks(bindings.DB,ctx.person.id,{view:args.include_finished?'all':'open',owner:args.owner_id?String(args.owner_id):'all',offset:Number(args.offset??0),...args.due_through?{dueThrough:String(args.due_through)}:{}});
        return {result:{tasks:list.tasks.map(shown),today:list.today,timezone:list.timezone,next_offset:list.more?list.offset+list.tasks.length:null}};
      }}),
    defineTool({name:'orbit.tasks.create',title:'Create a task',
      description:'Save one internal task on a company, contact or deal, with a due time and an owner (null for nobody). Use it for the next step a person or agent should take, such as the call after a move. It sends nothing to a customer.',
      scope:'records:write',readOnly:false,inputSchema:objectSchema({kind:kindSchema,id:string,...fields},['kind','id','title','due_at','owner_id']),outputSchema,classes:['standard'],clauses:['TASK-001'],
      classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},
      summary:args=>({target:{id:String(args.id)},items:[String(args.title),`Due: ${args.due_at}`,`Owner: ${args.owner_id??'nobody'}`,...args.notes?[String(args.notes)]:[]]}),
      run:async(args,ctx)=>{
        await fullSeller(bindings,ctx);
        const {db,actor,authority}=await writer(ctx),dueAt=instant(args.due_at),{timezone}=await listTasks(bindings.DB,ctx.person.id,{view:'today',offset:0});
        const saved=await native(()=>createTask(db,actor,{title:String(args.title).trim(),recordType:args.kind as SalesTask['recordType'],recordId:String(args.id),ownerId:args.owner_id as string|null,dueAt,
          priority:(args.priority??'normal') as SalesTask['priority'],type:(args.type??'follow_up') as SalesTask['type'],notes:String(args.notes??''),recurrence:'none',timezone,reminderMinutes:null},authority));
        return {result:shown(await readTask(bindings.DB,saved.id)),did:'Created the task.',resources:[{uri:recordUri(String(args.kind),String(args.id)),name:'The task’s record'}]};
      }}),
    defineTool({name:'orbit.tasks.update',title:'Finish or change a task',
      description:'Set status to completed when the work is done, or cancelled when it will not be done. Cancelling a repeating task (recurrence other than none) ends the whole series; complete it instead to keep the next one. Give only what changes: title, due_at, owner_id, priority, type or notes. Send the task’s revision from orbit.tasks.list as expected_revision. Completing a task records your word that it was done; it sends nothing.',
      scope:'records:write',readOnly:false,inputSchema:objectSchema({id:string,status:{type:'string',enum:['open','completed','cancelled']},...fields},['id']),outputSchema,classes:['standard'],clauses:['TASK-001'],
      revisionType:'string',revision:async(args,ctx)=>(await read(args,ctx)).revision,
      target:async(args,ctx)=>{const task=await read(args,ctx);return {kind:task.recordType,id:task.recordId};},
      classify:async(_args,ctx)=>{await fullSeller(bindings,ctx);return standard();},
      summary:async(args,ctx)=>{
        const task=await read(args,ctx),items=Object.entries(args).filter(([key])=>key==='status'||key in fields).map(([key,value])=>`${key}: ${value??'nobody'}`);
        if(args.status==='cancelled'&&task.recurrence!=='none')items.push(`Ends the whole ${task.recurrence} series`);
        return {target:{id:String(args.id),name:task.title},items};
      },
      run:async(args,ctx)=>{
        const task=await read(args,ctx),{db,actor,authority}=await writer(ctx);
        await native(()=>updateTask(db,actor,task.id,{title:String(args.title??task.title).trim(),recordType:task.recordType,recordId:task.recordId,ownerId:args.owner_id===undefined?task.ownerId:args.owner_id as string|null,
          dueAt:args.due_at===undefined?task.dueAt:instant(args.due_at),priority:(args.priority??task.priority) as SalesTask['priority'],type:(args.type??task.type) as SalesTask['type'],notes:String(args.notes??task.notes),
          recurrence:task.recurrence,timezone:task.timezone,reminderMinutes:task.reminderMinutes,status:(args.status??task.status) as SalesTask['status'],revision:String(args.expected_revision??task.revision)},authority));
        const saved=await readTask(bindings.DB,task.id);
        return {result:shown(saved),did:`Saved the task. It is ${saved.status}.`};
      }}),
  ];
}
