import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DailyTicketOutcome, Prisma, Role, TicketStatus } from '@prisma/client';
import { Principal } from '../../common/principal';
import { hasPermission, PERMISSIONS } from '../../common/permissions';
import { PrismaService } from '../../infrastructure/prisma.service';
import { currentPlanningWorkDate } from '../daily-teams/planning-date';
import { closeStaleVisits } from '../daily-teams/stale-visits';
import { blocksGenericTransition, canTransition } from './domain/ticket-workflow';
import { AddNoteDto, AssignTicketDto, ChangeStatusDto, CreateTicketDto, UpdateTicketDto } from './tickets.dto';

const include = { customer: true, category: true, assignedTo: { select: { id: true, name: true } }, pendingReason: true } as const;
export function validGoogleMapsUrl(value: unknown) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    if (host === 'maps.app.goo.gl') return url.pathname.length > 1;
    return (host === 'google.com' || host.endsWith('.google.com')) && (url.pathname === '/maps' || url.pathname.startsWith('/maps/'));
  } catch { return false; }
}
const executionHistoryInclude = Prisma.validator<Prisma.TicketInclude>()({
  dailyTeamAssignments: {
    orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
    include: {
      dailyTeam: { select: { id: true, name: true } },
      participants: { orderBy: { createdAt: 'asc' } },
      completedBy: { select: { id: true, name: true } },
      pendingReason: { select: { id: true, name: true } },
    },
  },
});
const actorData = (p: Principal) => p.kind === 'user' ? { actorId: p.id } : { apiClientId: p.id };

@Injectable()
export class TicketsService {
  constructor(private prisma: PrismaService) {}
  async list(p: Principal, status?: TicketStatus, q?: string) {
    const filters: Prisma.TicketWhereInput[] = [{ deletedAt: null }];
    if (!hasPermission(p, PERMISSIONS.TICKETS_VIEW_ALL)) filters.push(this.accessScope(p));
    if (status) filters.push({ status });
    if (q) filters.push({ OR: [{ title: { contains: q, mode: 'insensitive' } }, { customer: { name: { contains: q, mode: 'insensitive' } } }] });
    return this.prisma.ticket.findMany({ where: filters.length ? { AND: filters } : {}, include, orderBy: [{ status: 'asc' }, { scheduledAt: 'asc' }, { createdAt: 'desc' }], take: 100 });
  }
  async get(id: string, p: Principal) {
    const ticket = await this.prisma.ticket.findUnique({ where: { id }, include: { ...include, ...executionHistoryInclude, notes: { include: { author: { select: { name: true } }, apiClient: { select: { name: true } } }, orderBy: { createdAt: 'asc' } }, events: { include: { actor: { select: { name: true } }, apiClient: { select: { name: true } } }, orderBy: { createdAt: 'asc' } } } });
    if (!ticket || ticket.deletedAt) throw new NotFoundException('Ticket no encontrado.');
    if (!hasPermission(p, PERMISSIONS.TICKETS_VIEW_ALL) && ticket.assignedToId !== p.id) {
      const teamAccess = await this.prisma.dailyTeamTicket.count({ where: { ticketId: id, workDate: currentPlanningWorkDate(), dailyTeam: { members: { some: { technicianId: p.id } } } } });
      if (!teamAccess) throw new ForbiddenException('El ticket no está asignado a este técnico.');
    }
    return ticket;
  }
  async create(dto: CreateTicketDto, p: Principal) {
    if (!hasPermission(p, PERMISSIONS.TICKETS_CREATE)) throw new ForbiddenException('No tiene permiso para crear tickets.');
    if (dto.assignedToId) await this.assertTechnician(dto.assignedToId);
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.ticketCategory.findUnique({ where: { id: dto.categoryId }, select: { code: true } });
      if (category?.code === 'installation' && dto.customFields?.mapa && !validGoogleMapsUrl(dto.customFields.mapa)) throw new BadRequestException('La ubicación debe ser un enlace compartido desde Google Maps.');
      const ticket = await tx.ticket.create({ data: { ...dto, scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : undefined, customFields: dto.customFields as Prisma.InputJsonValue ?? {}, status: TicketStatus.PENDING }, include });
      await tx.ticketEvent.create({ data: { ticketId: ticket.id, type: 'TICKET_CREATED', data: { status: ticket.status }, ...actorData(p) } });
      return ticket;
    });
  }
  async assign(id: string, dto: AssignTicketDto, p: Principal) {
    await this.assertTechnician(dto.technicianId);
    await this.get(id, p);
    return this.prisma.$transaction(async (tx) => {
      const ticket = await this.lockActiveTicket(tx, id);
      if (ticket.status === TicketStatus.RESOLVED) throw new BadRequestException('Un ticket resuelto no puede reasignarse.');
      const updated = await tx.ticket.update({ where: { id }, data: { assignedToId: dto.technicianId }, include });
      await tx.ticketEvent.create({ data: { ticketId: id, type: 'TICKET_ASSIGNED', data: { technicianId: dto.technicianId }, ...actorData(p) } });
      return updated;
    });
  }
  async update(id: string, dto: UpdateTicketDto, p: Principal) {
    await this.get(id, p);
    const { scheduledAt, customFields, customer, ...rest } = dto;
    return this.prisma.$transaction(async (tx) => {
      const ticket = await this.lockActiveTicket(tx, id);
      if (ticket.status === TicketStatus.RESOLVED) throw new BadRequestException('Un ticket resuelto no puede editarse.');
      if (customer && !hasPermission(p, PERMISSIONS.CUSTOMERS_MANAGE)) throw new ForbiddenException('No tiene permiso para editar clientes.');
      const category = dto.categoryId
        ? await tx.ticketCategory.findUnique({ where: { id: dto.categoryId }, select: { code: true } })
        : await tx.ticketCategory.findUnique({ where: { id: ticket.categoryId }, select: { code: true } });
      const currentFields = ticket.customFields && typeof ticket.customFields === 'object' && !Array.isArray(ticket.customFields) ? ticket.customFields as Record<string, unknown> : {};
      const map = customFields?.mapa ?? currentFields.mapa;
      if (category?.code === 'installation' && map && !validGoogleMapsUrl(map)) throw new BadRequestException('La ubicación debe ser un enlace compartido desde Google Maps.');
      if (customer) await tx.customer.update({ where: { id: ticket.customerId }, data: customer });
      const updated = await tx.ticket.update({ where: { id }, data: { ...rest, ...(scheduledAt ? { scheduledAt: new Date(scheduledAt) } : {}), ...(customFields ? { customFields: customFields as Prisma.InputJsonValue } : {}) }, include });
      await tx.ticketEvent.create({ data: { ticketId: id, type: 'TICKET_UPDATED', data: { fields: Object.keys(dto) }, ...actorData(p) } });
      return updated;
    });
  }
  async changeStatus(id: string, dto: ChangeStatusDto, p: Principal) {
    await this.get(id, p);
    return this.prisma.$transaction(async (tx) => {
      await closeStaleVisits(tx);
      const ticket = await this.lockActiveTicket(tx, id);
      if (!canTransition(ticket.status, dto.status)) throw new BadRequestException(`Transición inválida: ${ticket.status} a ${dto.status}.`);
      if (ticket.status === TicketStatus.RESOLVED && p.role === Role.TECHNICIAN) throw new ForbiddenException('Solo administración puede reabrir un ticket realizado.');
      const pendingDailyVisits = await tx.dailyTeamTicket.count({ where: { ticketId: id, outcome: DailyTicketOutcome.PENDING, workDate: { gte: currentPlanningWorkDate() } } });
      if (blocksGenericTransition(pendingDailyVisits, ticket.status, dto.status)) throw new ConflictException('Este ticket tiene una visita diaria pendiente; registre su resultado desde el plan diario.');
      const data: Prisma.TicketUpdateInput = { status: dto.status, pendingReason: dto.pendingReasonId ? { connect: { id: dto.pendingReasonId } } : { disconnect: true }, pendingNote: dto.status === TicketStatus.PENDING ? dto.note ?? null : null, resolvedAt: dto.status === TicketStatus.RESOLVED ? new Date() : null };
      const updated = await tx.ticket.update({ where: { id }, data, include });
      await tx.ticketEvent.create({ data: { ticketId: id, type: 'STATUS_CHANGED', data: { from: ticket.status, to: dto.status, note: dto.note }, ...actorData(p) } });
      return updated;
    });
  }
  async addNote(id: string, dto: AddNoteDto, p: Principal) {
    await this.get(id, p);
    return this.prisma.$transaction(async (tx) => {
      await this.lockActiveTicket(tx, id);
      return tx.ticketNote.create({ data: { ticketId: id, body: dto.body, ...(p.kind === 'user' ? { authorId: p.id } : { apiClientId: p.id }) }, include: { author: { select: { name: true } }, apiClient: { select: { name: true } } } });
    });
  }
  async remove(id: string, p: Principal) {
    if (p.kind !== 'user') throw new ForbiddenException('Solo un usuario humano puede eliminar tickets.');
    if (!hasPermission(p, PERMISSIONS.TICKETS_DELETE)) throw new ForbiddenException('No tiene permiso para eliminar tickets.');
    return this.prisma.$transaction(async (tx) => {
      const ticket = await this.lockActiveTicket(tx, id);
      const pendingDailyVisits = await tx.dailyTeamTicket.count({ where: { ticketId: id, outcome: DailyTicketOutcome.PENDING } });
      if (blocksGenericTransition(pendingDailyVisits, ticket.status, TicketStatus.RESOLVED)) throw new ConflictException('No se puede eliminar el ticket porque tiene una visita diaria pendiente o activa.');
      await tx.ticket.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.ticketEvent.create({ data: { ticketId: id, type: 'TICKET_DELETED', data: { status: ticket.status }, ...actorData(p) } });
      return { removed: true };
    });
  }
  async dashboard(p: Principal) {
    const where: Prisma.TicketWhereInput = { deletedAt: null, ...(hasPermission(p, PERMISSIONS.TICKETS_VIEW_ALL) ? {} : this.accessScope(p)) };
    const grouped = await this.prisma.ticket.groupBy({ by: ['status'], where, _count: true });
    return Object.fromEntries(Object.values(TicketStatus).map((status) => [status, grouped.find((x) => x.status === status)?._count ?? 0]));
  }
  private async lockActiveTicket(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const ticket = await tx.ticket.findUnique({ where: { id } });
    if (!ticket || ticket.deletedAt) throw new NotFoundException('Ticket no encontrado.');
    return ticket;
  }
  private accessScope(p: Principal): Prisma.TicketWhereInput {
    return { OR: [{ assignedToId: p.id }, { dailyTeamAssignments: { some: { workDate: currentPlanningWorkDate(), dailyTeam: { members: { some: { technicianId: p.id } } } } } }] };
  }
  private async assertTechnician(id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, role: Role.TECHNICIAN, active: true, deletedAt: null } });
    if (!user) throw new BadRequestException('Técnico inválido o inactivo.');
  }
}
