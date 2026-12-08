import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import { APP_VERSION } from '../config';

/** Bundle (dist/server.js) yonida Swagger UI fayllari — build.mjs nusxalaydi. */
function bundledStaticDir(): string | undefined {
  const dir = join(dirname(fileURLToPath(import.meta.url)), 'docs-static');
  return existsSync(join(dir, 'swagger-ui.css')) ? dir : undefined;
}

/** OpenAPI hujjati: /api/docs (UI) va /api/docs/json. B04 da faqat ADMIN uchun yopiladi. */
export const docsPlugin = fp(
  async (app: FastifyInstance) => {
    await app.register(swagger, {
      openapi: {
        openapi: '3.1.0',
        info: {
          title: 'BARFF Diler API',
          description: 'Dilerlar buyurtma tizimi — REST API (docs/04-API.md)',
          version: APP_VERSION,
        },
        tags: [{ name: 'system', description: 'Tizim' }],
      },
      transform: jsonSchemaTransform,
    });
    const baseDir = bundledStaticDir();
    await app.register(swaggerUi, {
      routePrefix: '/api/docs',
      staticCSP: true,
      // Bundle'da swagger-ui o'z logosini __dirname/static dan o'qiydi — shuning uchun yo'lni beramiz.
      ...(baseDir
        ? {
            baseDir,
            logo: {
              type: 'image/svg+xml',
              content: readFileSync(join(baseDir, 'logo.svg')),
            },
          }
        : {}),
      uiConfig: { docExpansion: 'list', deepLinking: true },
    });
  },
  { name: 'docs' },
);
