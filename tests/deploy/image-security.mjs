// Scan local image metadata + saved layers in memory. Never writes secret/image content to evidence.
import { spawn, execFileSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { readFile, writeFile } from 'node:fs/promises';
const raw = await readFile('.env', 'utf8');
const secrets = raw.split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean)
  .map(m => [m[1], m[2].replace(/^(["'])(.*)\1$/, '$2')])
  .filter(([n, v]) => /KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL/.test(n) && v.length >= 12);
const needles = secrets.map(([name, value]) => ({ name, bytes: Buffer.from(value) }));
const results = [];
for (const service of ['api', 'admin', 'bot', 'worker']) {
  const image = `sumistore-${service}:deploy-local-20261108`, matches = new Set();
  const metadata = execFileSync('docker', ['image', 'inspect', image]);
  const history = execFileSync('docker', ['history', '--no-trunc', '--format', '{{json .}}', image]);
  for (const n of needles) if (metadata.includes(n.bytes) || history.includes(n.bytes)) matches.add(n.name);
  const scan = spawn('python', ['tests/deploy/scan-image-layers.py'], {
    windowsHide: true, env: { ...process.env, DEPLOY_SCAN_NEEDLES: JSON.stringify(secrets) },
  });
  let output = '';
  scan.stdout.on('data', b => { output += b.toString(); });
  scan.stderr.resume();
  const scanExit = new Promise(r => scan.once('close', r));
  const p = spawn('docker', ['image', 'save', image], { windowsHide: true });
  p.stderr.resume();
  p.stdout.pipe(scan.stdin);
  const exit = await new Promise(r => p.exitCode !== null ? r(p.exitCode) : p.once('close', r));
  if (exit !== 0) throw new Error('IMAGE_SAVE_FAILED');
  if (await scanExit !== 0) throw new Error('IMAGE_LAYER_SCAN_FAILED');
  const layers = JSON.parse(output);
  for (const name of layers.matchedVariableNames) matches.add(name);
  const script = "const f=require('fs'),bad=[],dev=[];function walk(p){for(const e of f.readdirSync(p,{withFileTypes:true})){if(e.isSymbolicLink())continue;const q=p+'/'+e.name;if(e.isDirectory()){if(e.name==='.git'||e.name==='secrets')bad.push(q);else walk(q)}else if(/^\\.env($|\\.)|\\.(pem|key)$/.test(e.name))bad.push(q)}}walk('/app');for(const n of ['tsx','typescript','vitest','eslint']){try{require.resolve(n);dev.push(n)}catch{}}console.log(JSON.stringify({sensitiveFiles:bad,devTools:dev}))";
  const filesystem = JSON.parse(execFileSync('docker', ['run', '--rm', '--network', 'none', '--entrypoint', 'node', image, '-e', script], { encoding: 'utf8' }));
  results.push({ image, id: JSON.parse(metadata.toString())[0].Id, ...layers, matchedVariableNames: [...matches], ...filesystem });
}
const pass = results.every(r => !r.matchedVariableNames.length && !r.sensitiveFiles.length && !r.devTools.length);
await writeFile('docs/deploy-audit/evidence/image-security.json', JSON.stringify({ at: new Date().toISOString(), secretValuesChecked: needles.length, results, status: pass ? 'PASS' : 'FAIL' }, null, 2));
console.log(JSON.stringify({ status: pass ? 'PASS' : 'FAIL', images: results.length, matches: results.map(r => ({ image: r.image, variables: r.matchedVariableNames, files: r.sensitiveFiles, devTools: r.devTools })) }));
if (!pass) process.exitCode = 1;
