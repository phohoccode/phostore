// TEST ONLY: a TLS external-I/O boundary on an internal Docker network. Never imported by runtime.
import https from 'node:https';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
const subject = '00000000-0000-4000-8000-000000000099';
const counts = {
  supplierPosts: 0,
  telegramMessages: 0,
  telegramDocuments: 0,
  updates: 0,
  deleteWebhook: 0,
  paymentWrites: 0,
  authLogins: 0,
  unexpected: 0,
  unexpectedRoutes: [],
};
let deliveries = 0,
  issued = false,
  webhook = false;
const user = { id: 101, is_bot: false, first_name: 'Fixture' },
  chat = { id: 101, type: 'private', first_name: 'Fixture' };
const start = {
  update_id: 90001,
  message: {
    message_id: 1,
    date: 1,
    chat,
    from: user,
    text: '/start',
    entities: [{ offset: 0, length: 6, type: 'bot_command' }],
  },
};
const callback = {
  update_id: 90002,
  callback_query: {
    id: 'isolated',
    from: user,
    chat_instance: 'isolated',
    data: 'support',
    message: { message_id: 1, date: 1, chat, text: 'Fixture' },
  },
};
const send = (res, status, data) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
};
https
  .createServer(
    { key: readFileSync('/scratch/tls.key'), cert: readFileSync('/scratch/tls.crt') },
    async (req, res) => {
      try {
        const chunks = [];
        for await (const b of req) chunks.push(b);
        const raw = Buffer.concat(chunks);
        const url = new URL(req.url, 'https://' + req.headers.host);
        if (req.headers.host === 'audit.supabase.co') {
          if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
            counts.authLogins++;
            return send(res, 200, {
              access_token: 'isolated-access-token-long-enough',
              refresh_token: 'isolated-refresh-token',
              expires_in: 3600,
              token_type: 'bearer',
              user: { id: subject },
            });
          }
          if (url.pathname === '/auth/v1/user') return send(res, 200, { id: subject });
        }
        if (
          req.headers.host === 'sumistore.me' &&
          url.pathname === '/api/partner/v1/orders' &&
          req.method === 'POST'
        ) {
          counts.supplierPosts++;
          const body = JSON.parse(raw);
          return send(res, 201, {
            success: true,
            code: 'ORDER_COMPLETED',
            order: {
              order_code: `ISOLATED_${body.partner_ref}`,
              partner_ref: body.partner_ref,
              status: 'completed',
              product: { product_id: body.product_id },
              quantity: body.quantity,
              unit_price: 10000,
              total_amount: 10000 * body.quantity,
              accounts: Array.from(
                { length: body.quantity },
                (_, i) => `isolated-${body.partner_ref}-${i}@example.invalid|ISOLATED_PASSWORD`,
              ),
            },
          });
        }
        if (req.headers.host === 'api.telegram.org') {
          const method = url.pathname.split('/').at(-1);
          if (method === 'getMe')
            return send(res, 200, {
              ok: true,
              result: { id: 12345, is_bot: true, first_name: 'Fixture', username: 'fixture_bot' },
            });
          if (method === 'getWebhookInfo')
            return send(res, 200, {
              ok: true,
              result: {
                url: webhook ? 'https://fixture.invalid/hook' : '',
                pending_update_count: 0,
              },
            });
          if (method === 'getUpdates') {
            counts.updates++;
            const first = !issued;
            issued = true;
            if (!first) await new Promise((r) => setTimeout(r, 1000));
            return send(res, 200, { ok: true, result: first ? [start, start, callback] : [] });
          }
          if (method === 'answerCallbackQuery') return send(res, 200, { ok: true, result: true });
          if (method === 'sendMessage' || method === 'editMessageText') {
            counts.telegramMessages++;
            deliveries++;
            return send(res, 200, {
              ok: true,
              result: { message_id: deliveries, date: 1, chat, text: 'Fixture' },
            });
          }
          if (method === 'sendDocument') {
            counts.telegramDocuments++;
            deliveries++;
            return send(res, 200, { ok: true, result: { message_id: deliveries, date: 1, chat } });
          }
          if (method === 'deleteWebhook') counts.deleteWebhook++;
        }
        counts.unexpected++;
        counts.unexpectedRoutes.push({
          method: req.method,
          path: url.pathname.replace(/^\/bot[^/]+/, '/telegram'),
          host: req.headers.host,
        });
        return send(res, 503, { error: 'TEST_TRANSPORT_UNEXPECTED' });
      } catch {
        send(res, 500, { error: 'TEST_TRANSPORT_FAILED' });
      }
    },
  )
  .listen(443, '0.0.0.0');
http
  .createServer((req, res) => {
    if (req.url === '/metrics') return send(res, 200, counts);
    if (req.url === '/webhook-on') {
      webhook = true;
      return send(res, 200, { ok: true });
    }
    if (req.url === '/webhook-off') {
      webhook = false;
      return send(res, 200, { ok: true });
    }
    send(res, 404, {});
  })
  .listen(8081, '0.0.0.0');
