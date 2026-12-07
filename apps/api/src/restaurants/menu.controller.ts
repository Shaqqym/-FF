import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type { MenuCategoryInput, MenuItemInput } from '@uff/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { MenuService } from './menu.service.js';
import { RestaurantsService } from './restaurants.service.js';
import {
  menuCategorySchema,
  menuCategoryUpdateSchema,
  menuItemSchema,
  menuItemUpdateSchema,
} from './restaurants.schemas.js';

// Not: kimlik doğrulama henüz yok. Giriş adımında yalnızca restoranın
// kendi personeli menüsünü değiştirebilecek.
@Controller()
export class MenuController {
  constructor(
    private readonly menu: MenuService,
    private readonly restaurants: RestaurantsService,
  ) {}

  @Get('restaurants/:id/menu')
  async get(@Param('id') id: string) {
    await this.restaurants.ensureExists(id);
    return this.menu.getMenu(id);
  }

  @Post('restaurants/:id/menu/categories')
  async createCategory(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(menuCategorySchema)) body: MenuCategoryInput,
  ) {
    await this.restaurants.ensureExists(id);
    return this.menu.createCategory(id, body);
  }

  @Patch('menu/categories/:id')
  updateCategory(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(menuCategoryUpdateSchema))
    body: Partial<MenuCategoryInput>,
  ) {
    return this.menu.updateCategory(id, body);
  }

  @Delete('menu/categories/:id')
  deleteCategory(@Param('id') id: string) {
    return this.menu.deleteCategory(id);
  }

  @Post('restaurants/:id/menu/items')
  async createItem(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(menuItemSchema)) body: MenuItemInput,
  ) {
    await this.restaurants.ensureExists(id);
    return this.menu.createItem(id, body);
  }

  @Patch('menu/items/:id')
  updateItem(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(menuItemUpdateSchema))
    body: Partial<MenuItemInput>,
  ) {
    return this.menu.updateItem(id, body);
  }

  @Delete('menu/items/:id')
  deleteItem(@Param('id') id: string) {
    return this.menu.deleteItem(id);
  }
}
