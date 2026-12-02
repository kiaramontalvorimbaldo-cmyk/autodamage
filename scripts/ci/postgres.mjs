import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import process from 'node:process';
import { ciEnvironment } from './environment.mjs';
import { createReport } from './report.mjs';
for (const file of ['index.html', 'junit.xml', 'results.json', 'rls-junit.xml'])
  rmSync('reports/postgres/' + file, { force: true });

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

const port = await freePort();
const password = randomBytes(32).toString('base64url');
const testUrl = `postgresql://autodamage_owner:${encodeURIComponent(password)}@127.0.0.1:${port}/autodamage_rls`;
const env = {
  ...ciEnvironment(),
  AUTODAMAGE_LOCAL_DIR: '.local/ci-postgres/' + randomUUID(),
  AUTODAMAGE_CI_PG_PASSWORD: password,
  LOCAL_DATABASE_PORT: String(port),
  SUPABASE_TEST_URL: testUrl,
  DEMO_PASSWORD: 'SoloCI123456!',
  AUTODAMAGE_PG_REPORT_DIR: 'reports/postgres',
};
const result = spawnSync(process.execPath, ['scripts/local/verify.mjs', '--ci'], {
  env,
  stdio: 'inherit',
  windowsHide: true,
});
if (!existsSync('reports/postgres/junit.xml')) {
  const report = createReport('PostgreSQL real', 'reports/postgres');
  report.fail(
    result.error ||
      new Error(
        'La verificación no pudo iniciarse. Revisa Node, PostgreSQL y los permisos del agente.',
      ),
  );
  report.write();
}
process.exitCode = result.status ?? 1;
