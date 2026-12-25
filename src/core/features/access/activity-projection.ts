/** Activity, and anything drawn from a record, can say what any of its fields held, so it goes to whoever reads them all.
 *
 * Each step is a relation that joins the one before it. Asked inside a condition instead, SQLite adds the depth of every
 * condition below it, and D1 refuses a statement deeper than 100. */
export interface ActivityScope {
  /** The reader's workspace, as SQL. */
  workspace:string;
  /** The rows of graph_records `r` this reader may see, as SQL. */
  rows:string;
}

/** The records whose activity this reader may see. `_legacy_fields` holds the fields they read. */
export function openRecordRelations({workspace,rows}:ActivityScope):string[] {
  const unseen = 'LEFT JOIN _legacy_derivable seen';
  return [
    `_legacy_withheld AS MATERIALIZED(SELECT held.id,field.key FROM main.graph_records held,json_each(held.fields_json) field WHERE held.workspace_id=${workspace}
      EXCEPT SELECT record_id,field FROM _legacy_fields)`,
    `_legacy_derivable AS MATERIALIZED(SELECT r.id,r.kind FROM main.graph_records r WHERE ${rows}
      EXCEPT SELECT r.id,r.kind FROM _legacy_withheld withheld JOIN main.graph_records r ON r.id=withheld.id)`,
    // A deal says something of its company, its people and whoever else took part in what happened on it.
    `_legacy_derived_opportunities AS MATERIALIZED(SELECT o.id FROM main.opportunities o JOIN _legacy_derivable own ON own.id=o.id AND own.kind='opportunity'
      EXCEPT SELECT o.id FROM main.opportunities o ${unseen} ON seen.id=o.company_id AND seen.kind='company' WHERE o.company_id IS NOT NULL AND seen.id IS NULL
      EXCEPT SELECT participant.opportunity_id FROM main.opportunity_contacts participant ${unseen} ON seen.id=participant.contact_id AND seen.kind='contact' WHERE seen.id IS NULL
      EXCEPT SELECT own.record_id FROM main.signal_links own JOIN main.signal_links other ON other.signal_id=own.signal_id ${unseen} ON seen.id=other.record_id AND seen.kind=other.record_type WHERE own.record_type='opportunity' AND seen.id IS NULL)`,
    `_legacy_open_records AS MATERIALIZED(SELECT id,kind FROM _legacy_derivable WHERE kind<>'opportunity' UNION ALL SELECT id,'opportunity' FROM _legacy_derived_opportunities)`,
  ];
}

const links = {signals:['signal_links','signal_id'],timeline_entries:['timeline_entry_records','timeline_entry_id']} as const;
export type ActivityTable = keyof typeof links;
export const isActivity = (table:string):table is ActivityTable => Object.hasOwn(links,table);

/** What happened, where every record it is linked to is open to this reader. */
export function openActivityRelation(table:ActivityTable):string {
  const [link,id] = links[table];
  return `_legacy_open_${table} AS MATERIALIZED(SELECT ${id} AS id FROM main.${link}
      EXCEPT SELECT link.${id} FROM main.${link} link LEFT JOIN _legacy_open_records seen ON seen.id=link.record_id AND seen.kind=link.record_type WHERE seen.id IS NULL)`;
}
