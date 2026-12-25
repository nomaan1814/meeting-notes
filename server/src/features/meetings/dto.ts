import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class TranscriptLineDto {
  @IsInt()
  @Min(0)
  sequence: number;

  @IsIn(['mic', 'system'])
  track: 'mic' | 'system'; // uploads from the app never use 'mixed'

  @IsNumber()
  @Min(0)
  startSeconds: number;

  @IsString()
  @MaxLength(20000)
  text: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  error?: string;
}

/** The "data" part of an upload */
export class CreateMeetingDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsString()
  @MaxLength(100000)
  notes: string;

  @IsArray()
  @ArrayMaxSize(1000)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(1000000, { each: true })
  bookmarks: number[];

  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => TranscriptLineDto)
  transcript: TranscriptLineDto[];

  /** When the meeting was recorded. Lets old meetings keep their date when imported. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  createdAt?: string;
}

export class UpdateMeetingDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  notes?: string;
}
