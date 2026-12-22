/** The approved row owns the deal, recipient and rendered copy. A record's
 * composition origin (including closed-deal history) is a separate fact.
 * Never substitute a draft, a timeline body or today's contact links. */
export function mailRows(projection:'metadata'|'message'|'preview',view:'current'|'approval'='current') {
  const text = projection==='metadata' ? '' : ',m.subject,m.body';
  const sender = projection==='preview' ? '' : ',m.operator_id,m.provider_message_id';
  const facts = view==='approval' ? 'm.created_at,m.approved_at,m.operator_id'
    : `m.state,m.created_at,m.approved_at,m.scheduled_at,m.first_attempt_at,m.updated_at${sender}`;
  const columns = `m.id,m.opportunity_id,m.contact_id,m.draft_id,m.revision,${facts}${text}`;
  // Without a deal, the mail to this person that names none.
  const match = 'm.opportunity_id IS ?1 AND (?2 IS NULL OR m.contact_id=?2)';
  return `SELECT ${columns},'opportunity' AS store,'opportunity' AS origin_type,
      m.opportunity_id AS origin_id,NULL AS history_opportunity_id
    FROM outbound_messages m WHERE ${match}
    UNION ALL
    SELECT ${columns},'record' AS store,x.origin_type,x.origin_id,x.history_opportunity_id
    FROM record_mail_outbound_messages m LEFT JOIN record_mail_context x ON x.draft_id=m.draft_id
    WHERE ${match}`;
}

export function previewMessages(db:D1Database,opportunityId:string,contactId:string) {
  return db.prepare(mailRows('preview')+' ORDER BY created_at,id').bind(opportunityId,contactId).all();
}

// A provider event has two clocks. Preserve both and decline to choose a
// timestamp if several entries match the same message and kind.
export function opportunityMailSql(projection:'metadata'|'message') {
  return `WITH page AS (
    SELECT * FROM (${mailRows(projection)})
    WHERE (?3 IS NULL OR id=?3) AND id>?4 ORDER BY id LIMIT ?5
  ), receipts AS (
    SELECT p.id AS message,t.kind,count(*) AS matches,
      CASE WHEN count(*)=1 THEN t.id END AS entry_id,
      CASE WHEN count(*)=1 THEN t.source END AS source,
      CASE WHEN count(*)=1 THEN t.occurred_at END AS occurred_at,
      CASE WHEN count(*)=1 THEN t.recorded_at END AS recorded_at
    FROM timeline_entry_records link JOIN timeline_entries t ON t.id=link.timeline_entry_id
    JOIN page p ON p.id=CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.messageId') END
    WHERE link.record_type=iif(?1 IS NULL,'contact','opportunity') AND link.record_id=coalesce(?1,?2)
      AND t.kind IN ('message.accepted','message.failed','message.reconciling','message.delivery-unknown',
        'provider.delivered','provider.bounce','provider.dropped')
      AND NOT EXISTS(SELECT 1 FROM timeline_entry_records other WHERE other.timeline_entry_id=t.id
        AND other.record_type='contact' AND other.record_id IS NOT p.contact_id)
    GROUP BY p.id,t.kind
  )
  SELECT p.*, (SELECT json_group_array(json_object('kind',kind,'matches',matches,'entry_id',entry_id,'source',source,
      'occurred_at',occurred_at,'recorded_at',recorded_at) ORDER BY kind)
    FROM receipts WHERE message=p.id) AS receipts
  FROM page p ORDER BY p.id`;
}
