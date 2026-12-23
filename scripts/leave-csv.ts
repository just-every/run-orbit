import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {readArchiveTables} from './archive-tables';
import {csvFile, leaveFiles} from './leave-files';

async function main(){
 const {values:{archive,output}} = parseArgs({options:{archive:{type:'string'},output:{type:'string'}}});
 if(!archive || !output) throw new Error('Usage: pnpm exec tsx scripts/leave-csv.ts --archive EXPORT --output NEW_FOLDER');
 const files = Object.entries(leaveFiles(await readArchiveTables(archive)));
 await mkdir(output,{mode:0o700});
 await Promise.all(files.map(([name,rows])=>writeFile(join(output,`${name}.csv`),csvFile(rows),{mode:0o600,flag:'wx'})));
 console.log(JSON.stringify({folder:output,rows:Object.fromEntries(files.map(([name,rows])=>[name,rows.length]))},null,1));
}
main().catch(error=>{console.error((error as Error).message); process.exitCode=1;});
