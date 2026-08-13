import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import prisma from '../src/config/database';
import { createUser, TEST_PASSWORD, cleanup } from './helpers';

describe('auth security', () => {
  afterAll(cleanup);

  it('rejects invalid credentials with 401', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'wrongpass' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('does not reveal account status when the password is wrong', async () => {
    const { email } = await createUser('CASHIER', 'leakcheck');
    const res = await request(app).post('/api/auth/login').send({ email, password: 'WrongPass1' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('login then /me roundtrip works', async () => {
    const { email } = await createUser('CASHIER', 'me');
    const login = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.accessToken).toBeTruthy();
    expect(login.body.data.refreshToken).toBeTruthy();

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(email);
  });

  it('refresh rotates the token and reuse revokes the whole family', async () => {
    const { email } = await createUser('CASHIER', 'rotate');
    const login = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    const oldRefresh = login.body.data.refreshToken;

    const refresh = await request(app).post('/api/auth/refresh').send({ refreshToken: oldRefresh });
    expect(refresh.status).toBe(200);
    expect(refresh.body.data.refreshToken).toBeTruthy();
    expect(refresh.body.data.refreshToken).not.toBe(oldRefresh);

    // Presenting the already-rotated token is treated as theft.
    const reuse = await request(app).post('/api/auth/refresh').send({ refreshToken: oldRefresh });
    expect(reuse.status).toBe(401);

    // The whole family (including the freshly issued token) is now revoked.
    const afterReuse = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refresh.body.data.refreshToken });
    expect(afterReuse.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const { email } = await createUser('CASHIER', 'logout');
    const login = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    const { accessToken, refreshToken } = login.body.data;

    const logout = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refreshToken });
    expect(logout.status).toBe(200);

    const refresh = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(refresh.status).toBe(401);
  });

  it('password change invalidates all refresh tokens', async () => {
    const { email } = await createUser('CASHIER', 'pwchange');
    const login = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    const { accessToken, refreshToken } = login.body.data;

    const change = await request(app)
      .put('/api/auth/me/password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'NewPass123!' });
    expect(change.status).toBe(200);

    const refresh = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(refresh.status).toBe(401);
  });

  it('deactivated users cannot login', async () => {
    const { user, email } = await createUser('CASHIER', 'deactivated');
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

    const res = await request(app).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
    expect(res.status).toBe(403);
  });
});
