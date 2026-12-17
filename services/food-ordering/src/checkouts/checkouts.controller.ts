import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExcludeEndpoint,
  ApiHeader,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CurrentUser,
  JwtGuard,
  Role,
  Roles,
  RolesGuard,
} from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { ObjectIdPipe } from '../common/object-id.pipe.js';
import {
  InvalidWebhookError,
  PAYMENT_PROVIDER,
} from '../payments/payment-provider.js';
import type { PaymentProvider } from '../payments/payment-provider.js';
import { CheckoutsService } from './checkouts.service.js';
import { CreateCheckoutDto } from './dto/checkouts.dto.js';

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,100}$/;

@ApiTags('checkouts')
@ApiBearerAuth()
@Controller('checkouts')
@UseGuards(JwtGuard, RolesGuard)
export class CheckoutsController {
  constructor(private readonly checkouts: CheckoutsService) {}

  @Post()
  @Roles(Role.STUDENT)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'A new random value (e.g. a UUID) per cart the student pays for. ' +
      'Resend the same one when retrying, so the cart is never paid twice.',
  })
  start(
    @Body() dto: CreateCheckoutDto,
    @Headers('idempotency-key') key: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!key || !IDEMPOTENCY_KEY.test(key)) {
      throw new BadRequestException(
        'Idempotency-Key header is required: 8-100 letters, digits, - or _',
      );
    }
    return this.checkouts.start(user, dto, key);
  }

  @Get(':checkoutId')
  @Roles(Role.STUDENT)
  get(
    @Param('checkoutId', ObjectIdPipe) checkoutId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.checkouts.getForStudent(checkoutId, user);
  }
}

/**
 * Called by the payment provider, not by users: it has no JWT and is
 * trusted only through the provider's signature.
 */
@Controller('payments')
export class PaymentWebhookController {
  constructor(
    private readonly checkouts: CheckoutsService,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async webhook(@Req() request: RawBodyRequest<Request>) {
    if (!request.rawBody) {
      throw new BadRequestException('Expected a JSON body');
    }
    let event;
    try {
      event = this.payments.parseWebhook(request.rawBody, request.headers);
    } catch (error) {
      if (error instanceof InvalidWebhookError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    await this.checkouts.settleByReference(event.reference, event.outcome);
    return { received: true };
  }
}
