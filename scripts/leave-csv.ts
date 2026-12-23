import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {readArchiveTables} from './archive-tables';
import {csvFile, leaveFiles} from './leave-files';

async function main(){
 const {values:{archive,output}} = parseArgs({options:{archive:{type:'string'},output:{type:'string'}}});
 if(!archive || !output) throw new Error('Usage: pnpm exec tsx scripts/leave-csv.ts --archive EXPORT --output NEW_FOLDER');
 const {files,counts,manifest} = await leaveFiles(await readArchiveTables(archive));
 await mkdir(output,{mode:0o700});
 const save = (name:string,content:string) => writeFile(join(output,name),content,{mode:0o600,flag:'wx'});
 await Promise.all([...Object.entries(files).map(([name,rows])=>save(`${name}.csv`,csvFile(rows))),
  ...Object.entries({counts,manifest}).map(([name,value])=>save(`${name}.json`,`${JSON.stringify(value,null,1)}\n`))]);
 console.log(JSON.stringify({folder:output,...counts},null,1));
}
main().catch(error=>{console.error((error as Error).message); process.exitCode=1;});
