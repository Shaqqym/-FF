import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  PayloadTooLargeException,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  MenuImportCommitRequest,
  MenuImportCommitResponse,
  MenuImportDraft,
  MenuImportRecord,
} from '@uff/shared';
import type { Request } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminAuthGuard } from '../admin-auth.guard.js';
import {
  commitSchema,
  MenuImportService,
  textSchema,
  urlSchema,
} from './menu-import.service.js';

const MAX_HTML_BYTES = 20 * 1024 * 1024;

/** Kaydedilmiş sayfa: gövde ham HTML (Content-Type: text/html), JSON sınırına takılmaz. */
async function readHtmlBody(req: Request): Promise<string> {
  const type = String(req.headers['content-type'] ?? '');
  if (!type.startsWith('text/html') && !type.startsWith('text/plain'))
    throw new BadRequestException(
      'Kaydedilmiş sayfanın HTML dosyasını yükleyin',
    );
  if (Number(req.headers['content-length'] ?? 0) > MAX_HTML_BYTES)
    throw new PayloadTooLargeException('Dosya en fazla 20 MB olabilir');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_HTML_BYTES)
      throw new PayloadTooLargeException('Dosya en fazla 20 MB olabilir');
    chunks.push(chunk);
  }
  const html = Buffer.concat(chunks).toString('utf-8');
  if (!/<html|<script|<body/i.test(html))
    throw new BadRequestException('Bu dosya bir web sayfası (HTML) değil');
  return html;
}

/** Yönetim paneli: restoranın menüsünü içe aktarma (/api/admin/restaurants/:id/menu-import/...). */
@Controller('admin/restaurants/:id/menu-import')
@UseGuards(AdminAuthGuard)
export class MenuImportController {
  constructor(private readonly service: MenuImportService) {}

  @Get()
  async status(
    @Param('id') id: string,
  ): Promise<{ aiEnabled: boolean; history: MenuImportRecord[] }> {
    return {
      aiEnabled: this.service.aiEnabled(),
      history: await this.service.history(id),
    };
  }

  @Post('url')
  @HttpCode(200)
  fromUrl(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(urlSchema)) body: { url: string },
  ): Promise<MenuImportDraft> {
    return this.service.previewUrl(id, body.url);
  }

  @Post('html')
  @HttpCode(200)
  async fromHtml(
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<MenuImportDraft> {
    return this.service.previewHtml(id, await readHtmlBody(req));
  }

  @Post('text')
  @HttpCode(200)
  fromText(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(textSchema))
    body: { text: string; sourceUrl?: string | null },
  ): Promise<MenuImportDraft> {
    return this.service.previewText(id, body.text, body.sourceUrl ?? null);
  }

  @Post('commit')
  @HttpCode(200)
  async commit(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(commitSchema)) body: MenuImportCommitRequest,
  ): Promise<MenuImportCommitResponse> {
    return { record: await this.service.commit(id, body) };
  }
}
