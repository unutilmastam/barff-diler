import {
  CHAT_ROLES,
  chatMessageListSchema,
  chatMessageSchema,
  chatMessagesQuerySchema,
  chatReadSchema,
  chatSendSchema,
  chatThreadListSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
import * as svc from './service';

/** B54: ichki chat (docs/04 "Chat"). VENDOR — yo'q. */

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

export const chatRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  const pre = requireRole(...CHAT_ROLES);

  app.get(
    '/chat/threads',
    {
      preHandler: pre,
      schema: {
        tags: ['chat'],
        summary: "B54: suhbatlar — oxirgi xabar va o'qilmaganlar",
        response: { 200: chatThreadListSchema },
      },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      return svc.threads(db(req), authOf(req));
    },
  );

  app.get(
    '/chat/messages',
    {
      preHandler: pre,
      schema: {
        tags: ['chat'],
        summary: 'B54: suhbat xabarlari (before — eskilari, after — yangilari)',
        querystring: chatMessagesQuerySchema,
        response: { 200: chatMessageListSchema },
      },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      return svc.threadMessages(db(req), authOf(req), req.query);
    },
  );

  app.post(
    '/chat/messages',
    {
      preHandler: pre,
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags: ['chat'],
        summary: 'B54: xabar yuborish (barchaga / rolga / xodimga)',
        body: chatSendSchema,
        response: { 201: chatMessageSchema },
      },
    },
    async (req, reply) => {
      const msg = await svc.sendMessage(db(req), authOf(req), req.body);
      return reply.code(201).send(msg);
    },
  );

  app.post(
    '/chat/read',
    {
      preHandler: pre,
      schema: { tags: ['chat'], summary: "B54: suhbat o'qildi", body: chatReadSchema },
    },
    async (req, reply) => {
      await svc.markRead(db(req), authOf(req), req.body.thread, req.body.upToId);
      return reply.code(204).send();
    },
  );

  done();
};
