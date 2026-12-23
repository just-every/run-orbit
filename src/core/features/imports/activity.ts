/** Every system spells these in its own capitals; “Highest” and “Lowest” have no step of their own here. */
export const taskDone=(status:string|undefined)=>/^completed$/i.test(status??'');
/** Nobody has to do these any more, and nobody did them. */
export const taskCancelled=(status:string|undefined)=>/^cancell?ed$/i.test(status??'');
const types=['call','email','meeting'] as const;
export const taskType=(type:string|undefined)=>types.find(known=>known===type?.toLowerCase())??'other';
export const taskPriority=(priority:string|undefined)=>/^high(est)?$/i.test(priority??'')?'high' as const:/^low(est)?$/i.test(priority??'')?'low' as const:'normal' as const;
