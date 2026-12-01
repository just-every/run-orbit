import { identityMatch, identityPatterns } from '../records/erasure-identity';
import { redactionSql } from '../settings/erasure-redaction';

const stepTextFields = ['subject', 'body', 'instructions'] as const;

/** Remove every revision of a definition containing the erased mailbox. */
export function sequenceMailboxErasure(db: D1Database, identities: string[]): D1PreparedStatement[] {
  return identities.map(identity => db.prepare(`DELETE FROM sales_sequence_versions
    WHERE sequence_id IN (SELECT v.sequence_id FROM sales_sequence_versions v
      WHERE ${identityMatch('v.name')} OR EXISTS (
        SELECT 1 FROM json_each(v.steps_json) step WHERE
        ${stepTextFields.map(field => identityMatch(`json_extract(step.value,'$.${field}')`)).join(' OR ')}
      ))`).bind(...Array.from({ length: 4 }, () => identityPatterns(identity)).flat()));
}

/** A mailbox identifies an operator globally. A display name applies only to their own text. */
export function sequenceOperatorErasure(db: D1Database, id: string, mailbox: string, name?: string): D1PreparedStatement[] {
  function redactText(value: string, boundary: 'email' | 'word', scope: string, owners: string[]) {
    const replacement = 'Erased operator';
    const matches = (column: string) => boundary === 'email' ? identityMatch(column) : `instr(lower(${column}),lower(?))>0`;
    return [
      db.prepare(`UPDATE sales_sequence_versions SET name=${redactionSql('name', boundary)}
        WHERE ${scope} AND ${matches('name')}`).bind(value, replacement, ...owners, value),
      ...stepTextFields.map(field => {
        const path = `'$.${field}'`, column = `json_extract(step.value,${path})`;
        return db.prepare(`UPDATE sales_sequence_versions SET steps_json=(
          SELECT json_group_array(json(CASE WHEN ${column} IS NULL THEN step.value
            ELSE json_set(step.value,${path},${redactionSql(column, boundary)}) END) ORDER BY step.key)
          FROM json_each(sales_sequence_versions.steps_json) step
        ) WHERE ${scope} AND EXISTS (
          SELECT 1 FROM json_each(sales_sequence_versions.steps_json) step WHERE ${matches(column)}
        )`).bind(value, replacement, ...owners, value);
      }),
    ];
  }
  return [
    ...redactText(mailbox, 'email', '1=1', []),
    ...(name ? redactText(name, 'word', 'owner_id=?', [id]) : []),
  ];
}
