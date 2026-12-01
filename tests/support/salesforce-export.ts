import {defaultMapping,type ImportInput,type ImportKind} from '../../src/core/features/imports/contracts';

export const salesforceIds = {
  account: '001900000000101AAA',
  otherAccount: '001900000000102AAA',
  buyer: '003900000000101AAA',
  adviser: '003900000000102AAA',
  otherContact: '003900000000103AAA',
  deal: '006900000000101AAA',
  otherDeal: '006900000000102AAA',
  directDeal: '006900000000103AAA',
  role: '00K900000000101AAA',
  primaryRole: '00K900000000102AAA',
};

export function salesforceExport(stage: string, {closedStage = stage, currency = 'USD'} = {}): ImportInput {
  const ids = salesforceIds;
  function file(kind: ImportKind, name: string, header: string, rows: string[]) {
    return {
      kind, name, csv: [header, ...rows].join('\r\n'), separator: ';' as const,
      mapping: defaultMapping('salesforce', kind, header.split(',')),
    };
  }
  return {
    vendor: 'salesforce', account: 'Salesforce training org', contactability: 'mapped_permission',
    stages: {'Needs Analysis': stage, 'Closed Won': closedStage},
    files: [
      file('company', 'Account.csv', 'Id,Name,Website,BillingCity', [
        `${ids.account},Salesforce Alder,https://www.alder.example.test/about,Denver`,
        `${ids.otherAccount},Salesforce Birch,,Portland`,
      ]),
      file('contact', 'Contact.csv', 'Id,AccountId,FirstName,LastName,Email,Title,HasOptedOutOfEmail', [
        `${ids.buyer},${ids.account},Maya,Alder,sf-maya@example.test,Buyer,true`,
        `${ids.adviser},${ids.account},Ari,Alder,sf-ari@example.test,Advisor,false`,
        `${ids.otherContact},${ids.otherAccount},Jo,Birch,sf-jo@example.test,,false`,
      ]),
      file('deal', 'Opportunity.csv', 'Id,AccountId,Name,StageName,Amount,CurrencyIsoCode,CloseDate,IsClosed,IsWon,ContactId', [
        `${ids.deal},${ids.account},Salesforce Alder renewal,Needs Analysis,1250.25,${currency},2027-02-03,false,false,`,
        `${ids.otherDeal},${ids.otherAccount},Salesforce Birch rollout,Closed Won,200,${currency},2027-01-30,true,true,`,
        `${ids.directDeal},${ids.account},Salesforce Alder expansion,Needs Analysis,150,${currency},2027-02-15,false,false,${ids.buyer}`,
      ]),
      file('contact_role', 'OpportunityContactRole.csv', 'Id,OpportunityId,ContactId,IsPrimary,Role', [
        `${ids.role},${ids.deal},${ids.buyer},false,Business User`,
        `${ids.primaryRole},${ids.deal},${ids.adviser},true,Decision Maker`,
        `00K900000000104AAA,${ids.otherDeal},${ids.otherContact},false,Business User`,
      ]),
    ],
  };
}
