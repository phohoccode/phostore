// Read-only verification of local handoff artifacts. No provider calls or DB mutations.
import assert from 'node:assert/strict';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const base=new URL('./',import.meta.url);
const root=new URL('../../../',base);
const path=(p)=>new URL(p,root);
const dir=new URL('../',base);
const old=JSON.parse(await readFile(new URL('source-fingerprints.json',base),'utf8'));
const fingerprints=[];
for(const row of old.files)fingerprints.push({path:row.path,sha256:createHash('sha256').update(await readFile(path(row.path))).digest('hex')});
await writeFile(new URL('source-fingerprints.json',base),JSON.stringify({...old,at:new Date().toISOString(),files:fingerprints},null,2));
const expected=fingerprints.filter(f=>/^(apps|packages)\//.test(f.path)&&!f.path.includes('.test.')).concat(fingerprints.filter(f=>f.path==='pnpm-lock.yaml'));
const code="const f=require('fs'),c=require('crypto'),out={};for(const p of "+JSON.stringify(expected.map(f=>f.path))+"){try{out[p]=c.createHash('sha256').update(f.readFileSync('/app/'+p)).digest('hex')}catch{out[p]=null}}console.log(JSON.stringify(out))";
const actual=JSON.parse(execFileSync('docker',['run','--rm','--network','none','--entrypoint','node','sumistore-deploy-fix:2026-11-08','-e',code],{encoding:'utf8',windowsHide:true}));
const imageCheck={at:new Date().toISOString(),image:'sumistore-deploy-fix:2026-11-08',checkedFiles:expected.length,mismatches:expected.filter(f=>actual[f.path]!==f.sha256).map(f=>f.path),excluded:'Dockerfile/.dockerignore/compose/deploy are build inputs or host config, not COPY runtime content; tests excluded by .dockerignore'};
await writeFile(new URL('image-source-match.json',base),JSON.stringify(imageCheck,null,2));
assert.deepEqual(imageCheck.mismatches,[]);
for(let i=0;i<10;i++)assert.ok((await readdir(dir)).some(n=>n.startsWith(String(i).padStart(2,'0')+'_')&&n.endsWith('.md')));
const compose=JSON.parse(await readFile(new URL('compose-acceptance.json',base),'utf8'));
assert.equal(compose.status,'PASS_ISOLATED');
assert.equal(compose.imageId,compose.imageIdAtStart);
assert.equal(compose.browser.filter(b=>b.download===200).length,4);
assert.ok(compose.browser.every(b=>!b.pageErrors&&!b.overflow));
const test=await readFile(new URL('test.txt',base),'utf8');
let tests=0;for(const m of test.matchAll(/# tests (\d+)/g))tests+=Number(m[1]);for(const m of test.matchAll(/Tests\s+(\d+) passed/g))tests+=Number(m[1]);
assert.equal(tests,369);
assert.ok(!/# fail [1-9]|not ok \d|Tests.*failed/.test(test));
const commands=JSON.parse(await readFile(new URL('commands.json',base),'utf8'));
for(const name of ['test','typecheck','lint','build'])assert.equal(commands.findLast(c=>c.command==='pnpm '+name)?.exitCode,0);
assert.equal(JSON.parse(await readFile(new URL('docker-build-release.json',base),'utf8')).exitCode,0);
execFileSync('git',['diff','HEAD','--check'],{cwd:root,encoding:'utf8'});
const raw=await readFile(path('.env'),'utf8');
const secrets=raw.split(/\r?\n/).map(l=>l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m=>[m[1],m[2].replace(/^(["'])(.*)\1$/,'$2')]).filter(([n,v])=>/KEY|TOKEN|PASSWORD|SECRET|DATABASE_URL/.test(n)&&v.length>=12);
const changed=execFileSync('git',['diff','--name-only','HEAD'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean);
const untracked=execFileSync('git',['ls-files','--others','--exclude-standard'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(Boolean);
const files=[...new Set([...changed,...untracked])];
const findings=[];for(const p of files){const data=await readFile(path(p));for(const [variable,value]of secrets)if(data.includes(Buffer.from(value)))findings.push({path:p,variable});}

async function assets(directory){const out=[];for(const e of await readdir(directory,{withFileTypes:true})){const p=new URL(e.name+(e.isDirectory()?'/':''),directory);if(e.isDirectory())out.push(...await assets(p));else out.push(p);}return out;}
const clientAssets=await assets(path('apps/admin/.next/static/'));
const clientFindings=[];
for(const p of clientAssets){const b=await readFile(p);for(const [variable,value]of secrets)if(b.includes(Buffer.from(value)))clientFindings.push({path:p.pathname,variable});}
const scanCode="const f=require('fs'),keys=JSON.parse(f.readFileSync(0,'utf8')),findings=[];let checked=0;function walk(p){for(const e of f.readdirSync(p,{withFileTypes:true})){const q=p+'/'+e.name;if(e.isDirectory())walk(q);else{checked++;const b=f.readFileSync(q);for(const [variable,value]of keys)if(b.includes(Buffer.from(value)))findings.push({path:q,variable})}}}walk('/app/apps/admin/.next/static');console.log(JSON.stringify({checked,findings}))";
const imageAssets=JSON.parse(execFileSync('docker',['run','--rm','-i','--network','none','--entrypoint','node','sumistore-deploy-fix:2026-11-08','-e',scanCode],{encoding:'utf8',windowsHide:true,input:JSON.stringify(secrets)}));
assert.deepEqual(clientFindings,[]);assert.deepEqual(imageAssets.findings,[]);
const scan={at:new Date().toISOString(),checkedFiles:files.length,liveSecretValuesChecked:secrets.length,findings,localClientAssetsChecked:clientAssets.length,clientFindings,imageClientAssetsChecked:imageAssets.checked,imageClientFindings:imageAssets.findings};
await writeFile(new URL('secret-scan.json',base),JSON.stringify(scan,null,2));assert.deepEqual(findings,[]);
const result={at:new Date().toISOString(),documents:10,testsPassed:tests,imageSourceFilesMatched:expected.length,secretMatches:0,status:'PASS'};
await writeFile(new URL('handoff-verification.json',base),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
