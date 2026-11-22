import { Controller, Get, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';

@Controller('payment')
export class PaymentRedirectController {
  @Get('success') success(@Res() reply: FastifyReply) {
    return reply
      .type('text/plain; charset=utf-8')
      .send('Bạn đã quay lại cửa hàng. Hãy mở Bot để kiểm tra trạng thái đơn hàng.');
  }
  @Get('cancel') cancel(@Res() reply: FastifyReply) {
    return reply
      .type('text/plain; charset=utf-8')
      .send(
        'Thanh toán chưa được xác nhận. Hãy kiểm tra trạng thái đơn trong Bot trước khi thanh toán lại.',
      );
  }
}
