import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  JwtGuard,
  Role,
  Roles,
  RolesGuard,
} from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { ObjectIdPipe } from '../common/object-id.pipe.js';
import { ChangeOrderStatusDto, ShopOrdersQueryDto } from './dto/orders.dto.js';
import { OrdersService } from './orders.service.js';

@ApiTags('orders')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtGuard, RolesGuard)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get('orders/mine')
  @Roles(Role.STUDENT)
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.orders.listMine(user);
  }

  @Get('orders/:orderId')
  getOrder(
    @Param('orderId', ObjectIdPipe) orderId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.orders.getForUser(orderId, user);
  }

  @Sse('orders/:orderId/events')
  @ApiOperation({
    summary: 'Live status updates (Server-Sent Events)',
    description:
      'Send the Bearer token in the Authorization header, so read it with ' +
      'fetch() rather than EventSource. Emits `status` events; ends after ' +
      'collected or rejected.',
  })
  events(
    @Param('orderId', ObjectIdPipe) orderId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.orders.stream(orderId, user);
  }

  @Patch('orders/:orderId/status')
  @Roles(Role.RESTAURANT_STAFF, Role.ADMIN)
  changeStatus(
    @Param('orderId', ObjectIdPipe) orderId: string,
    @Body() dto: ChangeOrderStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.orders.changeStatus(orderId, dto.status, dto.reason, user);
  }

  @Get('shops/:shopId/orders')
  @Roles(Role.RESTAURANT_STAFF, Role.ADMIN)
  listForShop(
    @Param('shopId', ObjectIdPipe) shopId: string,
    @Query() query: ShopOrdersQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.orders.listForShop(shopId, user, query.status);
  }
}
