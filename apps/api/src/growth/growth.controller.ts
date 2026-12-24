import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  LAUNCH_CITY,
  type AssistantRequest,
  type CampaignInput,
  type GameMoveRequest,
  type ReviewInput,
  type SurprisePackageInput,
} from '@uff/shared';
import type { CustomerAuth, RestaurantAuth } from '../auth/auth.service.js';
import {
  CurrentCustomer,
  CustomerAuthGuard,
} from '../auth/customer-auth.guard.js';
import {
  assertOwnRestaurant,
  CurrentRestaurant,
  RestaurantAuthGuard,
} from '../auth/restaurant-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RestaurantsService } from '../restaurants/restaurants.service.js';
import { AssistantService } from './assistant.service.js';
import { CustomerGrowthService } from './customer-growth.service.js';
import { RestaurantGrowthService } from './restaurant-growth.service.js';
import {
  assistantSchema,
  campaignSchema,
  campaignUpdateSchema,
  guessSchema,
  moveSchema,
  packageSchema,
  replySchema,
  reviewSchema,
} from './schemas.js';

/** Müşteri: ÜFFpara puanları, bulmaca, değerlendirme */
@Controller('me')
@UseGuards(CustomerAuthGuard)
export class CustomerGrowthController {
  constructor(private readonly growth: CustomerGrowthService) {}

  // /me/wallet eski uygulamalar için kalır; yeni uygulama /me/points kullanır
  @Get(['points', 'wallet'])
  points(@CurrentCustomer() c: CustomerAuth) {
    return this.growth.points(c.userId);
  }

  @Get('orders/:id/game')
  game(@CurrentCustomer() c: CustomerAuth, @Param('id') id: string) {
    return this.growth.game(id, c.userId);
  }

  @Post('orders/:id/game/start')
  @HttpCode(200)
  start(
    @CurrentCustomer() c: CustomerAuth,
    @Param('id') id: string,
    @Body() body: { random?: unknown } | undefined,
  ) {
    return this.growth.startGame(id, c.userId, body?.random === true);
  }

  @Post('orders/:id/game/move')
  @HttpCode(200)
  move(
    @CurrentCustomer() c: CustomerAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moveSchema)) body: GameMoveRequest,
  ) {
    return this.growth.move(id, c.userId, body);
  }

  @Post('orders/:id/game/guess')
  @HttpCode(200)
  guess(
    @CurrentCustomer() c: CustomerAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(guessSchema)) body: { guess: string },
  ) {
    return this.growth.guess(id, c.userId, body.guess);
  }

  @Get('orders/:id/review')
  myReview(@CurrentCustomer() c: CustomerAuth, @Param('id') id: string) {
    return this.growth.myReview(id, c.userId).then((r) => r ?? {});
  }

  @Post('orders/:id/review')
  @HttpCode(200)
  review(
    @CurrentCustomer() c: CustomerAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewSchema)) body: ReviewInput,
  ) {
    return this.growth.review(id, c.userId, body);
  }
}

/** Müşteri uygulaması için açık listeler */
@Controller()
export class PublicGrowthController {
  constructor(
    private readonly growth: RestaurantGrowthService,
    private readonly restaurants: RestaurantsService,
  ) {}

  @Get('campaigns')
  campaigns(@Query('city') city?: string) {
    return this.growth.liveCampaigns(city ?? LAUNCH_CITY.slug);
  }

  @Get('surprise-packages')
  packages(@Query('city') city?: string) {
    return this.growth.livePackages(city ?? LAUNCH_CITY.slug);
  }

  @Get('restaurants/:id/reviews')
  async reviews(@Param('id') id: string) {
    await this.restaurants.ensureExists(id);
    return this.growth.reviews(id, false);
  }
}

/** Restoran paneli: yorumlar, kampanyalar, sürpriz paketler, asistan */
@Controller()
@UseGuards(RestaurantAuthGuard)
export class PanelGrowthController {
  constructor(
    private readonly growth: RestaurantGrowthService,
    private readonly assistant: AssistantService,
  ) {}

  @Get('restaurants/:id/panel/reviews')
  reviews(@CurrentRestaurant() auth: RestaurantAuth, @Param('id') id: string) {
    assertOwnRestaurant(auth, id);
    return this.growth.reviews(id, true);
  }

  @Post('reviews/:id/reply')
  @HttpCode(200)
  reply(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(replySchema)) body: { reply: string },
  ) {
    return this.growth.reply(auth.restaurantId, id, body.reply);
  }

  @Delete('reviews/:id/reply')
  removeReply(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    return this.growth.reply(auth.restaurantId, id, null);
  }

  @Get('restaurants/:id/campaigns')
  campaigns(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    assertOwnRestaurant(auth, id);
    return this.growth.campaigns(id);
  }

  @Post('restaurants/:id/campaigns')
  createCampaign(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(campaignSchema)) body: CampaignInput,
  ) {
    assertOwnRestaurant(auth, id);
    return this.growth.createCampaign(id, body);
  }

  @Patch('campaigns/:id')
  updateCampaign(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(campaignUpdateSchema))
    body: Partial<CampaignInput>,
  ) {
    return this.growth.updateCampaign(auth.restaurantId, id, body);
  }

  @Delete('campaigns/:id')
  deleteCampaign(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    return this.growth.deleteCampaign(auth.restaurantId, id);
  }

  @Get('restaurants/:id/surprise-packages')
  packages(@CurrentRestaurant() auth: RestaurantAuth, @Param('id') id: string) {
    assertOwnRestaurant(auth, id);
    return this.growth.packages(id);
  }

  @Post('restaurants/:id/surprise-packages')
  createPackage(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(packageSchema)) body: SurprisePackageInput,
  ) {
    assertOwnRestaurant(auth, id);
    return this.growth.createPackage(id, body);
  }

  @Post('surprise-packages/:id/cancel')
  @HttpCode(200)
  cancelPackage(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    return this.growth.cancelPackage(auth.restaurantId, id);
  }

  @Get('restaurants/:id/assistant')
  assistantStatus(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    assertOwnRestaurant(auth, id);
    return this.assistant.status();
  }

  @Post('restaurants/:id/assistant')
  @HttpCode(200)
  chat(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assistantSchema)) body: AssistantRequest,
  ) {
    assertOwnRestaurant(auth, id);
    return this.assistant.chat(id, body);
  }
}
