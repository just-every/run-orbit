import {expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';

/** A chosen deal value keeps the same monetary meaning after saving and reopening. A zero value is left out of the
 * row's line (an invitee or an unpriced deal reads no "A$0") but the Value column still shows it in the currency. */
export async function savedDealValueJourney(page){
 const origin=new URL(page.url()).origin;
 const settings=await (await page.request.get('/api/v1/settings')).json();
 const deals=[['Bluebird Analytics data platform',18000000],['Harbor Logistics fleet tracking',4500000],['Discovery pilot',0],['Implementation workshop',123456]];
 for(const [title,value_cents] of deals){
  const response=await page.request.post('/api/v1/records/opportunity',{headers:{Origin:origin},data:{title,stage_id:settings.stages[0].id,value_cents,contact_ids:[]}});
  expect(response.status(),await response.text()).toBe(201);
 }
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/app/opportunities');
 const rows=deals.map(([title])=>page.locator('.records-list>li').filter({has:page.getByRole('heading',{name:title,exact:true})}));
 const amounts=[];
 for(const [index,row] of rows.entries()){await expect(row).toBeVisible();const line=await row.locator('p').innerText();
  if(deals[index][1]){amounts.push(line.split(' · ').at(-1));}else{expect(line).not.toMatch(/\d/);amounts.push(/^[^\d]*[A-Z$€£¥][^\d]*0$/);}}
 // The default list is already the product's workspace-currency presentation.
 for(const [index,amount] of amounts.entries())if(typeof amount==='string'){expect(amount).toMatch(/[A-Z$€£¥]/);expect(amount).not.toBe(String(deals[index][1]));}
 const views=page.getByRole('region',{name:'Saved record views',exact:true});
 await views.locator('summary').click();
 await views.getByRole('checkbox',{name:'Value',exact:true}).check();
 const value=row=>row.locator('dt').filter({hasText:/^Value$/}).locator('..').locator('dd');
 for(const [index,row] of rows.entries())await expect(value(row)).toHaveText(amounts[index]);
 await views.getByLabel('View name',{exact:true}).fill('Deal amounts');
 await views.getByRole('button',{name:'Save new view',exact:true}).click();
 await expect(views.getByRole('status')).toHaveText('View saved.');
 const id=await views.getByLabel('Saved view',{exact:true}).inputValue();expect(id).toBeTruthy();
 await page.goto('/app/contacts');await page.goto('/app/opportunities');
 await views.getByLabel('Saved view',{exact:true}).selectOption(id);
 const evidence='.orbit-viewport-evidence/saved-deal-value';await mkdir(evidence,{recursive:true});
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:width===390?844:900});
  for(const [index,row] of rows.entries())await expect(value(row)).toHaveText(amounts[index]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.screenshot({path:`${evidence}/saved-value-${width}.png`,fullPage:true});
 }
 // Typing right after Tab replaces the old amount. Two amounts in one field are asked again, never rounded into a third.
 await page.setViewportSize({width:1440,height:900});
 await rows[3].getByRole('link').first().click();
 const details=page.getByTestId('record-details'),amount=details.getByLabel('Value',{exact:true});
 await expect(amount).toHaveValue(/1,234\.56/);
 await details.getByLabel('Stage',{exact:true}).focus();await page.keyboard.press('Tab');
 await expect(amount).toBeFocused();await expect(amount).toHaveValue('1234.56');
 await page.keyboard.type('610');await page.keyboard.press('Tab');
 await expect(amount).toHaveValue(/610/);await expect(amount).not.toHaveValue(/1,?234/);
 await amount.focus();await page.keyboard.press('End');await page.keyboard.type('.75510');await page.keyboard.press('Tab');
 await expect(details.getByText('Enter an amount such as 18000 or 18000.50.')).toBeVisible();
 await page.reload();await expect(amount).toHaveValue(/610/);
}
