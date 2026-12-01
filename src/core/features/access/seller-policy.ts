import type {SqlValue} from '../../shared/expansion-contracts';

export const assignedSeller = 'assigned_seller';
export const fullTeammate = 'legacy_operator';
export const sellerEditableFields = ['title', 'value_cents', 'expected_close_at'];

/** Use the native assignment, mirrored into graph fields, rather than graph visibility metadata. */
export function sellerOwnership(alias: string, operatorId: string): {sql:string; bindings:SqlValue[]} {
  return {
    sql: `${alias}.kind='opportunity' AND json_extract(${alias}.fields_json,'$.owner_id')=?`,
    bindings: [operatorId],
  };
}

export function sellerMembership(operator: string) {
  return `EXISTS(SELECT 1 FROM main.access_memberships seller
    JOIN main.access_legacy_mapping scope ON scope.workspace_id=seller.workspace_id
    WHERE seller.operator_id=${operator} AND seller.role='${assignedSeller}')`;
}

export async function isAssignedSeller(db:D1Database,id:string) {
  return Boolean(await db.prepare(`SELECT 1 WHERE ${sellerMembership('?')}`).bind(id).first());
}
