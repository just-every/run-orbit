/** Every system spells these in its own capitals; “Highest” and “Lowest” have no step of their own here. */
export const taskDone=(status:string|undefined)=>/^completed$/i.test(status??'');
export const taskPriority=(priority:string|undefined)=>/^high(est)?$/i.test(priority??'')?'high' as const:/^low(est)?$/i.test(priority??'')?'low' as const:'normal' as const;
