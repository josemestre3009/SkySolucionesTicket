import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentPrincipal } from '../../common/current-principal.decorator';
import { Principal } from '../../common/principal';
import { PERMISSIONS } from '../../common/permissions';
import { RequirePermissions } from '../../common/permissions.decorator';
import { AssignDailyTicketsDto, CreateDailyTeamDto, ExecuteDailyTicketDto, UpdateDailyTeamDto, UpdateDailyTicketOutcomeDto } from './daily-teams.dto';
import { DailyTeamsService } from './daily-teams.service';

@ApiTags('daily-planning') @ApiSecurity('agent-key') @Controller()
export class DailyTeamsController {
  constructor(private service: DailyTeamsService) {}
  @RequirePermissions(PERMISSIONS.DAILY_PLANNING_VIEW)
  @Get('daily-planning') planning(@Query('date') date: string, @CurrentPrincipal() p: Principal) { return this.service.planning(date, p); }
  @RequirePermissions(PERMISSIONS.DAILY_TEAMS_MANAGE) @Post('daily-teams') create(@Body() dto: CreateDailyTeamDto, @CurrentPrincipal() p: Principal) { return this.service.create(dto, p); }
  @RequirePermissions(PERMISSIONS.DAILY_TEAMS_MANAGE) @Patch('daily-teams/:id') update(@Param('id') id: string, @Body() dto: UpdateDailyTeamDto, @CurrentPrincipal() p: Principal) { return this.service.update(id, dto, p); }
  @RequirePermissions(PERMISSIONS.DAILY_TEAMS_MANAGE) @Post('daily-teams/:id/tickets') assign(@Param('id') id: string, @Body() dto: AssignDailyTicketsDto, @CurrentPrincipal() p: Principal) { return this.service.assign(id, dto, p); }
  @RequirePermissions(PERMISSIONS.DAILY_TICKETS_EXECUTE) @Post('daily-teams/:id/tickets/:ticketId/start') start(@Param('id') id: string, @Param('ticketId') ticketId: string, @Body() dto: ExecuteDailyTicketDto = {}, @CurrentPrincipal() p: Principal) { return this.service.start(id, ticketId, p, dto); }
  @RequirePermissions(PERMISSIONS.DAILY_TICKETS_EXECUTE) @Patch('daily-teams/:id/tickets/:ticketId/outcome') outcome(@Param('id') id: string, @Param('ticketId') ticketId: string, @Body() dto: UpdateDailyTicketOutcomeDto, @CurrentPrincipal() p: Principal) { return this.service.updateOutcome(id, ticketId, dto, p); }
  @RequirePermissions(PERMISSIONS.DAILY_TEAMS_MANAGE) @Delete('daily-teams/:id/tickets/:ticketId') unassign(@Param('id') id: string, @Param('ticketId') ticketId: string, @CurrentPrincipal() p: Principal) { return this.service.unassign(id, ticketId, p); }
  @RequirePermissions(PERMISSIONS.DAILY_TEAMS_MANAGE) @Delete('daily-teams/:id') remove(@Param('id') id: string, @CurrentPrincipal() p: Principal) { return this.service.remove(id, p); }
}
