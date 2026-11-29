import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { authService } from '../src/services/auth.js';
import { signSession, verifyToken, hashToken } from '../src/services/tokens.js';
import { parseAuth, registerSchema, changePasswordSchema } from '../src/validators/auth.js';
import { changePassword } from '../src/services/changePassword.js';
const config = { accessSecret: 'a'.repeat(48), refreshSecret: 'b'.repeat(48) };
const user = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Юра',
  email: 'test@example.com',
  phone: null,
  role: 'CUSTOMER',
};
const registration = {
  name: user.name,
  email: user.email,
  password: 'Password123',
  confirmPassword: 'Password123',
  phone: '067 123 45 67',
};
test('password confirmation and minimum length are enforced by the server', () => {
  assert.throws(()=>parseAuth(registerSchema,{...registration,confirmPassword:'different'}),{status:400,message:'Паролі не збігаються.'});
  assert.throws(()=>parseAuth(registerSchema,{...registration,password:'short',confirmPassword:'short'}),{status:400,message:'Пароль має містити щонайменше 8 символів.'});
  assert.throws(()=>parseAuth(changePasswordSchema,{currentPassword:'old',password:'Password123',confirmPassword:'different'}),{status:400});
});

test('changing a password verifies the old password and revokes sessions transactionally',async()=>{
  const stored = await bcrypt.hash('OldPassword123',4);
  const calls=[];
  let released=0;
  const client={query:async(sql,args)=>{calls.push({sql,args});return {rows:sql.startsWith('SELECT')?[{password:stored}]:[]};},release(){released++;}};
  const pool={connect:async()=>client};
  await assert.rejects(()=>changePassword(pool,user.id,{currentPassword:'wrong',password:'NewPassword123'}),{status:400});
  assert.equal(calls.at(-1).sql,'ROLLBACK');
  assert.equal(calls.filter(call=>call.sql.startsWith('UPDATE')).length,0);
  await changePassword(pool,user.id,{currentPassword:'OldPassword123',password:'NewPassword123'});
  const update=calls.find(call=>call.sql.startsWith('UPDATE users'));
  assert.ok(await bcrypt.compare('NewPassword123',update.args[0]));
  assert.equal(update.args[1],user.id);
  assert.ok(calls.some(call=>call.sql.startsWith('UPDATE refresh_tokens')));
  assert.ok(calls.some(call=>call.sql.startsWith('UPDATE password_reset_tokens')));
  assert.equal(calls.at(-1).sql,'COMMIT');
  assert.equal(released,2);
});
test('registration validates input and rejects role injection', () => {
  assert.equal(
    parseAuth(registerSchema, {
      ...registration,
      email: ' TEST@example.com ',
    }).email,
    'test@example.com'
  );
  assert.throws(
    () =>
      parseAuth(registerSchema, {
        ...registration,
        role: 'ADMIN',
      }),
    { status: 400 }
  );
  assert.throws(
    () =>
      parseAuth(registerSchema, {
        ...registration,
        password: 'я'.repeat(40),
        confirmPassword: 'я'.repeat(40),
      }),
    { status: 400, message: 'Пароль завеликий. Максимум 72 байти.' }
  );
});
test('registration requires a valid phone number and normalizes it', () => {
  for (const phone of [undefined, '', '  ']) {
    assert.throws(() => parseAuth(registerSchema, { ...registration, phone }), {
      status: 400,
      message: 'Вкажіть номер телефону.',
    });
  }
  for (const phone of ['телефон', '1234567890', '+380 67 123', '+380 67 123 45 678']) {
    assert.throws(() => parseAuth(registerSchema, { ...registration, phone }), {
      status: 400,
      message: 'Вкажіть коректний номер телефону.',
    });
  }
  for (const phone of ['067 123 45 67', '+380 (67) 123-45-67', '380671234567']) {
    assert.equal(parseAuth(registerSchema, { ...registration, phone }).phone, '+380671234567');
  }
  assert.equal(parseAuth(registerSchema, { ...registration, phone: '+48 123 456 789' }).phone, '+48123456789');
});
test('access and refresh tokens are not interchangeable; wrong secrets fail', () => {
  const session = signSession(user, config);
  assert.equal(verifyToken(session.access, 'access', config).sub, user.id);
  assert.equal(verifyToken(session.refresh, 'refresh', config).jti, session.id);
  assert.throws(() => verifyToken(session.refresh, 'access', config), {
    status: 401,
  });
  assert.throws(() => verifyToken(session.access, 'refresh', config), {
    status: 401,
  });
  assert.throws(
    () =>
      verifyToken(session.access, 'access', {
        ...config,
        accessSecret: 'wrong',
      }),
    { status: 401 }
  );
  assert.notEqual(hashToken(session.refresh), session.refresh);
});
test('registration hashes password, stores refresh digest, and omits password from response', async () => {
  const calls = [];
  let released = false;
  const client = {
    async query(sql, args) {
      calls.push({ sql, args });
      return { rows: sql.startsWith('INSERT INTO users') ? [{ ...user, phone: args[2] }] : [] };
    },
    release() {
      released = true;
    },
  };
  const service = authService({ connect: async () => client }, config);
  const result = await service.register(parseAuth(registerSchema, registration));
  const inserted = calls.find(c => c.sql.startsWith('INSERT INTO users'));
  assert.equal(inserted.args[2], '+380671234567');
  assert.equal(result.user.phone, inserted.args[2]);
  assert.notEqual(inserted.args[3], 'Password123');
  assert.ok(await bcrypt.compare('Password123', inserted.args[3]));
  assert.equal(result.user.password, undefined);
  assert.equal(result.user.role, 'CUSTOMER');
  assert.equal(
    calls.find(c => c.sql.startsWith('INSERT INTO refresh_tokens')).args[2],
    hashToken(result.session.refresh)
  );
  assert.equal(calls.at(-1).sql, 'COMMIT');
  assert.ok(released);
});
test('refresh rotates a token transactionally and refuses a revoked token', async () => {
  const first = signSession(user, config);
  let revoked = false;
  let calls = [];
  const client = {
    async query(sql, args) {
      calls.push({ sql, args });
      if (sql.startsWith('SELECT t.id'))
        return {
          rows: [
            {
              ...user,
              id: first.id,
              user_id: user.id,
              expires_at: first.expiresAt,
              revoked_at: revoked ? new Date() : null,
            },
          ],
        };
      return { rows: [] };
    },
    release() {},
  };
  const service = authService({ connect: async () => client }, config);
  const result = await service.refresh(first.refresh);
  assert.notEqual(result.session.refresh, first.refresh);
  assert.ok(calls.some(c => c.sql.includes('FOR UPDATE OF t')));
  assert.ok(calls.some(c => c.sql.startsWith('UPDATE refresh_tokens')));
  assert.equal(calls.at(-1).sql, 'COMMIT');
  revoked = true;
  calls = [];
  await assert.rejects(() => service.refresh(first.refresh), { status: 401 });
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
  assert.ok(!calls.some(c => c.sql.startsWith('INSERT')));
});
