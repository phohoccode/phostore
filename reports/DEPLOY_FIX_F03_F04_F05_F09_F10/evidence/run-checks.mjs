import {spawnSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {loadEnvFile} from '../../../packages/config/dist/index.js';
import {localDatabaseUrl} from '../../../packages/database/dist/index.js';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=new URL('./',import.meta.url);
loadEnvFile();await mkdir(dir,{recursive:true});
const secrets=Object.entries(process.env).filter(([n,v])=>/KEY|TOKEN|PASSWORD|SECRET|DATABASE_URL/.test(n)&&v?.length>=8).map(([,v])=>v).sort((a,b)=>b.length-a.length);
const redact=s=>secrets.reduce((v,k)=>v.split(k).join('[REDACTED]'),String(s)).replace(/postgres(?:ql)?:\/\/[^\s"']+/gi,'[DB_REDACTED]').replace(/\bTAPI-[A-Za-z0-9]+/g,'[KEY_REDACTED]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[EMAIL_REDACTED]');
const env={...process.env,NODE_ENV:'test',APP_ENV:'test',DATABASE_URL:localDatabaseUrl(),TEST_DATABASE_URL:localDatabaseUrl(),PAYMENT_RUNTIME_MODE:'disabled',PURCHASE_RUNTIME_MODE:'disabled',BOT_POLLING_ENABLED:'false',LIVE_READ_ONLY_CONSENT:'false',ADMIN_BOOTSTRAP_ENABLED:'false'};
const commands=process.argv.slice(2).length?process.argv.slice(2):['typecheck','lint','build','test'];
let results=[];try{results=JSON.parse(await readFile(new URL('commands.json',dir),'utf8'));}catch{}
for(const command of commands){const startedAt=new Date().toISOString();console.log(JSON.stringify({running:command,startedAt}));
 const r=spawnSync(process.platform==='win32'?'pnpm.cmd':'pnpm',[command],{cwd:root,env,encoding:'utf8',shell:process.platform==='win32',windowsHide:true,maxBuffer:32*1024*1024});
 await writeFile(new URL(command+'.txt',dir),redact((r.stdout||'')+'\n'+(r.stderr||'')));
 const row={command:'pnpm '+command,startedAt,finishedAt:new Date().toISOString(),exitCode:r.status};results.push(row);await writeFile(new URL('commands.json',dir),JSON.stringify(results,null,2));console.log(JSON.stringify(row));if(r.status!==0){process.exitCode=1;break;}}
