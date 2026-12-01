export function leadErasureStatements(db: D1Database, target: { leadId: string } | { contactId: string; emailKeys: string[] }) {
  const byLead = 'leadId' in target;
  const condition = byLead ? 'l.id=?' : 'l.contact_id=? OR l.email_key IN (SELECT lower(trim(value)) FROM json_each(?))';
  const bindings = byLead ? [target.leadId] : [target.contactId, JSON.stringify(target.emailKeys)];
  return [
    db.prepare(`DELETE FROM timeline_entries WHERE id IN (
      SELECT e.entry_id FROM record_lead_entries e JOIN record_leads l ON l.id=e.lead_id WHERE ${condition}
    )`).bind(...bindings),
    db.prepare(`DELETE FROM record_leads AS l WHERE ${condition}`).bind(...bindings),
  ];
}
