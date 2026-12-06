import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { SocketEvents, type OrderDto, type OrderStatus } from '@uff/shared';
import type { Server, Socket } from 'socket.io';

/**
 * Canlı sipariş bildirimleri. Restoran paneli kendi odasına, müşteri
 * siparişinin odasına katılır. Kimlik doğrulama henüz yok (iskelet).
 */
@WebSocketGateway({ namespace: '/orders', cors: { origin: '*' } })
export class OrdersGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('join:restaurant')
  joinRestaurant(
    @ConnectedSocket() client: Socket,
    @MessageBody() restaurantId: string,
  ) {
    void client.join(`restaurant:${restaurantId}`);
    return { joined: restaurantId };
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
