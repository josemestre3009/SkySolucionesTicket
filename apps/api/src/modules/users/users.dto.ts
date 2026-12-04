import { Role } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { PERMISSION_VALUES, Permission } from '../../common/permissions';

export class CreateUserDto {
  @ApiProperty() @IsString() @MinLength(2) name!: string;
  @ApiProperty() @IsEmail() email!: string;
  @ApiProperty() @IsString() @MinLength(8) password!: string;
  @ApiProperty({ enum: Role }) @IsEnum(Role) role!: Role;
  @ApiPropertyOptional() @IsOptional() @IsString() phone?: string;
}
export class CreateApiClientDto {
  @ApiProperty() @IsString() @MinLength(2) name!: string;
  @ApiProperty({ enum: [Role.ADMIN, Role.ASSISTANT] }) @IsIn([Role.ADMIN, Role.ASSISTANT]) role!: Role;
}
export class SetActiveDto { @ApiProperty() @IsBoolean() active!: boolean; }
export class ResetPasswordDto { @ApiProperty() @IsString() @MinLength(8) newPassword!: string; }
export class UpdatePermissionsDto {
  @ApiProperty({ enum: PERMISSION_VALUES, isArray: true })
  @IsArray({ message: 'Los permisos deben enviarse como una lista.' })
  @ArrayUnique({ message: 'No se puede repetir un permiso.' })
  @IsIn(PERMISSION_VALUES, { each: true, message: 'Uno de los permisos no es válido.' })
  permissions!: Permission[];
}
