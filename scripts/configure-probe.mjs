import { readFile, writeFile } from 'node:fs/promises';
import { publicProbeUrl } from '../web/probe-config.mjs';

try {
  const url = publicProbeUrl(process.env.TLS_PROBE_URL);
  const config = { tlsProbeUrl: url?.href ?? null };
  try {
    const record = JSON.parse(await readFile(new URL('../web/measurements/site.json', import.meta.url), 'utf8'));
    if (record.collection?.schema !== 1 || !record.domain) throw new Error('Invalid published HTTPS measurement');
    config.measuredDomain = record.domain;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await writeFile(new URL('../web/probe-config.json', import.meta.url), JSON.stringify(config, null, 2) + '\n');
  console.log(url ? 'Public TLS probe configured.' : 'Local material checks and examples enabled. Set TLS_PROBE_URL to enable public TLS checks.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
