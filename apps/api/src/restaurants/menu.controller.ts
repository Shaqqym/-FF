import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { MenuCategoryInput, MenuItemInput } from '@uff/shared';
import type { RestaurantAuth } from '../auth/auth.service.js';
import {
  assertOwnRestaurant,
  CurrentRestaurant,
  RestaurantAuthGuard,
} from '../auth/restaurant-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { MenuService } from './menu.service.js';
import { RestaurantsService } from './restaurants.service.js';
import {
  menuCategorySchema,
  menuCategoryUpdateSchema,
  menuItemSchema,
  menuItemUpdateSchema,
} from './restaurants.schemas.js';

/** Restoran paneli menü yönetimi: her restoran yalnızca kendi menüsünü görür ve değiştirir. */
@Controller()
@UseGuards(RestaurantAuthGuard)
export class MenuController {
  constructor(
    private readonly menu: MenuService,
    private readonly restaurants: RestaurantsService,
  ) {}

  @Get('restaurants/:id/menu')
  async get(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    assertOwnRestaurant(auth, id);
    await this.restaurants.ensureExists(id);
    return this.menu.getMenu(id);
  }

  @Post('restaurants/:id/menu/categories')
  async createCategory(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(menuCategorySchema)) body: MenuCategoryInput,
  ) {
    assertOwnRestaurant(auth, id);
    await this.restaurants.ensureExists(id);
    return this.menu.createCategory(id, body);
  }

  @Patch('menu/categories/:id')
  updateCategory(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(menuCategoryUpdateSchema))
    body: Partial<MenuCategoryInput>,
  ) {
    return this.menu.updateCategory(auth.restaurantId, id, body);
  }

  @Delete('menu/categories/:id')
  deleteCategory(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    return this.menu.deleteCategory(auth.restaurantId, id);
  }

  @Post('restaurants/:id/menu/items')
  async createItem(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(menuItemSchema)) body: MenuItemInput,
  ) {
    assertOwnRestaurant(auth, id);
    await this.restaurants.ensureExists(id);
    return this.menu.createItem(id, body);
  }

  @Patch('menu/items/:id')
  updateItem(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(menuItemUpdateSchema))
    body: Partial<MenuItemInput>,
  ) {
    return this.menu.updateItem(auth.restaurantId, id, body);
  }

  @Delete('menu/items/:id')
  deleteItem(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    return this.menu.deleteItem(auth.restaurantId, id);
  }
}
