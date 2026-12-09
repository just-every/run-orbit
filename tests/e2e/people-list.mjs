import {expect} from '@playwright/test';

/** A marketer pastes a plain list (a header, names and emails, one already in Orbit, one unreadable line) and each new
 * person becomes a contactable contact with a deal named after them in the first stage, with no missing-role check. */
export async function addPeopleFromList(page,existing){
 const stamp=Date.now(),first=`ana.list.${stamp}@example.test`,second=`ben-${stamp}@example.test`;
 await page.goto('/app/opportunities');
 await page.getByRole('link',{name:'Add from a list',exact:true}).click();
 await page.getByLabel('List of people',{exact:true}).fill(['name,email',`"Lista, Ana",${first}`,`${second}`,`Existing Person <${existing.email}>`,'just a name'].join('\n'));
 const ready=page.getByRole('region',{name:'Ready to add'});
 await expect(ready).toContainText('3 people ready');await expect(ready).toContainText(`Ben · ${second} (name taken from the address)`);await expect(ready).toContainText('Line 5: No email address on this line.');
 await page.getByRole('button',{name:'Add 3 people',exact:true}).click();
 const added=page.getByRole('status').filter({hasText:'Added 2 of 3'});
 await expect(added).toBeVisible();await expect(added).not.toContainText('Do not contact');await expect(added.getByRole('link',{name:'Existing Person',exact:true})).toHaveAttribute('href',`/app/contacts/${existing.id}`);
 const contacts=(await (await page.request.get('/api/v1/records/contact')).json()).records;
 for(const [email,name] of [[first,'Ana Lista'],[second,'Ben']]){
  const contact=contacts.find(item=>item.email===email);expect(contact?.name).toBe(name);expect(contact.contactability).toBe('contactable');
 }
 const settings=await (await page.request.get('/api/v1/workbench')).json(),deal=settings.opportunities.find(item=>item.title==='Ana Lista');
 expect(deal).toBeTruthy();
 const detail=await (await page.request.get(`/api/v1/records/opportunity/${deal.id}`)).json();
 expect(detail.record.stage_id).toBe(settings.stages[0].id);expect(detail.record.value_cents).toBe(0);expect(detail.contacts.map(item=>item.contactability)).toEqual(['contactable']);
 const risks=await (await page.request.get(`/api/v1/risks/${deal.id}/findings`)).json();
 expect(risks.findings.filter(item=>item.kind==='absent-role')).toEqual([]);
 return deal.id;
}
