import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Response } from 'express';
import fs from 'node:fs/promises';
import { CurrentUserId, JwtAuthGuard } from '../auth';
import { AudioStorage } from './audio-storage';
import { CreateMeetingDto, UpdateMeetingDto } from './dto';
import { MeetingsService, type MeetingDetails, type MeetingSummary } from './meetings.service';

const uuid = new ParseUUIDPipe();

@Controller('meetings')
@UseGuards(JwtAuthGuard)
export class MeetingsController {
  constructor(
    private readonly meetings: MeetingsService,
    private readonly storage: AudioStorage,
  ) {}

  /** Multipart: `audio` is the WAV file, `data` is JSON with the title, notes, bookmarks and transcript */
  @Post()
  @UseInterceptors(FileInterceptor('audio'))
  async create(
    @CurrentUserId() userId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('data') rawData: unknown,
  ): Promise<MeetingSummary> {
    if (!file) throw new BadRequestException('The audio file is missing');
    try {
      const data = await parseData(rawData);
      return await this.meetings.create(userId, data, file.filename);
    } catch (err) {
      await this.storage.remove(file.filename).catch(() => undefined);
      throw err;
    }
  }

  @Get()
  list(
    @CurrentUserId() userId: string,
    @Query('search') search?: string,
  ): Promise<MeetingSummary[]> {
    return this.meetings.list(userId, typeof search === 'string' ? search : undefined);
  }

  // The trash routes come before ":id" so "trash" is not taken for an id
  @Get('trash')
  listTrash(@CurrentUserId() userId: string): Promise<MeetingSummary[]> {
    return this.meetings.listTrash(userId);
  }

  @Delete('trash')
  @HttpCode(204)
  async emptyTrash(@CurrentUserId() userId: string): Promise<void> {
    await this.meetings.emptyTrash(userId);
  }

  @Get(':id')
  get(@CurrentUserId() userId: string, @Param('id', uuid) id: string): Promise<MeetingDetails> {
    return this.meetings.get(userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUserId() userId: string,
    @Param('id', uuid) id: string,
    @Body() body: UpdateMeetingDto,
  ): Promise<MeetingSummary> {
    return this.meetings.update(userId, id, body);
  }

  @Get(':id/audio')
  async audio(
    @CurrentUserId() userId: string,
    @Param('id', uuid) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.meetings.audioPath(userId, id);
    await fs.access(file);
    // sendFile answers "Range" requests, so the player can jump around
    res.type('audio/wav').sendFile(file);
  }

  @Delete(':id')
  @HttpCode(204)
  async moveToTrash(@CurrentUserId() userId: string, @Param('id', uuid) id: string): Promise<void> {
    await this.meetings.moveToTrash(userId, id);
  }

  @Post(':id/restore')
  @HttpCode(204)
  async restore(@CurrentUserId() userId: string, @Param('id', uuid) id: string): Promise<void> {
    await this.meetings.restore(userId, id);
  }

  @Delete(':id/permanent')
  @HttpCode(204)
  async deleteForever(
    @CurrentUserId() userId: string,
    @Param('id', uuid) id: string,
  ): Promise<void> {
    await this.meetings.deleteForever(userId, id);
  }
}

async function parseData(raw: unknown): Promise<CreateMeetingDto> {
  let json: unknown;
  try {
    json = JSON.parse(typeof raw === 'string' ? raw : '');
  } catch {
    throw new BadRequestException('"data" must be JSON');
  }
  const data = plainToInstance(CreateMeetingDto, json);
  const errors = await validate(data, { whitelist: true, forbidUnknownValues: true });
  if (errors.length) {
    throw new BadRequestException(`Invalid "data": ${errors.map((e) => e.property).join(', ')}`);
  }
  return data;
}
