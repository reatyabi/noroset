import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ParseDto } from '../common/parse-dto.pipe';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { BusinessService } from './business.service';
import {
  parseAddBusinessMemberDto,
  parseAddWorkspaceMemberDto,
  parseCreateBusinessDto,
  parseCreateWorkspaceDto,
  parseUpdateBusinessDto,
  parseUpdateBusinessMemberDto,
  parseUpdateWorkspaceDto,
  parseUpdateWorkspaceMemberDto,
  type AddBusinessMemberDto,
  type AddWorkspaceMemberDto,
  type CreateBusinessDto,
  type CreateWorkspaceDto,
  type UpdateBusinessDto,
  type UpdateBusinessMemberDto,
  type UpdateWorkspaceDto,
  type UpdateWorkspaceMemberDto,
} from './business.dto';

@Controller('businesses')
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body(ParseDto(parseCreateBusinessDto)) body: CreateBusinessDto) {
    return this.businessService.createBusiness(user.userId, body);
  }

  @Get()
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.businessService.listMyBusinesses(user.userId);
  }

  @Get(':businessId')
  get(@CurrentUser() user: AuthenticatedUser, @Param('businessId') businessId: string) {
    return this.businessService.getBusiness(businessId, user.userId);
  }

  @Patch(':businessId')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Body(ParseDto(parseUpdateBusinessDto)) body: UpdateBusinessDto,
  ) {
    return this.businessService.updateBusiness(businessId, user.userId, body);
  }

  @Get(':businessId/members')
  listMembers(@CurrentUser() user: AuthenticatedUser, @Param('businessId') businessId: string) {
    return this.businessService.listMembers(businessId, user.userId);
  }

  @Post(':businessId/members')
  addMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Body(ParseDto(parseAddBusinessMemberDto)) body: AddBusinessMemberDto,
  ) {
    return this.businessService.addMember(businessId, user.userId, body);
  }

  @Patch(':businessId/members/:businessMemberId')
  updateMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('businessMemberId') businessMemberId: string,
    @Body(ParseDto(parseUpdateBusinessMemberDto)) body: UpdateBusinessMemberDto,
  ) {
    return this.businessService.updateMember(businessId, user.userId, businessMemberId, body);
  }

  @Delete(':businessId/members/:businessMemberId')
  removeMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('businessMemberId') businessMemberId: string,
  ) {
    return this.businessService.removeMember(businessId, user.userId, businessMemberId);
  }

  @Post(':businessId/workspaces')
  createWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Body(ParseDto(parseCreateWorkspaceDto)) body: CreateWorkspaceDto,
  ) {
    return this.businessService.createWorkspace(businessId, user.userId, body);
  }

  @Get(':businessId/workspaces')
  listWorkspaces(@CurrentUser() user: AuthenticatedUser, @Param('businessId') businessId: string) {
    return this.businessService.listWorkspaces(businessId, user.userId);
  }

  @Get(':businessId/workspaces/:workspaceId')
  getWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('workspaceId') workspaceId: string,
  ) {
    return this.businessService.getWorkspace(businessId, user.userId, workspaceId);
  }

  @Patch(':businessId/workspaces/:workspaceId')
  updateWorkspace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('workspaceId') workspaceId: string,
    @Body(ParseDto(parseUpdateWorkspaceDto)) body: UpdateWorkspaceDto,
  ) {
    return this.businessService.updateWorkspace(businessId, user.userId, workspaceId, body);
  }

  @Get(':businessId/workspaces/:workspaceId/members')
  listWorkspaceMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('workspaceId') workspaceId: string,
  ) {
    return this.businessService.listWorkspaceMembers(businessId, user.userId, workspaceId);
  }

  @Post(':businessId/workspaces/:workspaceId/members')
  addWorkspaceMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('workspaceId') workspaceId: string,
    @Body(ParseDto(parseAddWorkspaceMemberDto)) body: AddWorkspaceMemberDto,
  ) {
    return this.businessService.addWorkspaceMember(businessId, user.userId, workspaceId, body);
  }

  @Patch(':businessId/workspaces/:workspaceId/members/:workspaceMemberId')
  updateWorkspaceMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('workspaceId') workspaceId: string,
    @Param('workspaceMemberId') workspaceMemberId: string,
    @Body(ParseDto(parseUpdateWorkspaceMemberDto)) body: UpdateWorkspaceMemberDto,
  ) {
    return this.businessService.updateWorkspaceMember(businessId, user.userId, workspaceId, workspaceMemberId, body);
  }

  @Delete(':businessId/workspaces/:workspaceId/members/:workspaceMemberId')
  removeWorkspaceMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('workspaceId') workspaceId: string,
    @Param('workspaceMemberId') workspaceMemberId: string,
  ) {
    return this.businessService.removeWorkspaceMember(businessId, user.userId, workspaceId, workspaceMemberId);
  }
}
