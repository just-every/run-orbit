import assert from 'node:assert/strict';

// A Date header is rounded down to seconds. Cross the acceptance second
// before signing a reply, then keep its original Date on every replay.
export async function nextMailDate(){
  await new Promise(resolve=>setTimeout(resolve,1001-Date.now()%1000));
  return new Date().toUTCString();
}

export async function expectReturn(response:Response,outcome:'applied'|'duplicate-of-applied'|'unlinked'|'conflict'){
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{accepted:true,results:[{index:0,outcome}]});
}

export interface ReturnWire {
  headers: Record<string,string>;
  reply_to: {email:string};
  custom_args: {rer_delivery_id:string};
  personalizations: {to:{email:string}[]}[];
}

/** Disposable fixture only. Retain the exact original wire route at the fake
 * network edge, before the provider response. Never derive it from a reply. */
export async function retainReturnMailbox(db:D1Database,wire:ReturnWire){
  const address=wire.reply_to.email, parent=wire.headers['Message-ID'];
  assert.ok(address && parent);
  assert.equal(wire.personalizations.length,1);
  const to=wire.personalizations[0]!.to;
  assert.equal(to.length,1);
  const changes=await db.batch(['outbound_messages','record_mail_outbound_messages'].map(table=>
    db.prepare(`UPDATE ${table} SET mailbox_address=? WHERE state='queued' AND mailbox_address IS NULL
      AND message_id=? AND idempotency_key=? AND recipient_email=?`)
      .bind(address,parent,wire.custom_args.rer_delivery_id,to[0]!.email)));
  assert.equal(changes.reduce((total,row)=>total+row.meta.changes,0),1,'one original submission');
}
