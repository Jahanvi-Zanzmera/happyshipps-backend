import { describe, expect, it } from 'vitest';
import type { Role } from '../../src/constants/roles';
import { AddressModel } from '../../src/models/addressModel';
import { OrderModel } from '../../src/models/orderModel';
import { adminRoutes } from '../../src/routes/adminRoutes';
import { customerRoutes } from '../../src/routes/customerRoutes';
import { bodyOf, send, type Method } from '../helpers/api';
import { useDatabase } from '../helpers/database';
import { bearer, createAddress, createOrder, createUser, postalAddress } from '../helpers/fixtures';

const PUBLIC_ROUTES = [
  'get /welcome',
  'post /verify-otp',
  'post /resend-otp',
  'post /user/forgot-password',
  'post /user/reset-password',
  'get /pincode-serviceability',
  'post /rate-calculator',
  'get /admin/category/:productId?',
];
const STAFF_ROUTES: Record<string, Role[]> = {
  'get /order/pickup': ['ADMIN', 'ORDER_MANAGER', 'DELIVERY_MAN'],
  'get /user/list': ['ADMIN'],
  'post /manage-roles': ['ADMIN'],
  'post /create-order': ['ADMIN'],
  'get /mark-paid-invoice': ['ADMIN'],
};

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
}

/** Reads the routes from the routers, so a new route is covered without changing this test. */
const listRoutes = (router: { stack: unknown[] }, prefix = ''): string[] =>
  (router.stack as Layer[]).flatMap(({ route }) =>
    route ? Object.keys(route.methods).map((method) => `${method} ${prefix}${route.path}`) : [],
  );

const call = (route: string, authorization?: string) => {
  const [method, path] = route.split(' ');
  return send(method as Method, path.replace(/:(\w+)\?/g, '').replace(/:(\w+)/g, 'x'), authorization);
};

const customerPaths = listRoutes(customerRoutes);
const adminPaths = listRoutes(adminRoutes, '/admin');
const protectedPaths = [...customerPaths, ...adminPaths].filter((route) => !PUBLIC_ROUTES.includes(route));

useDatabase();

describe('route protection', () => {
  it('finds the routes', () => {
    expect(customerPaths.length).toBeGreaterThan(30);
    expect(adminPaths.length).toBeGreaterThan(40);
    expect([...customerPaths, ...adminPaths]).toEqual(expect.arrayContaining(PUBLIC_ROUTES));
  });

  it.each(protectedPaths)('%s needs a session', async (route) => {
    expect((await call(route)).status).toBe(401);
  });

  it('keeps every other role out of the admin routes', async () => {
    const roles: Role[] = ['CUSTOMER', 'ORDER_MANAGER', 'DELIVERY_MAN'];
    for (const role of roles) {
      const token = bearer(await createUser({ role }));
      for (const route of adminPaths.filter((path) => !PUBLIC_ROUTES.includes(path))) {
        expect((await call(route, token)).status, `${role} ${route}`).toBe(403);
      }
    }
  });

  it.each(Object.entries(STAFF_ROUTES))('%s is for %j only', async (route, allowed) => {
    const roles: Role[] = ['CUSTOMER', 'ORDER_MANAGER', 'DELIVERY_MAN'];
    for (const role of roles.filter((name) => !allowed.includes(name))) {
      expect((await call(route, bearer(await createUser({ role })))).status, role).toBe(403);
    }
  });

  it('answers unknown admin paths without revealing them to customers', async () => {
    expect((await send('get', '/admin/nothing', bearer(await createUser()))).status).toBe(403);
  });
});

describe("other customers' data", () => {
  it('orders cannot be cancelled, deleted or read', async () => {
    const order = await createOrder(await createUser());
    const token = bearer(await createUser());
    expect((await send('post', `/user/order/cancel/${order._id}`, token)).status).toBe(403);
    expect((await send('delete', `/user/order/${order._id}`, token)).status).toBe(403);
    expect((await send('get', `/rate/list/${order._id}`, token)).status).toBe(403);
    expect(await OrderModel.findById(order._id).lean()).toMatchObject({ shipmentStatus: 'PENDING', isDeleted: false });
  });

  it('addresses cannot be read, changed or deleted', async () => {
    const address = await createAddress(await createUser());
    const path = `/user/address/${address._id.toString()}`;
    const token = bearer(await createUser());
    expect((await send('get', path, token)).status).toBe(404);
    expect((await send('patch', path, token).send({ address: postalAddress })).status).toBe(404);
    expect((await send('delete', path, token)).status).toBe(404);
    expect((await AddressModel.findById(address._id).lean())?.isDeleted).toBe(false);
  });
});

describe('users', () => {
  it('are listed to administrators without passwords, tokens or versions', async () => {
    await createUser({ resetPasswordToken: 'secret-hash' });
    const response = await send('get', '/user/list', bearer(await createUser({ role: 'ADMIN' })));
    expect(response.status).toBe(200);
    expect(bodyOf<{ users: unknown[] }>(response).data.users).toHaveLength(1);
    expect(response.text).not.toMatch(/password|secret-hash|tokenVersion/i);
  });

  it('cannot raise their own role or approval', async () => {
    const user = await createUser();
    const response = await send('patch', '/update-user', bearer(user)).send({ userName: 'Renamed', role: 'ADMIN' });
    expect(response.status).toBe(200);
    expect((await send('get', '/admin/count', bearer(user))).status).toBe(403);
  });
});
