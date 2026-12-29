import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { AddressModel } from '../../src/models/addressModel';
import { UserModel } from '../../src/models/userModel';
import { bodyOf, send } from '../helpers/api';
import { useDatabase } from '../helpers/database';
import { bearer, createAddress, createUser, postalAddress } from '../helpers/fixtures';

const adminToken = async (): Promise<string> => bearer(await createUser({ role: 'ADMIN' }));

useDatabase();

describe('addresses', () => {
  it('are verified by the provider before they are stored', async () => {
    const user = await createUser();
    const id = `adr_${'a'.repeat(32)}`;
    nock('https://api.easypost.com').post('/v2/addresses').reply(201, { id, ...postalAddress, verifications: {} });
    const response = await send('post', '/user/address', bearer(user)).send({
      address: postalAddress,
      addressType: 'PICKUP',
    });
    expect(response.status).toBe(201);
    expect(await AddressModel.findOne({ userId: user._id }).lean()).toMatchObject({ serviceId: id });
  });

  it('have exactly one primary address', async () => {
    const user = await createUser();
    const first = await createAddress(user);
    const second = await createAddress(user, 'PICKUP', false);
    const token = bearer(user);
    const setPrimary = (addressId: string) =>
      send('post', '/user/address/set-primary-address', token).send({ isPrimary: true, addressId });

    expect((await setPrimary('unknown')).status).toBe(404);
    expect((await AddressModel.findById(first._id).lean())?.isPrimary).toBe(true);
    expect((await setPrimary(second.serviceId ?? '')).status).toBe(200);
    const primaries = await AddressModel.find({ userId: user._id, isPrimary: true }).lean();
    expect(primaries.map(({ _id }) => _id)).toEqual([second._id]);
  });
});

describe('product categories', () => {
  it('are managed by administrators and readable by everyone', async () => {
    const token = await adminToken();
    const input = { category: 'Toys', HSNCode: '9503', items: ['Car'] };
    expect((await send('post', '/admin/category', token).send(input)).status).toBe(201);
    const response = await send('get', '/admin/category');
    expect(bodyOf<{ category: string }[]>(response).data).toHaveLength(1);
  });
});

describe('user administration', () => {
  it('approves and declines requests with JSON booleans and strings', async () => {
    const token = await adminToken();
    const user = await createUser({ isAdminApproved: false, isVerified: false, isActive: false });
    const decide = (isApproved: unknown) =>
      send('post', `/admin/user/approve-user-request/${user._id.toString()}`, token).send({ isApproved });
    expect(bodyOf(await decide(true)).message).toBe('User approved successfully');
    expect((await UserModel.findById(user._id).lean())?.isAdminApproved).toBe(true);
    expect(bodyOf(await decide('false')).message).toBe('User declined successfully');
  });

  it('assigns known roles only', async () => {
    const token = await adminToken();
    const id = (await createUser())._id.toString();
    expect((await send('post', '/manage-roles', token).send({ id, role: 'SUPER_ADMIN' })).status).toBe(400);
    expect((await send('post', '/manage-roles', token).send({ id, role: 'DELIVERY_MAN' })).status).toBe(200);
    expect((await UserModel.findById(id).lean())?.role).toBe('DELIVERY_MAN');
  });

  it('keeps balances in line with credit and debit', async () => {
    const user = await createUser();
    const response = await send('post', `/admin/user/update/${user._id.toString()}`, await adminToken()).send({
      credit: 50,
      debit: 20,
    });
    expect(response.status).toBe(200);
    expect((await UserModel.findById(user._id).lean())?.balance).toBe(30);
  });
});

describe('user groups', () => {
  it('can be created, changed, filtered and deleted', async () => {
    const token = await adminToken();
    const member = (await createUser())._id.toString();
    const created = await send('post', '/admin/create-user-groups', token).send({
      groupName: 'Preferred',
      users: [member],
      pricingSet: { price: 5 },
      services: ['Ground'],
    });
    expect(created.status).toBe(201);
    const list = async (query: string) =>
      bodyOf<{ _id: string; groupName: string }[]>(await send('get', `/admin/get-all-user-groups?${query}`, token)).data;
    const [group] = await list('minPrice=5&maxPrice=5');
    expect(await list('minPrice=6')).toEqual([]);

    const groupId = Object.values(group).find((value) => /^[a-f\d]{24}$/.test(value));
    const change = await send('post', '/admin/update-user-groups', token).send({ groupId, groupName: 'Renamed' });
    expect(change.status).toBe(200);
    expect((await list('search=renamed')).map(({ groupName }) => groupName)).toEqual(['Renamed']);
    expect((await send('post', '/admin/delete-user-groups', token).send({ groupId })).status).toBe(200);
    expect(await list('')).toEqual([]);
  });
});
