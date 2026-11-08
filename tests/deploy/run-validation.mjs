// Local-only regression runner. Application/provider secrets are not inherited by child tests/builds.
import {spawnSync} from 'node:child_process';
import {writeFile,mkdir} from 'node:fs/promises';
import {loadEnvFile} from '../../packages/config/dist/index.js';
import {localDatabaseUrl} from '../../packages/database/dist/index.js';
const directory='docs/deploy-audit/evidence';await mkdir(directory,{recursive:true});
loadEnvFile();const database=localDatabaseUrl();
const os=Object.fromEntries(Object.entries(process.env).filter(([n])=>/^(path|systemroot|windir|temp|tmp|userprofile|home|appdata|localappdata|programfiles|comspec|docker_host|docker_context|docker_config)$/i.test(n)));
const env={...os,NODE_ENV:'test',APP_ENV:'test',DATABASE_URL:database,TEST_DATABASE_URL:database,PAYMENT_RUNTIME_MODE:'disabled',PURCHASE_RUNTIME_MODE:'disabled',BOT_POLLING_ENABLED:'false',LIVE_READ_ONLY_CONSENT:'false',ADMIN_BOOTSTRAP_ENABLED:'false',NEXT_TELEMETRY_DISABLED:'1'};
const normalize=s=>s.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi,'[DB_REDACTED]').replace(/\r\n/g,'\n').replace(/[\t ]+$/gm,'').trimEnd()+'\n';
const commands=[];
const focused=process.argv.includes('--focused');
for(const name of focused?['lint','operator']:['typecheck','lint','build','test','operator']){
 const command=name==='operator'?[process.execPath,['--test','tests/deploy/operator.test.mjs']]:[process.platform==='win32'?'pnpm.cmd':'pnpm',[name]];
 const startedAt=new Date().toISOString();console.log(JSON.stringify({running:name,startedAt}));
 const r=spawnSync(command[0],command[1],{env:{...env,NODE_ENV:name==='build'?'production':'test'},encoding:'utf8',windowsHide:true,shell:process.platform==='win32'&&name!=='operator',maxBuffer:32*1024*1024});
 await writeFile(directory+'/'+name+(focused?'-final':'')+'.txt',normalize((r.stdout||'')+'\n'+(r.stderr||'')));
 const result={command:name==='operator'?'node --test tests/deploy/operator.test.mjs':'pnpm '+name,startedAt,finishedAt:new Date().toISOString(),exitCode:r.status};commands.push(result);await writeFile(directory+'/commands'+(focused?'-final':'')+'.json',JSON.stringify(commands,null,2));console.log(JSON.stringify(result));if(r.status!==0){process.exitCode=1;break;}
}
