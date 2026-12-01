import type {ActorContext,SqlStatement} from '../../shared/expansion-contracts';
import {sellerMembership} from './seller-policy';

export const nativeFullPredicate = `o.status='active'
  AND NOT EXISTS(SELECT 1 FROM access_collaborators c WHERE c.operator_id=o.id)
  AND NOT ${sellerMembership('o.id')}`;

export async function isFullOperator(db:D1Database,id:string) {
  return Boolean(await db.prepare(`SELECT 1 FROM operators o WHERE o.id=? AND ${nativeFullPredicate}`).bind(id).first());
}

export function fullOperatorFence(context:ActorContext):SqlStatement[] {
  const id=crypto.randomUUID(),actor=context.principal.kind==='operator'?context.principal.operatorId:'';
  return [
    {sql:`INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM operators o WHERE o.id=? AND ${nativeFullPredicate}) THEN 1 ELSE 0 END)`,bindings:[id,actor]},
    {sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[id]},
  ];
}
