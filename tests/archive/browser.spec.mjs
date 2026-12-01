import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createReadStream} from 'node:fs';
import {Readable} from 'node:stream';
import {join} from 'node:path';
import {exerciseRollback} from './rollback.mjs';
import {contactPermissionJourney} from './contact-permission.mjs';
const root=fileURLToPath(new URL('../..',import.meta.url));
async function authenticate(context,targetOwner=false){const session=JSON.parse(execFileSync(process.execPath,[join(root,'node_modules/tsx/dist/cli.mjs'),join(root,'tests/archive/session.ts'),...(targetOwner?['--target-owner']:[])],{cwd:root,encoding:'utf8'}));await context.setExtraHTTPHeaders({Cookie:`${session.cookieName}=${session.token}`});await context.addCookies([{name:session.cookieName,value:session.token,url:`https://127.0.0.1:${process.env.ORBIT_ARCHIVE_PORT??8723}`,secure:true,httpOnly:true,sameSite:'Lax'}]);return session;}
async function discardExport(page){
 const response=page.waitForResponse(response=>response.request().method()==='POST'&&/\/archive\/exports\/[^/]+\/abort$/.test(new URL(response.url()).pathname));
 await page.getByRole('button',{name:'Discard export',exact:true}).click();
 await page.getByRole('dialog',{name:'Discard export'}).getByRole('button',{name:'Discard export',exact:true}).click();
 expect((await response).status()).toBe(200);
 await expect(page.getByRole('button',{name:'Discard export',exact:true})).toHaveCount(0);
}
async function openTools(page){await page.goto('/app/settings/data');await expect(page.getByRole('heading',{name:'Export and restore',exact:true})).toBeVisible();}
test('native archive preparation, streamed download, confirmed restore and renewed session preserve workspace records',async({page,context},testInfo)=>{
 // The browser, CLI and rollback each run their own transfer in this one journey.
 test.setTimeout(720_000);
 const sourceSession=await authenticate(context);await openTools(page);
 await page.getByRole('button',{name:'Prepare export',exact:true}).click();
 await expect(page.getByRole('link',{name:'Download completed archive'})).toBeVisible({timeout:90_000});
 const exportSummary=page.getByRole('region',{name:'Export transfer',exact:true});
 const href=await page.getByRole('link',{name:'Download completed archive'}).getAttribute('href'),preparedId=href.split('/').at(-2);
 await expect(page.getByLabel('Export transfer ID')).toBeHidden();
 const summary=await exportSummary.innerText();expect(summary).not.toContain(preparedId);expect(summary).not.toMatch(/\d{4}-\d{2}-\d{2}T/);expect(summary).toMatch(/\d+ rows/);
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await exportSummary.getByRole('button',{name:'Copy export details',exact:true}).click();
 const copied=JSON.parse(await page.evaluate(()=>navigator.clipboard.readText()));expect(copied.id).toBe(preparedId);expect(copied.rows).toBeGreaterThan(0);expect(Number.isFinite(Date.parse(copied.startedAt))).toBe(true);
 await exportSummary.getByText('Export support details',{exact:true}).click();await expect(page.getByLabel('Export transfer ID')).toHaveValue(preparedId);await exportSummary.getByText('Export support details',{exact:true}).click();
 await page.reload();await expect(page.getByLabel('Export transfer ID')).toBeHidden();await expect(exportSummary).toContainText(summary.split('\n')[0]);await page.getByRole('button',{name:'Resume export',exact:true}).click();await expect(page.getByRole('link',{name:'Download completed archive'})).toHaveAttribute('href',new RegExp(preparedId+'/download$'));
 const downloadPromise=page.waitForEvent('download');await page.getByRole('link',{name:'Download completed archive'}).click();const download=await downloadPromise;const file=await download.path();expect(file).toBeTruthy();
 // Assert browser used a real streamed server response, not a generated object URL.
 expect(download.url()).toContain('/api/v1/records/archive/exports/');
 // A downloaded snapshot retains its capacity reservation until explicit discard.
 await discardExport(page);
 // Restore under a target-only operator absent from the source archive.
 await authenticate(context,true);
 await exerciseRollback(page,file,sourceSession);
 await page.getByLabel('Archive file',{exact:true}).setInputFiles(file);
 await page.getByRole('checkbox').check();await expect(page.getByRole('region',{name:'Email permission after restore',exact:true})).toContainText('0 contacts will return as Do not contact.');await page.getByRole('button',{name:'Start restore',exact:true}).click();
 await expect(page.locator('[data-archive-state=complete]')).toBeVisible({timeout:90_000});
 await expect(page.getByRole('button',{name:'Start restore',exact:true})).toHaveCount(0);
 const denied=await page.request.get('/api/v1/records/contact');expect(denied.status()).toBe(401);
 await authenticate(context);await openTools(page);
 const restoredSettings=await(await page.request.get('/api/v1/settings')).json();expect(restoredSettings.operators.find(operator=>operator.email==='target-owner@example.test')?.status).toBe('active');expect(restoredSettings.operators.find(operator=>operator.email==='archive-owner@example.test')?.setup_owner).toBe(1);expect(restoredSettings.operators.some(operator=>operator.email==='rollback-guest@example.test')).toBe(false);
 await expect(page.getByRole('button',{name:'Prepare export',exact:true})).toBeVisible();await page.getByRole('button',{name:'Prepare export',exact:true}).click();
 await expect(page.getByRole('link',{name:'Download completed archive'})).toBeVisible({timeout:90_000});
 await expect(page.locator('.workspace-archive__panel').first()).toHaveCSS('border-top-style','solid');
 await page.locator('.workspace-archive').screenshot({path:testInfo.outputPath('orbit-archive-desktop.png')});
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.locator('.workspace-archive').screenshot({path:testInfo.outputPath('orbit-archive-mobile.png')});
 const secondPromise=page.waitForEvent('download');await page.getByRole('link',{name:'Download completed archive'}).click();const second=await secondPromise;
 const {readArchiveFile}=await import('../../src/core/shared/archive-file.ts');
 async function records(path){const result=[];for await(const entry of readArchiveFile(Readable.toWeb(createReadStream(path))))if(entry.kind==='part')for(const record of entry.part.records)if(!['audit_entries','operators','original_operator_provisions','access_memberships'].includes(record.table))result.push(record);return result;}
 expect(await records(await second.path())).toEqual(await records(file));
 await discardExport(page);
 // Exercise the actual CLI engine over the same native HTTP API. Only the
 // production HTTPS-only argument gate is bypassed for this local test server.
 const session=await authenticate(context),origin=new URL(page.url()).origin;
 const {runTransfer}=await import('../../scripts/data-transfer/run.mjs');
 const {transferClient}=await import('../../scripts/data-transfer/http.mjs');
 const request=transferClient(origin,`${session.cookieName}=${session.token}`),cliFile=testInfo.outputPath('cli-archive.json');
 await runTransfer({operation:'export',origin,file:cliFile},request,()=>{});
 expect(await records(cliFile)).toEqual(await records(file));
 // Release the real CLI snapshot through the same shipped Settings › Data controls.
 await page.getByRole('button',{name:'Find unfinished exports',exact:true}).click();
 const recovered=page.getByRole('button',{name:/^Use export /});expect(await recovered.innerText()).not.toMatch(/[0-9A-HJKMNP-TV-Z]{26}|\d{4}-\d{2}-\d{2}T/);await recovered.click();
 await discardExport(page);
 await runTransfer({operation:'import',origin,file:cliFile},request,()=>{});
 expect((await page.request.get('/api/v1/records/contact')).status()).toBe(401);
 await contactPermissionJourney({page,context,testInfo,authenticate});
});
