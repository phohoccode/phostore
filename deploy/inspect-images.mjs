// Read-only local Docker metadata/filesystem checks; application entrypoints never run.
import { execFileSync } from 'node:child_process';
import { safeCode } from './runtime.mjs';
try {
  const value = n => process.argv.slice(2).find(a => a.startsWith(n + '='))?.slice(n.length + 1);
  const release = value('--release'), prefix = value('--prefix') || 'sumistore';
  if (!release || release === 'latest' || !/^[-A-Za-z0-9_.]{1,128}$/.test(release) || !/^[A-Za-z0-9/._:-]+$/.test(prefix)) throw new Error('IMAGE_RELEASE_REQUIRED');
  const results = [];
  for (const service of ['api', 'admin', 'bot', 'worker']) {
    const image = prefix + '-' + service + ':' + release;
    const m = JSON.parse(execFileSync('docker', ['image', 'inspect', image], { encoding: 'utf8', windowsHide: true }))[0];
    if (m.Config.User !== 'app' || m.Config.Cmd?.[0] !== 'node') throw new Error('IMAGE_RUNTIME_CONTRACT_FAILED');
    if (m.Config.Env.map(e => e.split('=')[0]).some(n => /SECRET|TOKEN|PASSWORD|DATABASE_URL|KEY_BASE64|SUPABASE/.test(n))) throw new Error('IMAGE_SENSITIVE_ENV_BAKED');
    const script = "const f=require('fs');if(!f.existsSync(" + JSON.stringify(service === 'admin' ? '/app/apps/admin/server.js' : '/app/dist/index.js') + ")||!f.existsSync('/app/supabase/migrations/0027_p17_refund_guards.sql'))process.exit(1);console.log(JSON.stringify({node:process.version,uid:process.getuid(),entrypointPresent:true,migrationsPresent:true}))";
    const files = JSON.parse(execFileSync('docker', ['run', '--rm', '--network', 'none', '--entrypoint', 'node', image, '-e', script], { encoding: 'utf8', windowsHide: true }));
    results.push({ service, image, id: m.Id, sizeBytes: m.Size, architecture: m.Architecture, user: m.Config.User, cmd: m.Config.Cmd, ...files });
  }
  console.log(JSON.stringify({ status: 'PASS_IMAGES', results }));
} catch (e) {
  console.error(JSON.stringify({ status: 'FAIL', code: safeCode(e, 'IMAGE_INSPECTION_FAILED') }));
  process.exitCode = 1;
}
