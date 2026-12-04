import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentPrincipal } from '../../common/current-principal.decorator';
import { Principal } from '../../common/principal';
import { PERMISSIONS } from '../../common/permissions';
import { RequirePermissions } from '../../common/permissions.decorator';
import { CreateApiClientDto, CreateUserDto, ResetPasswordDto, SetActiveDto, UpdatePermissionsDto } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('users') @ApiSecurity('agent-key') @Controller()
export class UsersController {
  constructor(private service: UsersService) {}
  @RequirePermissions(PERMISSIONS.USERS_MANAGE) @Get('users') list(@CurrentPrincipal() p: Principal) { return this.service.list(p); }
  @RequirePermissions(PERMISSIONS.TECHNICIANS_VIEW) @Get('technicians') technicians() { return this.service.technicians(); }
  @RequirePermissions(PERMISSIONS.USERS_MANAGE) @Post('users') create(@Body() dto: CreateUserDto, @CurrentPrincipal() p: Principal) { return this.service.create(dto, p); }
  @RequirePermissions(PERMISSIONS.USERS_MANAGE) @Patch('users/:id/active') userActive(@Param('id') id: string, @Body() dto: SetActiveDto, @CurrentPrincipal() p: Principal) { return this.service.setUserActive(id, dto.active, p); }
  @RequirePermissions(PERMISSIONS.USERS_MANAGE) @Patch('users/:id/password') userPassword(@Param('id') id: string, @Body() dto: ResetPasswordDto, @CurrentPrincipal() p: Principal) { return this.service.resetPassword(id, dto, p); }
  @RequirePermissions(PERMISSIONS.USERS_MANAGE) @Patch('users/:id/permissions') userPermissions(@Param('id') id: string, @Body() dto: UpdatePermissionsDto, @CurrentPrincipal() p: Principal) { return this.service.updatePermissions(id, dto, p); }
  @RequirePermissions(PERMISSIONS.USERS_MANAGE) @Delete('users/:id') deleteUser(@Param('id') id: string, @CurrentPrincipal() p: Principal) { return this.service.deleteUser(id, p); }
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE) @Get('api-clients') agents() { return this.service.agents(); }
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE) @Post('api-clients') createAgent(@Body() dto: CreateApiClientDto, @CurrentPrincipal() p: Principal) { return this.service.createAgent(dto, p); }
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE) @Patch('api-clients/:id/active') active(@Param('id') id: string, @Body() dto: SetActiveDto) { return this.service.setAgentActive(id, dto.active); }
}
