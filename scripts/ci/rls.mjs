import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import pg from 'pg';

const testUrl = process.env.SUPABASE_TEST_URL;
if (!testUrl) throw new Error('Falta SUPABASE_TEST_URL para las pruebas RLS locales.');

const databaseUrl = new URL(testUrl);
const databaseName = decodeURIComponent(databaseUrl.pathname.slice(1));
if (
  !['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
  databaseUrl.hostname !== '127.0.0.1' ||
  databaseName !== 'autodamage_rls'
) {
  throw new Error('Las pruebas RLS solo pueden conectarse a autodamage_rls en 127.0.0.1.');
}

const adminUrl = new URL(databaseUrl);
adminUrl.pathname = '/postgres';
const admin = new pg.Client({ connectionString: adminUrl.toString() });
await admin.connect();
try {
  for (const role of [
    'CREATE ROLE anon NOLOGIN',
    'CREATE ROLE authenticated NOLOGIN',
    'CREATE ROLE service_role NOLOGIN BYPASSRLS',
  ]) {
    const name = role.split(' ')[2];
    await admin.query(
      `DO $do$ BEGIN ${role}; EXCEPTION WHEN duplicate_object THEN NULL; END $do$`,
    );
    if (name === 'service_role') await admin.query('ALTER ROLE service_role NOLOGIN BYPASSRLS');
  }
  const existing = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
    databaseName,
  ]);
  if (existing.rowCount) throw new Error('La base temporal de RLS ya existe.');
  await admin.query('CREATE DATABASE autodamage_rls OWNER autodamage_owner');
} finally {
  await admin.end();
}

const client = new pg.Client({ connectionString: testUrl });
await client.connect();
try {
  await client.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  await client.query('CREATE SCHEMA auth');
  await client.query(`
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY,
      email text NOT NULL UNIQUE,
      raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
    )
  `);
  await client.query(`
    CREATE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$
  `);
  await client.query('CREATE SCHEMA storage');
  await client.query(`
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY,
      name text NOT NULL,
      public boolean NOT NULL DEFAULT false
    )
  `);
  await client.query('GRANT USAGE ON SCHEMA auth, storage TO anon, authenticated, service_role');
  await client.query('GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role');

  const migrations = readdirSync('supabase/migrations')
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const name of migrations) {
    await client.query(readFileSync(join('supabase/migrations', name), 'utf8'));
    console.log('Migración Supabase aplicada a la base RLS temporal:', name);
  }
} finally {
  await client.end();
}

mkdirSync('reports/postgres', { recursive: true });
const result = spawnSync(
  process.execPath,
  [
    'node_modules/vitest/vitest.mjs',
    'run',
    '--configLoader',
    'runner',
    'tests/integration/rls.test.ts',
    '--reporter=junit',
    '--outputFile=reports/postgres/rls-junit.xml',
  ],
  {
    env: { ...process.env, SUPABASE_TEST_URL: testUrl },
    stdio: 'inherit',
    windowsHide: true,
  },
);
if (result.error) throw result.error;
if (result.status !== 0) throw new Error('Fallaron las pruebas RLS contra PostgreSQL local.');
