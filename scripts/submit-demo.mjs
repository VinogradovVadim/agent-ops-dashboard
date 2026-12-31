import {randomUUID} from 'node:crypto';
import {makeDemo} from '../fixtures/demo.mjs';

const [base, option, ...extra] = process.argv.slice(2);
const token = process.env.AOD_REPORTER_TOKEN;
const port = /^http:\/\/127\.0\.0\.1:(\d{4,5})\/?$/.exec(base)?.[1];
if (!port || Number(port) < 1024 || Number(port) > 65535 ||
    (option !== undefined && option !== '--repeat') || extra.length) {
  console.error('Usage: node scripts/submit-demo.mjs http://127.0.0.1:PORT [--repeat]');
  process.exitCode = 1;
} else if (!token) {
  console.error('Set AOD_REPORTER_TOKEN in the adapter environment.');
  process.exitCode = 1;
} else {
  // Keep both the observation times and the report ID fixed across a retry.
  const body = JSON.stringify({...makeDemo(), mode: 'recorded'});
  const headers = {
    Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json',
    'Idempotency-Key': randomUUID(),
  };
  try {
    for (let attempt = 0; attempt < (option ? 2 : 1); attempt++) {
      const response = await fetch(new URL('/api/reports', base), {
        method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        console.error(`Report rejected (HTTP ${response.status}).`);
        process.exitCode = 1;
        break;
      }
      const {status, receivedAt} = await response.json();
      console.log(response.status, status, receivedAt);
    }
  } catch {
    console.error('Could not submit the report. Check the local dashboard address and recorded mode.');
    process.exitCode = 1;
  }
}
