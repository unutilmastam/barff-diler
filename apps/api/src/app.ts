import { API_PREFIX } from '@barff/shared';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { healthRoutes } from './routes/health';

export async function buildApp(options: FastifyServerOptions = {}): Promise<FastifyInstance> {
  const app = Fastify(options);
  await app.register(healthRoutes, { prefix: API_PREFIX });
  return app;
}
