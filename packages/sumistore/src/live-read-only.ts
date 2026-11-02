import { loadEnvFile } from '@sumistore/config';
import { runReadOnlyDiagnostic } from './diagnostic.js';
const args = process.argv.slice(2);
// Consent is checked before loading credentials and before any network call.
if (args.includes('--live-read-only')) loadEnvFile();
const result = await runReadOnlyDiagnostic(args, process.env);
if (result.status) console.log(JSON.stringify({ status: result.status }));
for (const summary of result.results) console.log(JSON.stringify(summary));
process.exitCode = result.exitCode;
