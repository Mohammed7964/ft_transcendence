import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const LEAD_STATUSES = ['New', 'Contacted', 'Interested', 'Visit Scheduled', 'Closed', 'Lost'];
const MAX_IMPORT = 500;

const statusMessage = 'Status must be one of: ' + LEAD_STATUSES.join(', ');

function cleanText({ value }: { value: any }) {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    return value;
  }
  const text = String(value).trim();
  if (text === '') {
    return undefined;
  }
  return text;
}

function cleanRequired({ value }: { value: any }) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return value;
  }
  return String(value).trim();
}

function cleanNumber({ value }: { value: any }) {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string') {
    return value;
  }

  let text = value.replace(/[\s  ]/g, '');
  if (text === '') {
    return undefined;
  }

  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) {
    text = text.replace(/,/g, '');
  }
  else if (/^\d+,\d{1,2}$/.test(text)) {
    text = text.replace(',', '.');
  }
  return Number(text);
}

function cleanPhone({ value }: { value: any }) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return value;
  }

  let phone = String(value).trim().replace(/[\s.\-()]/g, '');

  if (phone.startsWith('00')) {
    phone = '+' + phone.slice(2);
  } else if (/^0\d{9}$/.test(phone)) {
    phone = '+212' + phone.slice(1);
  } else if (/^212\d{9}$/.test(phone)) {
    phone = '+' + phone;
  } else if (/^[5-7]\d{8}$/.test(phone)) {
    phone = '+212' + phone;
  }
  return phone;
}

export class CreateLeadDto {
  @Transform(cleanRequired)
  @MaxLength(255, { message: 'Name is too long (max 255)' })
  @IsString({ message: 'Name is required' })
  @IsNotEmpty({ message: 'Name is required' })
  name: string;

  @Transform(cleanPhone)
  @Matches(/^\+\d{8,15}$/, { message: 'Phone must be a valid number, like 0612345678 or +212612345678' })
  @IsString({ message: 'Phone is required' })
  @IsNotEmpty({ message: 'Phone is required' })
  phone: string;

  @Transform(cleanText)
  @IsOptional()
  @MaxLength(255, { message: 'Email is too long (max 255)' })
  @IsEmail({}, { message: 'Invalid email' })
  email?: string;

  @Transform(cleanText)
  @IsOptional()
  @MaxLength(100, { message: 'City is too long (max 100)' })
  @IsString({ message: 'City must be text' })
  city?: string;

  @Transform(cleanNumber)
  @IsOptional()
  @Max(999999999999, { message: 'Budget is too large' })
  @Min(0, { message: 'Budget must be a positive number' })
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'Budget must be a number' })
  budget?: number;

  @Transform(cleanNumber)
  @IsOptional()
  @Max(100, { message: 'Bedrooms must be 100 or less' })
  @Min(0, { message: 'Bedrooms must be a positive number' })
  @IsInt({ message: 'Bedrooms must be a whole number' })
  bedrooms?: number;

  @Transform(cleanText)
  @IsOptional()
  @IsIn(LEAD_STATUSES, { message: statusMessage })
  status?: string;

  @Transform(cleanText)
  @IsOptional()
  @MaxLength(2000, { message: 'Notes are too long (max 2000)' })
  @IsString({ message: 'Notes must be text' })
  notes?: string;
}

export class UpdateLeadStatusDto {
  @IsIn(LEAD_STATUSES, { message: statusMessage })
  status: string;
}

export class ExportLeadsQueryDto {
  @IsIn(['csv', 'json'], { message: 'Format must be csv or json' })
  format: string;
}

export class ImportLeadsDto {
  @IsArray({ message: 'No leads to import' })
  @ArrayMinSize(1, { message: 'No leads to import' })
  @ArrayMaxSize(MAX_IMPORT, { message: `You can import at most ${MAX_IMPORT} leads at once` })
  leads: any[];
}
