import request from 'supertest';
import { app } from '../../src/app';

export const BASE_PATH = '/v1/api';

/** The parts of a response body that tests read. */
export interface ApiBody<T = unknown> {
  success: boolean;
  message: string;
  data: T;
  errors?: { path?: string; msg: string }[];
}

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

export const send = (method: Method, path: string, authorization?: string): request.Test => {
  const call = request(app)[method](`${BASE_PATH}${path}`);
  return authorization ? call.set('Authorization', authorization) : call;
};

export const bodyOf = <T = unknown>(response: request.Response): ApiBody<T> => response.body as ApiBody<T>;
