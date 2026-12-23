// A working week needs a calendar that moves. Give the emitted Worker and this
// process the same movable clock. The build itself is left as it was.
import {mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

function install() {
  const Real = globalThis.Date, clock = {offset: 0, step: 0};
  const now = () => Real.now() + (clock.offset += clock.step);
  globalThis.Date = new Proxy(Real, {
    apply: () => new Real(now()).toString(),
    construct: (date, args, target) => Reflect.construct(date, args.length ? args : [now()], target),
    get: (date, key, receiver) => key === 'now' ? now : Reflect.get(date, key, receiver),
  });
  return {clock, now, real: () => Real.now(), restore: () => { globalThis.Date = Real; }};
}

/** `step`: how many milliseconds the Worker's clock moves with each reading, so that two readings never agree. */
export async function weekClock(start, step = 0) {
  const build = join(process.cwd(), 'dist', 'server'), stem = 'week-' + process.pid;
  const files = ['json', 'clock.mjs', 'entry.mjs'].map(end => join(build, stem + '.' + end));
  const [config, clockFile, entry] = files;
  const host = install(), secret = crypto.randomUUID();
  const built = JSON.parse(await readFile(join(build, 'wrangler.json'), 'utf8'));
  const main = JSON.stringify('./' + built.main);
  await mkdir(build, {recursive: true});
  // A Worker that starts or restarts takes the time last set here.
  const save = () => writeFile(clockFile, `export const {clock} = (${install})();\nObject.assign(clock, ${JSON.stringify({...host.clock, step})});\n`);
  host.clock.offset = Date.parse(start) - host.real();
  await save();
  await writeFile(entry, `import {clock} from './${stem}.clock.mjs';\nimport worker from ${main};\nexport * from ${main};\n`
    + `const path = '/${secret}/';\nexport default {...worker, fetch(request, env, ctx) {\n`
    + `  const url = new URL(request.url);\n  if (url.pathname.startsWith(path)) {clock.offset = Number(url.pathname.slice(path.length)); return new Response(String(Date.now()));}\n`
    + `  return worker.fetch(request, env, ctx);\n}};\n`);
  await writeFile(config, JSON.stringify({...built, main: stem + '.entry.mjs'}));
  return {
    config: 'dist/server/' + stem + '.json',
    async set(at, request) {
      host.clock.offset = Date.parse(at) - host.real();
      await save();
      await (await request('/' + secret + '/' + host.clock.offset)).text();
    },
    async dispose() { host.restore(); for (const file of files) await rm(file, {force: true}); },
  };
}
