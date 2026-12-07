import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '../../common/permissions';
import { RequirePermissions } from '../../common/permissions.decorator';
import { UpdateWispHubSettingsDto, WispHubLookupDto } from './wisphub.dto';
import { WispHubService } from './wisphub.service';

@ApiTags('integrations') @ApiSecurity('agent-key') @Controller('integrations/wisphub')
export class WispHubController {
  constructor(private service: WispHubService) {}
  @RequirePermissions(PERMISSIONS.WISPHUB_VIEW) @Get('status') status() { return this.service.status(); }
  @RequirePermissions(PERMISSIONS.WISPHUB_MANAGE) @Get('settings') settings() { return this.service.publicSettings(); }
  @RequirePermissions(PERMISSIONS.WISPHUB_MANAGE) @Patch('settings') update(@Body() dto: UpdateWispHubSettingsDto) { return this.service.update(dto); }
  @RequirePermissions(PERMISSIONS.WISPHUB_MANAGE) @Post('test') test() { return this.service.test(); }
  @RequirePermissions(PERMISSIONS.WISPHUB_VIEW) @Post('lookup') lookup(@Body() dto: WispHubLookupDto) { return this.service.lookupByIp(dto.ip); }
  @RequirePermissions(PERMISSIONS.WISPHUB_VIEW) @Get('installations') installations() { return this.service.installations(); }
  @RequirePermissions(PERMISSIONS.WISPHUB_MANAGE) @Post('sync-ticket-locations') syncTicketLocations() { return this.service.syncTicketLocations(); }
}
