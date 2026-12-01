import { identityMatch, identityPatterns } from '../records/erasure-identity';

/** Remove every revision of a definition containing the erased mailbox. */
export function sequenceMailboxErasure(db: D1Database, identities: string[]): D1PreparedStatement[] {
  return identities.map(identity => db.prepare(`DELETE FROM sales_sequence_versions
    WHERE sequence_id IN (SELECT v.sequence_id FROM sales_sequence_versions v
      WHERE ${identityMatch('v.name')} OR EXISTS (
        SELECT 1 FROM json_each(v.steps_json) step WHERE
        ${['subject', 'body', 'instructions'].map(field => identityMatch(`json_extract(step.value,'$.${field}')`)).join(' OR ')}
      ))`).bind(...Array.from({ length: 4 }, () => identityPatterns(identity)).flat()));
}
