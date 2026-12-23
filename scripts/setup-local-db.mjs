// One-time local database setup for GAARSI (native PostgreSQL 16 + PostGIS on Windows).
//
//   node scripts/setup-local-db.mjs
//
// - Asks for the `postgres` superuser password (hidden input; used only for this run).
// - Creates or updates the role gaarsi_owner with a newly generated random password.
// - Creates the databases gaarsi_dev and gaarsi_test (owned by gaarsi_owner) and enables PostGIS.
// - Writes DATABASE_URL and TEST_DATABASE_URL into the repo-root .env (gitignored).
// No password is printed or passed on a command line. Safe to run again: it rotates the
// gaarsi_owner password and rewrites the two .env lines.
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PSQL = process.env.PSQL ?? 'C:\\Program Files\\PostgreSQL\\16\\bin\\psql.exe';
const HOST = 'localhost';
const PORT = '5432';
const root = fileURLToPath(new URL('..', import.meta.url));
const envPath = `${root}.env`;
const examplePath = `${root}.env.example`;

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) return reject(new Error('Run this in an interactive terminal.'));
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          return resolve(value);
        }
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          stdout.write('\n');
          return reject(new Error('Cancelled.'));
        }
        if (ch === '\u0008' || ch === '\u007f') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

function generatePassword(length = 32) {
  // Letters and digits only, so it needs no escaping in SQL or in a connection URL.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

/** Runs SQL as postgres. `secrets` are blanked out of any error text, which echoes the SQL. */
function runPsql(superPassword, sql, secrets = []) {
  const res = spawnSync(
    PSQL,
    [
      '-X',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-h',
      HOST,
      '-p',
      PORT,
      '-U',
      'postgres',
      '-d',
      'postgres',
    ],
    { input: sql, env: { ...process.env, PGPASSWORD: superPassword }, encoding: 'utf8' },
  );
  if (res.error) throw new Error(`Could not start psql at ${PSQL}: ${res.error.message}`);
  if (res.status !== 0) {
    let detail = (res.stderr || '').trim();
    for (const secret of secrets) detail = detail.split(secret).join('<hidden>');
    throw new Error(`psql failed:\n${detail}`);
  }
}

function setEnvLine(lines, key, value) {
  const i = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (i >= 0) lines[i] = `${key}=${value}`;
  else lines.push(`${key}=${value}`);
}

async function main() {
  if (!existsSync(PSQL)) throw new Error(`psql not found at ${PSQL}. Install PostgreSQL 16 first.`);

  const superPassword = await promptHidden('Password for the postgres superuser (hidden): ');
  if (!superPassword) throw new Error('No password entered.');

  const ownerPassword = generatePassword();
  const appPassword = generatePassword();
  const sql = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gaarsi_owner') THEN
    CREATE ROLE gaarsi_owner LOGIN PASSWORD '${ownerPassword}';
  ELSE
    ALTER ROLE gaarsi_owner WITH LOGIN PASSWORD '${ownerPassword}';
  END IF;
  -- The backend's runtime role: owns nothing, gets table privileges from the migrations.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gaarsi_app') THEN
    CREATE ROLE gaarsi_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${appPassword}';
  ELSE
    ALTER ROLE gaarsi_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${appPassword}';
  END IF;
END
$$;
SELECT 'CREATE DATABASE gaarsi_dev OWNER gaarsi_owner'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'gaarsi_dev')\\gexec
SELECT 'CREATE DATABASE gaarsi_test OWNER gaarsi_owner'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'gaarsi_test')\\gexec
\\c gaarsi_dev
CREATE EXTENSION IF NOT EXISTS postgis;
\\c gaarsi_test
CREATE EXTENSION IF NOT EXISTS postgis;
`;
  runPsql(superPassword, sql, [ownerPassword, appPassword]);
  console.log(
    'Roles gaarsi_owner and gaarsi_app ready; databases gaarsi_dev and gaarsi_test ready with PostGIS.',
  );

  if (!existsSync(envPath)) {
    copyFileSync(examplePath, envPath);
    console.log('Created .env from .env.example.');
  }
  const lines = readFileSync(envPath, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const base = `postgresql://gaarsi_owner:${ownerPassword}@${HOST}:${PORT}`;
  setEnvLine(lines, 'DATABASE_URL', `${base}/gaarsi_dev`);
  setEnvLine(lines, 'TEST_DATABASE_URL', `${base}/gaarsi_test`);
  const appBase = `postgresql://gaarsi_app:${appPassword}@${HOST}:${PORT}`;
  setEnvLine(lines, 'APP_DATABASE_URL', `${appBase}/gaarsi_dev`);
  setEnvLine(lines, 'TEST_APP_DATABASE_URL', `${appBase}/gaarsi_test`);
  writeFileSync(envPath, lines.join('\n'));
  console.log(
    'Wrote DATABASE_URL, TEST_DATABASE_URL, APP_DATABASE_URL and TEST_APP_DATABASE_URL to .env (passwords not shown).',
  );
  console.log('Done. Next: pnpm db:migrate');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
