import {publicFormSql} from './capture-authority';

export interface ClosedForm {operation_id:string;title:string;path:string}

/** Forms the owner published and never took down, whose page visitors can no longer open: company policy, the agent,
 * the form or its approved end date has changed since. Each still reads "published" where only the state is shown. */
export async function closedForms(db:D1Database):Promise<ClosedForm[]>{
 return (await db.prepare(`SELECT p.id AS operation_id,json_extract(f.body_json,'$.form.title') AS title,'/p/'||p.slug AS path
  FROM publication_targets t JOIN publication_operations p ON p.id=t.operation_id AND p.slug=t.slug AND p.state='published'
  JOIN content_entities f ON f.id=p.form_id
  JOIN signal_sources source ON source.id='form:'||p.form_id AND source.enabled=1 AND source.removed_at IS NULL
  WHERE p.id NOT IN(SELECT p.id ${publicFormSql})
   AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
  ORDER BY p.slug`).all<ClosedForm>()).results;
}
