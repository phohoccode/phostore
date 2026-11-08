// Read-only HTTP checks only. No login, mutation, webhook POST or provider probes.
import {safeCode} from './runtime.mjs';
try{
 const args=process.argv.slice(2),value=n=>args.find(a=>a.startsWith(n+'='))?.slice(n.length+1);
 const base=new URL(value('--base-url')||'http://127.0.0.1:8080');
 if(!['127.0.0.1','localhost','[::1]'].includes(base.hostname)&&!args.includes('--remote-read-only'))throw new Error('SMOKE_REMOTE_OPT_IN_REQUIRED');
 if(base.protocol!=='https:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname))throw new Error('SMOKE_HTTPS_REQUIRED');
 const checks=[];
 for(const [path,expected]of [['/login',200],['/api/ready',200],['/api/admin/auth/session',200],['/webhooks/payos',404]]){
  const r=await fetch(new URL(path,base),{redirect:'manual',signal:AbortSignal.timeout(6000)});
  const anonymous = path === '/api/admin/auth/session' ? (await r.json()).data?.authenticated === false : true;
  checks.push({path,status:r.status,expected,pass:r.status===expected&&anonymous});if(!r.bodyUsed)await r.body?.cancel();
 }
 console.log(JSON.stringify({mode:'READ_ONLY',checks,providerAcceptance:'NOT_RUN'}));
 if(checks.some(c=>!c.pass))process.exitCode=1;
}catch(e){console.error(JSON.stringify({code:safeCode(e,'SMOKE_FAILED')}));process.exitCode=1;}
