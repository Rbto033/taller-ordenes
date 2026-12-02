// Verifica el vencimiento real de access y refresh (8.2).
// Requiere la API local iniciada con JWT_EXPIRES_IN=60 y JWT_REFRESH_EXPIRES_IN=60.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const local = new Set(['localhost', '127.0.0.1', '[::1]']);
const base = new URL(process.env.TALLER_API_URL ?? 'http://localhost:3000');
assert.ok(local.has(base.hostname) && base.protocol === 'http:');
const dbUrl = new URL(process.env.DATABASE_URL ?? '');
assert.ok(local.has(dbUrl.hostname));

const email = `vence.${randomUUID()}@example.test`;
const password = `Prueba-${randomUUID()}!`;
const db = new pg.Client({ connectionString: dbUrl.href });

async function call(method, path, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(new URL(path, base), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, data: await response.json() };
}

await db.connect();
try {
  const signup = await call('POST', '/auth/signup', {
    body: { email, password },
  });
  assert.equal(signup.status, 201);
  const pair = signup.data;
  assert.equal(
    pair.expires_in,
    60,
    'La API debe iniciar con JWT_EXPIRES_IN=60',
  );
  assert.ok(
    pair.refresh_expires_in <= 60,
    'La API debe iniciar con JWT_REFRESH_EXPIRES_IN=60',
  );

  const before = await call('GET', '/auth/me', { token: pair.access_token });
  assert.equal(before.status, 200);
  console.log(`OK ${before.status} · Antes de vencer: /auth/me`);

  console.log('Esperando 62 s para que venzan access y refresh...');
  await new Promise((resolve) => setTimeout(resolve, 62_000));

  const access = await call('GET', '/auth/me', { token: pair.access_token });
  assert.equal(access.status, 401);
  console.log(`OK ${access.status} · Después de vencer (access)`);

  const refresh = await call('POST', '/auth/refresh', {
    body: { refresh_token: pair.refresh_token },
  });
  assert.equal(refresh.status, 401);
  console.log(`OK ${refresh.status} · Después de vencer (refresh)`);

  console.log('Prueba de vencimiento aprobada.');
} finally {
  try {
    await db.query('DELETE FROM users WHERE email = $1', [email]);
  } finally {
    await db.end();
  }
}
