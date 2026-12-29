import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import {intakePrivacy,inputMailboxes} from '../records/intake-privacy';

/** An approval stores the entire request for later execution. A mixed list
 * must be screened at source before it can wait for a person. Autonomous
 * loads instead discard individual rows before writing the review. */
export async function checkIntake(db:D1Database,args:unknown){
 const privacy=await intakePrivacy(db);
 if(privacy.marked&&(await privacy.matches(inputMailboxes(args))).size)
  throw new ToolRefusal('subject_erased','The request includes an erased address. Nothing was saved. Remove affected rows and their links at source.');
 return privacy;
}
