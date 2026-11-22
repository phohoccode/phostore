import { BadRequestException, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

/** Framework-level shape guard; domain schemas remain explicit per endpoint. */
export class HttpShapeValidationPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata) {
    if (
      ['query', 'body', 'param'].includes(metadata.type) &&
      value !== undefined &&
      (!value || typeof value !== 'object' || Array.isArray(value))
    )
      throw new BadRequestException();
    return value;
  }
}

export class ZodValidationPipe implements PipeTransform {
  constructor(
    private readonly schema: ZodType,
    private readonly errorCode = 'INVALID_REQUEST',
  ) {}
  transform(value: unknown) {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new BadRequestException(this.errorCode);
    return result.data;
  }
}
