import type {ActorContext,SqlValue} from '../../shared/expansion-contracts';
import {isFullOperator} from '../access/identity-class';
import {legacyProjection} from '../access/legacy-projection';
import type {AccessService} from '../access/service';
import {allWithoutDealYet,noDealYet} from './no-deal-yet';

/** A full operator's answer weighs everything recorded; anyone else's only what they may read themselves. */
async function asRead(access:AccessService,reader:ActorContext,sql:string):Promise<{sql:string;bindings:SqlValue[]}> {
  const full = reader.principal.kind==='operator'&&await isFullOperator(access.db,reader.principal.operatorId);
  return full ? {sql,bindings:[]} : legacyProjection(access.db,reader,sql,access);
}

/** The deals this reader is told have no deal yet, and the condition under which a result that rests on them is still right. */
export async function withoutDealYet(access:AccessService,reader:ActorContext):Promise<{ids:Set<string>;unchanged:[string,SqlValue[]]}> {
  const query = await asRead(access,reader,allWithoutDealYet);
  const value = (await access.db.prepare(`SELECT (${query.sql}) AS ids`).bind(...query.bindings).first<string>('ids'))!;
  return {ids:new Set(JSON.parse(value) as string[]),unchanged:[`(${query.sql})=?`,[...query.bindings,value]]};
}

/** Which of these deals this reader is told have no deal yet. */
export async function amongWithoutDealYet(access:AccessService,reader:ActorContext,ids:string[]):Promise<Set<string>> {
  if(!ids.length)return new Set();
  const query = await asRead(access,reader,`SELECT o.id FROM opportunities o WHERE o.id IN(SELECT value FROM json_each(?)) AND ${noDealYet()}`);
  const rows = (await access.db.prepare(query.sql).bind(...query.bindings,JSON.stringify(ids)).all<{id:string}>()).results;
  return new Set(rows.map(row => row.id));
}
