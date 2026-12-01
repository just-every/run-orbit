import {identityMatch, identityPatterns} from '../records/erasure-identity';

/** Withdraw the whole receipt when erasure makes its approved bytes unavailable. */
export function sequenceContactErasure(db: D1Database, id: string, identities: string[]) {
  return [
    db.prepare(`DELETE FROM sequence_batch_approvals WHERE id IN(
      SELECT approval_id FROM sequence_batch_recipients WHERE contact_id=?
    )`).bind(id),
    ...sequenceMailboxErasure(db, identities),
  ];
}

export function sequenceMailboxErasure(db: D1Database, identities: string[]) {
  return identities.flatMap(identity => {
    const plain = identityPatterns(identity);
    const json = identityPatterns(JSON.stringify(identity).slice(1, -1));
    const versionMatch = `${identityMatch('name')} OR ${identityMatch('steps_json')}`;
    return [
      db.prepare(`DELETE FROM sequence_batch_approvals
        WHERE id IN(SELECT approval_id FROM sequence_batch_recipients WHERE ${identityMatch('messages_json')})
          OR (sequence_id,version) IN(SELECT sequence_id,version FROM sequence_versions WHERE ${versionMatch})
      `).bind(...json, ...plain, ...json),
      // Keep the version number reserved after withdrawing the customer content.
      db.prepare(`UPDATE sequence_versions SET author_id=NULL,name='Erased sequence',steps_json='[]'
        WHERE ${versionMatch}
      `).bind(...plain, ...json),
    ];
  });
}
