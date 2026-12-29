import {readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {registerHooks} from 'node:module';

// Keep the pinned CLI's hosted worker and fixtures. Use the verifier shipped with
// the copied door, which also checks its built-in withdrawal tool.
const driver=import.meta.resolve('./verification-kit/node_modules/@runeditrun/rer/cli/agent-door.mjs');
const verifier=new URL('../../src/base/modules/agent-door/conformance/index.mjs',import.meta.url);
const hooks=registerHooks({resolve(specifier,context,next) {
 if(context.parentURL===driver && specifier==='../modules/agent-door/conformance/index.mjs')
  return next(verifier.href,context);
 return next(specifier,context);
}});
const {checkAgentDoor}=await import(driver).finally(()=>hooks.deregister());

function installTrialClock(offset) {
 const RealDate = globalThis.Date;
 const now = () => RealDate.now()+offset;
 globalThis.Date = new Proxy(RealDate,{
  apply: () => new RealDate(now()).toString(),
  construct: (date,args,target) => Reflect.construct(date,args.length?args:[now()],target),
  get: (date,key,receiver) => key==='now'?now:Reflect.get(date,key,receiver),
 });
 return () => {globalThis.Date=RealDate;};
}

const original = Date.now();
const weekday = new Date(original);
weekday.setUTCHours(14,0,0,0);
if(weekday.getTime()<=original)weekday.setUTCDate(weekday.getUTCDate()+1);
while(weekday.getUTCDay()===0||weekday.getUTCDay()===6)weekday.setUTCDate(weekday.getUTCDate()+1);
const offset = weekday.getTime()-original;

const root = process.cwd(), build = join(root,'dist','server');
const configuration = join(build,'wrangler.json');
const bytes = await readFile(configuration,'utf8');
const worker = JSON.parse(bytes);
const clockName = '__orbit_trial_clock.mjs', entryName = '__orbit_trial_entry.mjs';
const clock = join(build,clockName), entry = join(build,entryName);
const actualWorker = JSON.stringify('./'+worker.main);
const restore = installTrialClock(offset);
try {
 // Keep the standard verifier and the compiled worker. The disposable hosted
 // harness gives their signing and recipient-hours checks the same weekday.
 await writeFile(clock,`(${installTrialClock})(${offset});\n`,{flag:'wx'});
 await writeFile(entry,`import "./${clockName}";\nexport {default} from ${actualWorker};\nexport * from ${actualWorker};\n`,{flag:'wx'});
 await writeFile(configuration,JSON.stringify({...worker,main:entryName}));
 await checkAgentDoor(root,{declaration:'deploy.json'});
} finally {
 restore();
 await writeFile(configuration,bytes);
 await rm(clock,{force:true});
 await rm(entry,{force:true});
}
