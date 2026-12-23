import {verifyRerGrant} from '../../../modules/import-kit/door/grants';
import {OWNER_CLAIM_STATUS_PATH,ownerClaimStatusResponse,type OwnerClaimStatusTrust} from '../../../base/owner-claim-status';
import {importSwitch} from '../../../owner-claim/import-switch.mjs';
import type {PlatformBindings} from '../../platform/assets';

export {OWNER_CLAIM_STATUS_PATH};

/** The Business trust a paired deploy carries, or null when it set none: the path then answers 404. */
function trust(bindings:PlatformBindings):OwnerClaimStatusTrust|null {
  const issuer=bindings.RER_OWNER_CLAIM_ISSUER,installationId=bindings.RER_OWNER_CLAIM_INSTALLATION_ID,publicKeys=bindings.RER_OWNER_CLAIM_PUBLIC_KEYS;
  if(![issuer,installationId,bindings.RER_OWNER_CLAIM_APP_ORIGIN,publicKeys].some(Boolean))return null;
  // The verifier refuses a partial or malformed trust, so a missing setting is handed to it as it stands.
  return {issuer:issuer!,installationId:installationId!,appOrigin:bindings.RER_OWNER_CLAIM_APP_ORIGIN??bindings.AUTH_ORIGIN!,
    expectedEmail:bindings.OWNER_EMAIL?.trim().toLowerCase()??'',publicKeys:JSON.parse(publicKeys??'null') as OwnerClaimStatusTrust['publicKeys']};
}

/** Run Edit Run's app.verify_owner: a signed, repeatable read of the claimed owner, answered before any sign-in. */
export async function ownerClaimStatus(request:Request,bindings:PlatformBindings){
  const importDoor=await importSwitch(bindings.DB,{setting:bindings.RER_IMPORT_DOOR}).then(rule=>rule.open,()=>undefined);
  return ownerClaimStatusResponse(request,{trust:()=>trust(bindings),verify:verifyRerGrant,db:bindings.DB,importDoor,deployment:bindings});
}
