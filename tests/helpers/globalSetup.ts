import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

/** Starts one temporary database for the whole run. A replica set, because the app uses transactions. */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  project.provide('mongoUri', server.getUri());
  return async () => {
    await server.stop();
  };
}
