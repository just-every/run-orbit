import {expect} from '@playwright/test';
import {salesforceExport,salesforceIds as ids} from '../support/salesforce-export.ts';

export async function salesforceBrowserFlow(page, settings) {
  const stage = settings.stages[0];
  const closedStage = settings.stages[1] ?? stage;
  const input = salesforceExport(stage.id, {closedStage:closedStage.id,currency:settings.workspace.currency});
  const filenames = {company:'Accounts', contact:'Contacts', deal:'Opportunities', contact_role:'Opportunity Contact Roles'};
  const origin = new URL(page.url()).origin;
  const list = async (kind, query) => {
    const response = await page.request.get(`/api/v1/records/${kind}?q=${encodeURIComponent(query)}`);
    expect(response.ok()).toBe(true);
    return (await response.json()).records;
  };
  await page.setViewportSize({width:390,height:900});
  await page.goto('/app/settings/data/import');

  async function preview({firstRun = false} = {}) {
    await page.getByRole('radio',{name:'Salesforce CSV',exact:true}).check();
    for (const file of input.files) {
      await page.getByLabel(filenames[file.kind],{exact:true}).setInputFiles({
        name:file.name, mimeType:'text/csv', buffer:Buffer.from(file.csv),
      });
    }
    await page.getByRole('button',{name:'Review dry run',exact:true}).click();
    if (firstRun) await expect(page.getByLabel('Name for this import')).toHaveValue('');
    await page.getByLabel('Name for this import').fill(input.account);
    const mappings = page.locator('.crm-mapping');
    await expect(mappings.filter({hasText:'Contacts: Contact.csv'}).getByLabel('Account ID (from Accounts)')).toHaveValue('AccountId');
    await expect(mappings.filter({hasText:'Opportunities: Opportunity.csv'}).getByLabel('Stage in Salesforce')).toHaveValue('StageName');
    await expect(mappings.filter({hasText:'Opportunity Contact Roles: OpportunityContactRole.csv'}).getByLabel('Opportunity ID',{exact:true})).toHaveValue('OpportunityId');
    for (const [label, stageId] of Object.entries(input.stages)) {
      await page.getByRole('combobox',{name:label,exact:true}).selectOption(stageId);
    }
    await page.getByRole('button',{name:'Run dry run',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Review your dry run',exact:true})).toBeVisible();
    await expect(page.getByRole('region',{name:'Import review'})).toContainText('11 rows to check · 0 will not import');
  }
  async function apply() {
    await page.getByRole('checkbox',{name:/I checked these rows/}).check();
    await page.getByRole('button',{name:'Apply reviewed import',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Import complete',exact:true})).toBeVisible({timeout:90_000});
  }
  async function undo(history) {
    await history.getByRole('button',{name:'Undo import',exact:true}).click();
    await page.getByRole('dialog',{name:'Undo this import?',exact:true}).getByRole('button',{name:'Confirm undo',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('Import undone',{timeout:90_000});
  }

  await preview({firstRun:true});
  const result = page.getByRole('list',{name:'Dry run row results'});
  const reviewedDeal = result.getByRole('listitem').filter({hasText:'Salesforce Alder renewal'});
  await reviewedDeal.getByText('Audit details',{exact:true}).click();
  await expect(reviewedDeal).toContainText(`Destination stage: ${stage.name}`);
  await expect(reviewedDeal.getByText(ids.deal,{exact:true})).toBeVisible();
  await expect(result).toContainText('links with opportunity');
  await expect(result).toContainText('role label stay in the reviewed CSV');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await list('company','Salesforce Alder')).toHaveLength(0);
  expect(await list('contact','sf-maya@example.test')).toHaveLength(0);
  expect(await list('opportunity','Salesforce Alder renewal')).toHaveLength(0);
  await apply();

  const [company] = await list('company','Salesforce Alder');
  const [buyer] = await list('contact','sf-maya@example.test');
  const [adviser] = await list('contact','sf-ari@example.test');
  const [deal] = await list('opportunity','Salesforce Alder renewal');
  const response = await page.request.get(`/api/v1/records/opportunity/${deal.id}`);
  expect(response.ok()).toBe(true);
  const linked = await response.json();
  expect(buyer.company_id).toBe(company.id);
  expect(linked.record.company_id).toBe(company.id);
  expect(linked.record.stage_id).toBe(stage.id);
  expect(linked.contacts.map(row=>row.id).sort()).toEqual([buyer.id,adviser.id].sort());
  expect(linked.contacts.find(row=>row.is_primary).id).toBe(adviser.id);
  const [closed] = await list('opportunity','Salesforce Birch rollout');
  const closedResponse = await page.request.get(`/api/v1/records/opportunity/${closed.id}`);
  expect(closedResponse.ok()).toBe(true);
  expect((await closedResponse.json()).contacts).toMatchObject([{email:'sf-jo@example.test',is_primary:0}]);

  const recordPage = await page.context().newPage();
  try {
    await recordPage.goto(`/app/contacts/${buyer.id}`);
    await expect(recordPage.getByText(`${input.account} (Salesforce export)`,{exact:true})).toBeVisible();
    await expect(recordPage.getByText(ids.buyer,{exact:true})).toBeVisible();
  } finally {
    await recordPage.close();
  }

  await page.getByRole('button',{name:'Start another dry run',exact:true}).click();
  await preview();
  await apply();
  expect(await list('opportunity','Salesforce Alder renewal')).toEqual([deal]);
  expect(await list('contact','sf-maya@example.test')).toEqual([buyer]);
  const histories = page.locator('.crm-history article').filter({hasText:input.account});
  await expect(histories).toHaveCount(2);
  await undo(histories.first());

  const edit = await page.request.patch(`/api/v1/records/opportunity/${deal.id}`,{
    headers:{Origin:origin}, data:{changes:{title:'Salesforce Alder revised'},base:{title:deal.title}},
  });
  expect(edit.ok()).toBe(true);
  await undo(histories.last());
  const retained = await page.request.get(`/api/v1/records/opportunity/${deal.id}`);
  expect(retained.ok()).toBe(true);
  const kept = await retained.json();
  expect(kept.record.title).toBe('Salesforce Alder revised');
  expect(kept.contacts).toEqual(linked.contacts);
  expect(await list('opportunity','Salesforce Birch rollout')).toHaveLength(0);
  expect(await list('company','Salesforce Birch')).toHaveLength(0);
}
