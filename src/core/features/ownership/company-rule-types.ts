export const companyOwnerModes=['off','fill','sync'] as const;
export type CompanyOwnerMode=(typeof companyOwnerModes)[number];
export const companyOwnerModeNames:Record<CompanyOwnerMode,string>={
 off:'Off',
 fill:'Fill unassigned contact owners',
 sync:'Always sync primary contact owners',
};
export interface CompanyOwnerRulePreview {
 mode:CompanyOwnerMode;
 companyName:string;
 ownerName:string|null;
 count:number;
 contacts:{id:string;name:string;ownerName:string|null}[];
 review:string;
}
