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

/** Read-only evidence at the fake network edge. Orbit must already hold the
 * exact wire route, in one store only, before its request leaves the Worker. */
export async function retainedReturnRoute(db:D1Database,wire:ReturnWire){
 const parent=wire.headers['Message-ID'];
 assert.ok(wire.reply_to.email && parent);
 assert.equal(wire.personalizations.length,1);
 const to=wire.personalizations[0]!.to;
 assert.equal(to.length,1);
 const select=(prefix:string)=>`SELECT r.reply_to,r.message_id FROM ${prefix}outbound_return_routes r
  JOIN ${prefix}outbound_messages m ON m.id=r.outbound_id AND r.attempt=m.attempt_count AND r.claimed_at=m.claimed_at
  WHERE m.message_id=?1 AND m.idempotency_key=?2 AND m.recipient_email=?3 AND m.state='queued'
   AND m.mailbox_submission_claimed=1 AND m.mailbox_source_id IS NULL AND m.mailbox_address IS NULL`;
 const rows=(await db.prepare(select('')+' UNION ALL '+select('record_mail_'))
  .bind(parent,wire.custom_args.rer_delivery_id,to[0]!.email).all()).results;
 assert.deepEqual(rows,[{reply_to:wire.reply_to.email,message_id:parent}],'one retained route for the submitted original');
}
