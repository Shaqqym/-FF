import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { SocketEvents, type OrderDto, type OrderStatus } from '@uff/shared';
import type { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service.js';

/**
 * Canlı sipariş bildirimleri. Restoran paneli oturum token'ıyla kendi
 * restoranının odasına, müşteri siparişinin odasına katılır.
 */
@WebSocketGateway({ namespace: '/orders', cors: { origin: '*' } })
export class OrdersGateway {
  @WebSocketServer()
  server!: Server;

  constructor(private readonly auth: AuthService) {}

  /** Gövde: { token } (panel oturumu). Restoran token'dan bulunur. */
  @SubscribeMessage('join:restaurant')
  async joinRestaurant(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { token?: string } | undefined,
  ) {
    const auth = await this.auth.verify(body?.token);
    if (!auth) return { error: 'Oturum geçersiz' };
    void client.join(`restaurant:${auth.restaurantId}`);
    return { joined: auth.restaurantId };
  }

  @SubscribeMessage('join:order')
  joinOrder(@ConnectedSocket() client: Socket, @MessageBody() orderId: string) {
    void client.join(`order:${orderId}`);
    return { joined: orderId };
  }

  /** Yeni sipariş restoran paneline düşer. */
  emitOrderCreated(order: OrderDto) {
    this.server
      .to(`restaurant:${order.restaurant.id}`)
      .emit(SocketEvents.ORDER_CREATED, order);
  }

  emitStatusChanged(
    orderId: string,
    restaurantId: string,
    status: OrderStatus,
  ) {
    this.server
      .to([`order:${orderId}`, `restaurant:${restaurantId}`])
      .emit(SocketEvents.ORDER_STATUS_CHANGED, { orderId, status });
  }
}
