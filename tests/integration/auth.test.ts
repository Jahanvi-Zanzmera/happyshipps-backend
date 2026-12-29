import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { UserModel } from '../../src/models/userModel';
import { UserSecretModel } from '../../src/models/userSecretModel';
import { bodyOf, send } from '../helpers/api';
import { useDatabase } from '../helpers/database';
import { bearer, createUser, PASSWORD } from '../helpers/fixtures';

const OTP_HOST = 'https://auth.otpless.app';
const newUser = { userName: 'New User', email: 'new@example.com', phoneNumber: '5550001111', password: 'long-enough' };

useDatabase();

describe('sign-up', () => {
  it('creates an unapproved customer, whatever role is asked for', async () => {
    nock(OTP_HOST).post('/auth/otp/v1/send').reply(200, { orderId: 'otp-1' });
    const response = await send('post', '/auth/sign-up').send({ ...newUser, role: 'ADMIN', isAdminApproved: true });
    expect(response.status).toBe(201);
    const user = await UserModel.findOne({ email: newUser.email }).lean();
    expect(user).toMatchObject({ role: 'CUSTOMER', isAdminApproved: false, isVerified: false, isActive: false });
    expect(user?.password).not.toBe(newUser.password);
  });

  it('refuses short passwords and never repeats them in the response', async () => {
    const response = await send('post', '/auth/sign-up').send({ ...newUser, password: 'short77' });
    expect(response.status).toBe(400);
    expect(bodyOf(response).errors?.map(({ path }) => path)).toEqual(['password']);
    expect(response.text).not.toContain('short77');
  });

  it('refuses an email address that is taken', async () => {
    await createUser({ email: newUser.email });
    expect((await send('post', '/auth/sign-up').send(newUser)).status).toBe(400);
  });
});

describe('sign-in', () => {
  it('returns tokens and a profile without secrets', async () => {
    const user = await createUser();
    const response = await send('post', '/auth/sign-in').send({ email: user.email, password: PASSWORD });
    expect(response.status).toBe(200);
    const { data } = bodyOf<{ accessToken: string; user: object }>(response);
    expect(data.accessToken).toEqual(expect.any(String));
    expect(Object.keys(data.user).sort()).toEqual(['email', 'id', 'phoneNumber', 'role', 'userName']);
  });

  it('gives the same answer for an unknown account and a wrong password', async () => {
    const user = await createUser();
    const wrong = await send('post', '/auth/sign-in').send({ email: user.email, password: 'wrong' });
    const unknown = await send('post', '/auth/sign-in').send({ email: 'nobody@example.com', password: 'wrong' });
    expect(wrong.status).toBe(400);
    expect(unknown.body).toEqual(wrong.body);
  });

  it.each([{ isAdminApproved: false }, { isVerified: false }, { isActive: false }, { isDeleted: true }])(
    'refuses an account with %o',
    async (state) => {
      const user = await createUser(state);
      const response = await send('post', '/auth/sign-in').send({ email: user.email, password: PASSWORD });
      expect(response.status).toBe(403);
    },
  );

  it('refuses query operators instead of a password', async () => {
    const user = await createUser();
    const response = await send('post', '/auth/sign-in').send({ email: user.email, password: { $ne: '' } });
    expect(response.status).toBe(400);
  });
});

describe('sessions', () => {
  it('end when the password changes', async () => {
    const user = await createUser();
    const token = bearer(user);
    expect((await send('get', '/user/me', token)).status).toBe(200);
    const change = { oldPassword: PASSWORD, newPassword: 'another-password' };
    expect((await send('patch', '/change-password', token).send(change)).status).toBe(200);
    expect((await send('get', '/user/me', token)).status).toBe(401);
  });

  it.each([{ isActive: false }, { isDeleted: true }])('end when the account becomes %o', async (state) => {
    const user = await createUser();
    const token = bearer(user);
    await UserModel.updateOne({ _id: user._id }, { $set: state });
    expect((await send('get', '/user/me', token)).status).toBeGreaterThanOrEqual(401);
  });

  it('use the current role, not the one in the token', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const token = bearer(admin);
    await UserModel.updateOne({ _id: admin._id }, { $set: { role: 'CUSTOMER' } });
    expect((await send('get', '/admin/count', token)).status).toBe(403);
  });

  it('cannot be refreshed with an access token', async () => {
    const refreshToken = bearer(await createUser()).replace('Bearer ', '');
    expect((await send('post', '/auth/refresh-token').send({ refreshToken })).status).toBe(401);
  });
});

describe('password reset', () => {
  const requestToken = async (email: string): Promise<string> => {
    let mail = '';
    const scope = nock('https://api.brevo.com')
      .post('/v3/smtp/email', (body: { textContent: string }) => Boolean((mail = body.textContent)))
      .reply(201, {});
    expect((await send('post', '/user/forgot-password').send({ email })).status).toBe(200);
    await expect.poll(() => scope.isDone()).toBe(true);
    return new URL(mail).searchParams.get('token') ?? '';
  };

  it('works once and ends existing sessions', async () => {
    const user = await createUser();
    const session = bearer(user);
    const token = await requestToken(user.email);
    const reset = () => send('post', `/user/reset-password?token=${token}`).send({ password: 'brand-new-one' });
    expect((await reset()).status).toBe(200);
    expect((await reset()).status).toBe(400);
    expect((await send('get', '/user/me', session)).status).toBe(401);
    const signIn = await send('post', '/auth/sign-in').send({ email: user.email, password: 'brand-new-one' });
    expect(signIn.status).toBe(200);
  });

  it('stores only a hash of the token', async () => {
    const user = await createUser();
    const token = await requestToken(user.email);
    const stored = await UserModel.findById(user._id).lean();
    expect(stored?.resetPasswordToken).toEqual(expect.any(String));
    expect(stored?.resetPasswordToken).not.toBe(token);
  });

  it('refuses query operators as a token', async () => {
    await requestToken((await createUser()).email);
    const response = await send('post', '/user/reset-password?token[$ne]=x').send({ password: 'attacker-password' });
    expect(response.status).toBe(400);
  });

  it('does not reveal whether an account exists', async () => {
    const response = await send('post', '/user/forgot-password').send({ email: 'nobody@example.com' });
    expect(response.status).toBe(200);
  });
});

describe('email verification', () => {
  it('accepts the right code only', async () => {
    const user = await createUser({ isVerified: false });
    await UserSecretModel.create({ userId: user._id, secretKey: 'emailOrderId', secretValue: 'otp-1' });
    const verify = (emailOtp: string) => send('post', '/verify-otp').send({ email: user.email, emailOtp });

    nock(OTP_HOST).post('/auth/otp/v1/verify').reply(400, {});
    expect((await verify('000000')).status).toBe(400);
    nock(OTP_HOST).post('/auth/otp/v1/verify').reply(200, { isOTPVerified: true });
    expect((await verify('123456')).status).toBe(200);
    expect((await UserModel.findById(user._id).lean())?.isVerified).toBe(true);
  });
});
