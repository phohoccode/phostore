import { Body, Controller, Inject, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';
import { decryptUtf8, fulfillmentKey, loadFulfillmentKeyring } from '@sumistore/security';
import { buildCustomerArtifact, attachmentDisposition } from '@sumistore/fulfillment';

@Controller('customer/orders')
@UseGuards(CustomerAuthGuard)
export class LegacyCustomerArtifactController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Post(':id/download')
  async download(
    @Param('id') code: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (
      body !== undefined &&
      body !== null &&
      (typeof body !== 'object' || Object.keys(body).length)
    )
      return reply
        .code(400)
        .send({ error: { code: 'CUSTOMER_DOWNLOAD_BODY_INVALID' }, requestId: request.id });
    if (
      (!this.runtime.orderAccess || !this.runtime.env) &&
      !this.runtime.customerDashboard?.download
    )
      throw new Error('LEGACY_RUNTIME_DISABLED');
    const customerId = await this.runtime.customerIdForSubject(this.identity.subject(request));
    const forceZip =
      new URL(request.url, 'http://legacy.invalid').searchParams.get('format') === 'zip';
    if (this.runtime.customerDashboard?.download) {
      const artifact = await this.runtime.customerDashboard.download(customerId, code, {
        forceZip,
      });
      if (!artifact)
        return reply
          .code(404)
          .send({ error: { code: 'CUSTOMER_ORDER_NOT_FOUND' }, requestId: request.id });
      return reply
        .type(artifact.contentType)
        .header('content-disposition', attachmentDisposition(artifact.filename))
        .send(Buffer.from(artifact.content));
    }
    const { keyring } = loadFulfillmentKeyring(this.runtime.env!);
    const artifact = await this.runtime.orderAccess!.downloadForCustomer(
      customerId,
      code,
      (order, fulfillment) => {
        const raw = decryptUtf8(
          {
            ciphertext: Buffer.from(fulfillment.ciphertext as Buffer).toString('base64'),
            nonce: Buffer.from(fulfillment.nonce as Buffer).toString('base64'),
            authTag: Buffer.from(fulfillment.auth_tag as Buffer).toString('base64'),
            keyVersion: String(fulfillment.key_version),
          },
          fulfillmentKey(keyring, String(fulfillment.key_version)),
          `${String(order.id)}:${String(order.owner_telegram_snapshot)}`,
        );
        const payload = JSON.parse(raw);
        return buildCustomerArtifact(order as never, payload, forceZip);
      },
    );
    return reply
      .type(artifact.mimeType)
      .header('content-disposition', attachmentDisposition(artifact.filename))
      .send(Buffer.from(artifact.content));
  }
}
