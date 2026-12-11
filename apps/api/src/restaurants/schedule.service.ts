import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { RestaurantsService } from './restaurants.service.js';

/** Her dakika çalışma saatlerine göre restoranları otomatik açar/kapatır. */
@Injectable()
export class ScheduleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduleService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly restaurants: RestaurantsService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;
    this.timer = setInterval(() => void this.tick(), 60_000);
    this.timer.unref();
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const changed = await this.restaurants.applySchedules();
      if (changed.length)
        this.logger.log(
          `Çalışma saatine göre ${changed.length} restoran açıldı/kapandı`,
        );
    } catch (e) {
      this.logger.warn(`Otomatik açma/kapama çalışmadı: ${String(e)}`);
    } finally {
      this.running = false;
    }
  }
}
