import 'dotenv/config';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';

const { Client } = pg;
const local = new Set(['localhost', '127.0.0.1', '[::1]']);
const base = new URL(process.env.TASKBOARD_API_URL ?? 'http://localhost:3000');
assert.ok(local.has(base.hostname) && base.protocol === 'http:');
assert.equal(base.href, base.origin + '/');

const dbUrl = new URL(process.env.DATABASE_URL ?? '');
assert.ok(local.has(dbUrl.hostname));
assert.ok(['postgresql:', 'postgres:'].includes(dbUrl.protocol));

const db = new Client({
  connectionString: dbUrl.href,
  connectionTimeoutMillis: 5000,
  query_timeout: 10000,
});

const suffix = randomUUID();
const emailA = `alicia.${suffix}@example.test`;
const emailB = `bruno.${suffix}@example.test`;
const password = `Prueba-${randomUUID()}!`;
const loginData = (email) => ({ email, password });
const refreshBody = (token) => ({ refresh_token: token });

async function request(method, path, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(new URL(path, base), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, data: await response.json() };
}

function expectStatus(label, result, status) {
  assert.equal(result.status, status, label);
  console.log(`OK ${result.status} ${label}`);
  return result.data;
}

async function check(label, status, method, path, options) {
  return expectStatus(label, await request(method, path, options), status);
}

function claims(token) {
  return JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
  );
}

function assertPair(pair) {
  assert.equal(pair.token_type, 'Bearer');
  assert.ok(Number.isSafeInteger(pair.expires_in) && pair.expires_in > 0);
  assert.ok(
    Number.isSafeInteger(pair.refresh_expires_in) &&
      pair.refresh_expires_in > 0,
  );
  assert.ok(
    typeof pair.access_token === 'string' &&
      pair.access_token.split('.').length === 3,
  );
  assert.ok(
    typeof pair.refresh_token === 'string' &&
      pair.refresh_token.split('.').length === 3,
  );
  assert.equal(claims(pair.access_token).kind, 'access');
  assert.equal(claims(pair.refresh_token).kind, 'refresh');
  assert.ok(!('passwordHash' in pair) && !('password' in pair));
  return pair;
}

await db.connect();
try {
  await check(
    'Registro rechaza un rol en el cuerpo',
    400,
    'POST',
    '/auth/signup',
    {
      body: { ...loginData(emailA), role: 'ADMIN' },
    },
  );
  const a = assertPair(
    await check('Registro de Alicia', 201, 'POST', '/auth/signup', {
      body: loginData(emailA),
    }),
  );
  const b = assertPair(
    await check('Registro de Bruno', 201, 'POST', '/auth/signup', {
      body: loginData(emailB),
    }),
  );
  await check('Correo duplicado', 409, 'POST', '/auth/signup', {
    body: loginData(emailA),
  });

  const ownerA = await check(
    'Identidad actual de Alicia',
    200,
    'GET',
    '/auth/me',
    {
      token: a.access_token,
    },
  );
  const ownerB = await check(
    'Identidad actual de Bruno',
    200,
    'GET',
    '/auth/me',
    {
      token: b.access_token,
    },
  );
  assert.deepEqual(Object.keys(ownerA).sort(), [
    'email',
    'name',
    'role',
    'sub',
  ]);
  assert.equal(ownerA.role, 'USER');
  assert.equal(ownerB.role, 'USER');
  assert.notEqual(ownerA.sub, ownerB.sub);

  await check('Listado privado sin token', 401, 'GET', '/work-orders');
  await check(
    'Refresh presentado en una ruta de acceso',
    401,
    'GET',
    '/auth/me',
    {
      token: a.refresh_token,
    },
  );
  await check(
    'Access presentado en la ruta de refresh',
    401,
    'POST',
    '/auth/refresh',
    {
      body: refreshBody(a.access_token),
    },
  );
  await check('Cuerpo de refresh incompleto', 400, 'POST', '/auth/refresh', {
    body: {},
  });

  const taskA = await check(
    'Alicia crea una orden',
    201,
    'POST',
    '/work-orders',
    {
      token: a.access_token,
      body: {
        title: `A ${suffix}`,
        vehiclePlate: 'ABCD12',
        estimatedCost: 30000,
      },
    },
  );
  const taskB = await check(
    'Bruno crea una orden',
    201,
    'POST',
    '/work-orders',
    {
      token: b.access_token,
      body: {
        title: `B ${suffix}`,
        vehiclePlate: 'EFGH34',
        estimatedCost: 45000,
      },
    },
  );
  assert.equal(taskA.ownerId, ownerA.sub);
  assert.equal(taskB.ownerId, ownerB.sub);

  for (const method of ['GET', 'PATCH', 'DELETE']) {
    await check(
      `Recurso ajeno en ${method}`,
      404,
      method,
      `/work-orders/${taskA.id}`,
      {
        token: b.access_token,
        body: method === 'PATCH' ? { title: 'Otro título' } : undefined,
      },
    );
  }

  const current = await check(
    'Alicia conserva su orden',
    200,
    'GET',
    `/work-orders/${taskA.id}`,
    {
      token: a.access_token,
    },
  );
  assert.equal(current.title, taskA.title);

  await check(
    'Ruta administrativa sin token',
    401,
    'GET',
    '/work-orders/admin/all',
  );
  await check(
    'Ruta administrativa como USER',
    403,
    'GET',
    '/work-orders/admin/all',
    {
      token: b.access_token,
    },
  );

  const promote = await db.query(
    "UPDATE users SET role = 'ADMIN' WHERE id = $1 AND email = $2",
    [ownerB.sub, emailB],
  );
  assert.equal(promote.rowCount, 1);

  const admin = assertPair(
    await check(
      'Bruno vuelve a iniciar sesión como ADMIN',
      200,
      'POST',
      '/auth/login',
      {
        body: loginData(emailB),
      },
    ),
  );
  assert.equal(claims(admin.access_token).role, 'ADMIN');

  const adminMe = await check('Identidad ADMIN', 200, 'GET', '/auth/me', {
    token: admin.access_token,
  });
  assert.equal(adminMe.role, 'ADMIN');

  const all = await check(
    'Listado ADMIN',
    200,
    'GET',
    '/work-orders/admin/all?skip=0&take=100',
    {
      token: admin.access_token,
    },
  );
  assert.ok(all.some((task) => task.id === taskA.id));
  assert.ok(all.some((task) => task.id === taskB.id));
  assert.ok(
    all.every((task) => !('passwordHash' in task) && !('owner' in task)),
  );

  await check(
    'Paginación administrativa inválida',
    400,
    'GET',
    '/work-orders/admin/all?take=101',
    {
      token: admin.access_token,
    },
  );

  const own = await check(
    'Listado común conserva la propiedad para ADMIN',
    200,
    'GET',
    '/work-orders?skip=0&take=20',
    { token: admin.access_token },
  );
  assert.deepEqual(
    own.map((task) => task.id),
    [taskB.id],
  );

  await check(
    'ADMIN tampoco modifica órdenes ajenas por la ruta común',
    404,
    'PATCH',
    `/work-orders/${taskA.id}`,
    { token: admin.access_token, body: { title: 'Otro título' } },
  );

  await db.query(
    "UPDATE users SET role = 'USER' WHERE id = $1 AND email = $2",
    [ownerB.sub, emailB],
  );
  await check(
    'La baja de rol se aplica con el JWT ya emitido',
    403,
    'GET',
    '/work-orders/admin/all',
    { token: admin.access_token },
  );

  const a1 = assertPair(
    await check('Primera rotación', 200, 'POST', '/auth/refresh', {
      body: refreshBody(a.refresh_token),
    }),
  );
  const a2 = assertPair(
    await check(
      'El reemplazo vigente permite renovar',
      200,
      'POST',
      '/auth/refresh',
      {
        body: refreshBody(a1.refresh_token),
      },
    ),
  );

  const j0 = claims(a.refresh_token);
  const j1 = claims(a1.refresh_token);
  const j2 = claims(a2.refresh_token);
  assert.notEqual(j0.jti, j1.jti);
  assert.notEqual(j1.jti, j2.jti);
  assert.equal(j0.fid, j2.fid);
  assert.equal(j0.exp, j2.exp);

  const stored = await db.query(
    'SELECT revoked, "replacedByTokenId", "tokenHash" FROM refresh_tokens WHERE id = $1',
    [j0.jti],
  );
  assert.equal(stored.rowCount, 1);
  assert.ok(stored.rows[0].revoked);
  assert.equal(stored.rows[0].replacedByTokenId, j1.jti);
  assert.ok(
    stored.rows[0].tokenHash ===
      createHash('sha256').update(a.refresh_token).digest('hex'),
  );

  await check(
    'Reutilizar el primer refresh se rechaza',
    401,
    'POST',
    '/auth/refresh',
    {
      body: refreshBody(a.refresh_token),
    },
  );
  await check(
    'La reutilización revocó el reemplazo activo',
    401,
    'POST',
    '/auth/refresh',
    {
      body: refreshBody(a2.refresh_token),
    },
  );

  const second = assertPair(
    await check('Alicia abre otra familia', 200, 'POST', '/auth/login', {
      body: loginData(emailA),
    }),
  );
  const race = assertPair(
    await check('Alicia abre una tercera familia', 200, 'POST', '/auth/login', {
      body: loginData(emailA),
    }),
  );

  const closed = await check(
    'Logout con refresh vigente',
    200,
    'POST',
    '/auth/logout',
    {
      body: refreshBody(second.refresh_token),
    },
  );
  assert.deepEqual(closed, { ok: true });

  await check(
    'Logout repetido sobre la misma familia',
    200,
    'POST',
    '/auth/logout',
    {
      body: refreshBody(second.refresh_token),
    },
  );
  await check('Logout impide seguir renovando', 401, 'POST', '/auth/refresh', {
    body: refreshBody(second.refresh_token),
  });
  await check(
    'El access ya emitido vive hasta su vencimiento',
    200,
    'GET',
    '/auth/me',
    {
      token: second.access_token,
    },
  );

  const duplicates = await Promise.all([
    request('POST', '/auth/refresh', { body: refreshBody(race.refresh_token) }),
    request('POST', '/auth/refresh', { body: refreshBody(race.refresh_token) }),
  ]);
  assert.deepEqual(
    duplicates.map((result) => result.status).sort(),
    [200, 401],
  );
  const winner = assertPair(
    duplicates.find((result) => result.status === 200).data,
  );
  console.log('OK 200/401 Dos renovaciones simultáneas en una familia');

  await check(
    'La reutilización simultánea revocó la familia',
    401,
    'POST',
    '/auth/refresh',
    {
      body: refreshBody(winner.refresh_token),
    },
  );

  const surviving = await db.query(
    'SELECT count(*)::int AS active FROM refresh_tokens WHERE "familyId" = $1 AND NOT revoked',
    [claims(b.refresh_token).fid],
  );
  assert.equal(surviving.rows[0].active, 1);

  const updated = await check(
    'Alicia puede actualizar su orden',
    200,
    'PATCH',
    `/work-orders/${taskA.id}`,
    { token: a.access_token, body: { title: 'Orden actualizada' } },
  );
  assert.equal(updated.title, 'Orden actualizada');

  const deleted = await check(
    'Alicia puede eliminar su orden',
    200,
    'DELETE',
    `/work-orders/${taskA.id}`,
    { token: a.access_token },
  );
  assert.deepEqual(deleted, { ok: true, id: taskA.id });

  await check(
    'La orden eliminada devuelve 404',
    404,
    'GET',
    `/work-orders/${taskA.id}`,
    {
      token: a.access_token,
    },
  );

  console.log('Prueba integral aprobada.');
} finally {
  try {
    await db.query('DELETE FROM users WHERE email = ANY($1::text[])', [
      [emailA, emailB],
    ]);
  } finally {
    await db.end();
  }
}
