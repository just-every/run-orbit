type CleanupJob = { workspace_id: string; deal_id: string; call_id: string; cursor: string | null };

export const dealFilesPrefix = (workspaceId: string, dealId: string) => `workspaces/${workspaceId}/deals/${dealId}/`;

/** Record deletion queues R2 work in the same D1 transaction. Failed pages stay available for retry. */
export async function sweepDealFiles(db: D1Database, bucket: R2Bucket, dealId?: string) {
  const jobs = await db.prepare(`SELECT workspace_id, deal_id, call_id, cursor FROM deal_file_cleanup
    WHERE NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN ('restore','archive_import'))
    AND (? IS NULL OR deal_id=?) ORDER BY rowid LIMIT 16`).bind(dealId ?? null, dealId ?? null).all<CleanupJob>();
  for (const job of jobs.results) {
    const prefix = dealFilesPrefix(job.workspace_id, job.deal_id);
    const page = await bucket.list({ prefix, cursor: job.cursor ?? undefined, limit: 256, include: ['customMetadata'] });
    const keys = page.objects.filter(file => !job.call_id || file.customMetadata?.callId === job.call_id).map(file => file.key);
    if (keys.length) await bucket.delete(keys);
    if (page.truncated) {
      await db.prepare(`UPDATE deal_file_cleanup SET cursor=? WHERE workspace_id=? AND deal_id=? AND call_id=? AND cursor IS ?`)
        .bind(page.cursor, job.workspace_id, job.deal_id, job.call_id, job.cursor).run();
    } else {
      await db.prepare(`DELETE FROM deal_file_cleanup WHERE workspace_id=? AND deal_id=? AND call_id=? AND cursor IS ?`)
        .bind(job.workspace_id, job.deal_id, job.call_id, job.cursor).run();
    }
  }
  return jobs.results.length;
}
