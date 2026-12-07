import { TicketStatus } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEmail, IsEnum, IsObject, IsOptional, IsString, IsUUID, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTicketDto {
  @ApiProperty() @IsString() @MinLength(2) title!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiProperty() @IsUUID() customerId!: string;
  @ApiProperty() @IsUUID() categoryId!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() assignedToId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() scheduledAt?: string;
  @ApiPropertyOptional({ type: Object }) @IsOptional() @IsObject() customFields?: Record<string, unknown>;
}
export class AssignTicketDto { @ApiProperty() @IsUUID() technicianId!: string; }
class UpdateTicketCustomerDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() phone?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @ValidateIf((_, value) => value !== null) @IsEmail() email?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() document?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() address?: string;
}
export class UpdateTicketDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() scheduledAt?: string;
  @ApiPropertyOptional({ type: Object }) @IsOptional() @IsObject() customFields?: Record<string, unknown>;
  @ApiPropertyOptional({ type: UpdateTicketCustomerDto }) @IsOptional() @ValidateNested() @Type(() => UpdateTicketCustomerDto) customer?: UpdateTicketCustomerDto;
}
export class ChangeStatusDto {
  @ApiProperty({ enum: TicketStatus }) @IsEnum(TicketStatus) status!: TicketStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID() pendingReasonId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(3) note?: string;
}
export class AddNoteDto { @ApiProperty() @IsString() @MinLength(1) body!: string; }
