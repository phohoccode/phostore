// Build a clean index snapshot without touching concurrent working-tree edits.
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve,relative,sep,basename} from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd(),evidence=join(root,'docs/deploy-audit/evidence');
const cached=process.argv.includes('--cached'),label=cached?'docker-staged-final-build':'docker-staged-build';
const scratch=await mkdtemp(join(tmpdir(),'sumistore-staged-build-'));
const env=Object.fromEntries(Object.entries(process.env).filter(([n])=>/^(path|systemroot|windir|temp|tmp|userprofile|home|appdata|localappdata|programfiles|comspec|docker_host|docker_context|docker_config)$/i.test(n)));
function git(args){const r=spawnSync('git',args,{cwd:root,env,encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const report={command:'node tests/deploy/build-staged.mjs'+(cached?' --cached':''),startedAt:new Date().toISOString(),tree:git(['write-tree']),baseline:git(['rev-parse','HEAD']),mode:'clean staged snapshot; Linux amd64; '+(cached?'cached':'no-cache')};
try{
 git(['checkout-index','--all','--prefix='+scratch.replaceAll('\\','/')+'/']);
 const paths=git(['ls-files']).split('\n').filter(p=>/^(Dockerfile$|\.dockerignore$|package\.json$|pnpm-|tsconfig\.base\.json$|apps\/|packages\/|supabase\/|deploy\/[^/]+\.mjs$)/.test(p));
 const inputs=[];
 for(const path of paths)inputs.push({path,sha256:createHash('sha256').update(await readFile(join(scratch,path))).digest('hex')});
 report.sourceHash=createHash('sha256').update(JSON.stringify(inputs)).digest('hex');
 await writeFile(join(evidence,'build-inputs.json'),JSON.stringify({sourceHash:report.sourceHash,inputs},null,2));
 const args=['compose','--env-file',join(evidence,'compose-synthetic.env'),'--project-directory',scratch,'-f',join(scratch,'compose.production.yml'),'--profile','bot','build',...(cached?[]:['--no-cache'])];
 report.dockerCommand='docker compose --env-file <synthetic.env> --project-directory <clean-index-snapshot> -f <snapshot>/compose.production.yml --profile bot build'+(cached?'':' --no-cache');
 const r=spawnSync('docker',args,{cwd:scratch,env,encoding:'utf8',windowsHide:true,maxBuffer:64*1024*1024});
 await writeFile(join(evidence,label+'.txt'),((r.stdout||'')+'\n'+(r.stderr||'')).replaceAll(scratch,'[CLEAN_INDEX_SNAPSHOT]').replace(/\r\n/g,'\n').replace(/[\t ]+$/gm,'').trimEnd()+'\n');
 report.exitCode=r.status;
 if(r.status!==0){process.exitCode=1;console.log((r.stderr||'').slice(-1500));}
}finally{
 report.finishedAt=new Date().toISOString();
 await writeFile(join(evidence,label+'.json'),JSON.stringify(report,null,2));
 const rel=relative(resolve(tmpdir()),resolve(scratch));assert.ok(rel&&!rel.startsWith('..')&&!rel.includes(':'+sep)&&basename(scratch).startsWith('sumistore-staged-build-'));
 await rm(scratch,{recursive:true,force:true});
 console.log(JSON.stringify(report));
}
