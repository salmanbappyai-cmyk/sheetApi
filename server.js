/**
 * server.js
 * ─────────────────────────────────────────────────────────────
 * Entry point.  Loads env-vars, builds the Fastify instance,
 * registers plugins + routes, and starts listening.
 * ─────────────────────────────────────────────────────────────
 */

import 'dotenv/config';
import Fastify from 'fastify';
import routes  from './src/routes.js';

// ── Build the server ──────────────────────────────────────────

const fastify = Fastify({
  logger: {
    transport: {
      target: 'pino-pretty',        // human-readable logs in dev
      options: { colorize: true },
    },
  },
});

// ── Plugins ───────────────────────────────────────────────────

// Sensible defaults: proper error shapes, 404 handler, etc.
await fastify.register(import('@fastify/sensible').then((m) => m.default ?? m));

// ── Routes ────────────────────────────────────────────────────

await fastify.register(routes);

// ── Global error handler ──────────────────────────────────────

fastify.setErrorHandler((err, _request, reply) => {
  const statusCode = err.statusCode ?? 500;
  fastify.log.error(err);
  reply.code(statusCode).send({
    success:    false,
    statusCode,
    error:      err.message ?? 'Internal Server Error',
  });
});

fastify.setNotFoundHandler((_request, reply) => {
  reply.code(404).send({ success: false, error: 'Route not found.' });
});

// ── Start ─────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST           || '0.0.0.0';

try {
  await fastify.listen({ port: PORT, host: HOST });
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
