export interface WaitingDraftLink {id:string;subject:string;to:string}

export async function readWaitingDrafts():Promise<WaitingDraftLink[]>{const response=await fetch('/api/v1/today/drafts');if(!response.ok)throw Error('Waiting drafts could not load.');return (await response.json() as {drafts:WaitingDraftLink[]}).drafts;}

const SHOWN=3;
/** NOW's drafts line: while an agent's draft waits for a person, each one's link; the Brief lists any beyond the first few. */
export function DraftsLine({drafts}:{drafts:WaitingDraftLink[]|null}){
 if(!drafts?.length)return null;
 return <p className="now-line now-line--review" data-testid="now-drafts"><span>{drafts.length} {drafts.length===1?'draft waits':'drafts wait'} for you</span>{drafts.slice(0,SHOWN).map(draft=><a key={draft.id} href={`/app/drafts/${draft.id}`}>{draft.subject} (to {draft.to})</a>)}{drafts.length>SHOWN?<a href="/app/brief">All {drafts.length} in the Brief</a>:null}</p>;
}
