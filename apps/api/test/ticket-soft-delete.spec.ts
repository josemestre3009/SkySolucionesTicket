import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DailyTicketOutcome, Role, TicketStatus } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { defaultPermissions, hasPermission, PERMISSIONS } from '../src/common/permissions';
import { PrismaService } from '../src/infrastructure/prisma.service';
import { DailyTeamsService } from '../src/modules/daily-teams/daily-teams.service';
import { TicketsService } from '../src/modules/tickets/tickets.service';

const admin = { id: 'admin-1', name: 'Admin', role: Role.ADMIN, kind: 'user' as const, permissions: [...defaultPermissions(Role.ADMIN)] };

function setup() {
  const prisma: Record<string, any> = {
    ticket: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), groupBy: vi.fn() },
    dailyTeamTicket: { findMany: vi.fn(), count: vi.fn() },
    ticketEvent: { create: vi.fn() },
    ticketNote: { create: vi.fn() },
    dailyTeam: { findMany: vi.fn() },
    pendingReason: { findMany: vi.fn() },
    user: { findMany: vi.fn(), findFirst: vi.fn() },
    $queryRaw: vi.fn(),
  };
  prisma.$transaction = vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run(prisma));
  return { prisma, tickets: new TicketsService(prisma as unknown as PrismaService), planning: new DailyTeamsService(prisma as unknown as PrismaService) };
}

describe('permiso para eliminar tickets', () => {
  it('incluye el permiso en ADMIN y lo permite asignar a otros roles', () => {
    expect(defaultPermissions(Role.ADMIN)).toContain(PERMISSIONS.TICKETS_DELETE);
    expect(hasPermission({ permissions: [PERMISSIONS.TICKETS_DELETE] }, PERMISSIONS.TICKETS_DELETE)).toBe(true);
    expect(defaultPermissions(Role.ASSISTANT)).not.toContain(PERMISSIONS.TICKETS_DELETE);
    expect(defaultPermissions(Role.TECHNICIAN)).not.toContain(PERMISSIONS.TICKETS_DELETE);
  });
});

describe('borrado lógico de tickets', () => {
  it('oculta el ticket, registra el evento y conserva el historial', async () => {
    const context = setup();
    context.prisma.ticket.findUnique.mockResolvedValue({ id: 'ticket-1', status: TicketStatus.PENDING, deletedAt: null });
    context.prisma.ticket.update.mockResolvedValue({ id: 'ticket-1', deletedAt: new Date() });
    context.prisma.dailyTeamTicket.count.mockResolvedValue(0);

    await expect(context.tickets.remove('ticket-1', admin)).resolves.toEqual({ removed: true });

    expect(context.prisma.ticket.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'ticket-1' },
      data: { deletedAt: expect.any(Date) },
    }));
    expect(context.prisma.ticketEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ ticketId: 'ticket-1', type: 'TICKET_DELETED', actorId: admin.id }),
    }));
  });

  it('impide que un agente API elimine aunque su rol sea ADMIN', async () => {
    const context = setup();
    const agent = { ...admin, kind: 'agent' as const };
    await expect(context.tickets.remove('ticket-1', agent)).rejects.toBeInstanceOf(ForbiddenException);
    expect(context.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('impide a un humano sin permiso eliminar', async () => {
    const context = setup();
    const user = { ...admin, permissions: [] };
    await expect(context.tickets.remove('ticket-1', user)).rejects.toBeInstanceOf(ForbiddenException);
    expect(context.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('responde no encontrado para un ticket inexistente o ya eliminado', async () => {
    const context = setup();
    context.prisma.ticket.findUnique.mockResolvedValue(null);
    await expect(context.tickets.remove('missing', admin)).rejects.toBeInstanceOf(NotFoundException);
    context.prisma.ticket.findUnique.mockResolvedValue({ id: 'ticket-1', status: TicketStatus.PENDING, deletedAt: new Date() });
    await expect(context.tickets.remove('ticket-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(context.prisma.ticket.update).not.toHaveBeenCalled();
  });

  it('bloquea la eliminación con una visita diaria pendiente o activa', async () => {
    const context = setup();
    context.prisma.ticket.findUnique.mockResolvedValue({ id: 'ticket-1', status: TicketStatus.IN_PROGRESS, deletedAt: null });
    context.prisma.dailyTeamTicket.count.mockResolvedValue(1);
    await expect(context.tickets.remove('ticket-1', admin)).rejects.toBeInstanceOf(ConflictException);
    expect(context.prisma.dailyTeamTicket.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ ticketId: 'ticket-1', outcome: DailyTicketOutcome.PENDING }),
    }));
    expect(context.prisma.ticket.update).not.toHaveBeenCalled();
  });
});

describe('filtros de tickets eliminados', () => {
  it('los excluye del listado, del detalle y del dashboard', async () => {
    const context = setup();
    context.prisma.ticket.findMany.mockResolvedValue([]);
    context.prisma.ticket.findUnique.mockResolvedValue({ id: 'ticket-1', deletedAt: new Date() });
    context.prisma.ticket.groupBy.mockResolvedValue([]);

    await context.tickets.list(admin);
    await expect(context.tickets.get('ticket-1', admin)).rejects.toBeInstanceOf(NotFoundException);
    await context.tickets.dashboard(admin);

    expect(context.prisma.ticket.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { AND: [{ deletedAt: null }] },
    }));
    expect(context.prisma.ticket.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: { deletedAt: null },
    }));
  });

  it('los excluye de la planificación diaria y de los pendientes sin planificar', async () => {
    const context = setup();
    context.prisma.dailyTeamTicket.findMany.mockResolvedValue([]);
    context.prisma.dailyTeam.findMany.mockResolvedValue([]);
    context.prisma.pendingReason.findMany.mockResolvedValue([]);
    context.prisma.user.findMany.mockResolvedValue([]);
    context.prisma.ticket.findMany.mockResolvedValue([]);

    await context.planning.planning('2026-12-04', admin);

    expect(context.prisma.dailyTeam.findMany).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        tickets: expect.objectContaining({ where: { ticket: { deletedAt: null } } }),
      }),
    }));
    expect(context.prisma.ticket.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ deletedAt: null }),
    }));
  });

  it('no permite actualizar un ticket eliminado', async () => {
    const context = setup();
    context.prisma.ticket.findUnique.mockResolvedValue({ id: 'ticket-1', deletedAt: new Date() });
    await expect(context.tickets.update('ticket-1', { title: 'Nuevo' }, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(context.prisma.ticket.update).not.toHaveBeenCalled();
  });
});

describe('carrera con el borrado lógico', () => {
  const active = { id: 'ticket-1', status: TicketStatus.PENDING, deletedAt: null };
  const deleted = { id: 'ticket-1', status: TicketStatus.PENDING, deletedAt: new Date() };
  const deletedAfterRead = (context: ReturnType<typeof setup>) => {
    context.prisma.ticket.findUnique.mockResolvedValueOnce(active).mockResolvedValueOnce(deleted);
  };

  it('rechaza reasignar si el ticket se elimina después de la lectura inicial', async () => {
    const context = setup();
    context.prisma.user.findFirst.mockResolvedValue({ id: 'tech-1' });
    deletedAfterRead(context);
    await expect(context.tickets.assign('ticket-1', { technicianId: 'tech-1' }, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(context.prisma.ticket.update).not.toHaveBeenCalled();
    expect(context.prisma.ticketEvent.create).not.toHaveBeenCalled();
  });

  it('rechaza actualizar si el ticket se elimina después de la lectura inicial', async () => {
    const context = setup();
    deletedAfterRead(context);
    await expect(context.tickets.update('ticket-1', { title: 'Nuevo' }, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(context.prisma.ticket.update).not.toHaveBeenCalled();
    expect(context.prisma.ticketEvent.create).not.toHaveBeenCalled();
  });

  it('rechaza cambiar el estado si el ticket se elimina después de la lectura inicial', async () => {
    const context = setup();
    context.prisma.dailyTeamTicket.findMany.mockResolvedValue([]);
    deletedAfterRead(context);
    await expect(context.tickets.changeStatus('ticket-1', { status: TicketStatus.RESOLVED }, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(context.prisma.ticket.update).not.toHaveBeenCalled();
    expect(context.prisma.ticketEvent.create).not.toHaveBeenCalled();
  });

  it('rechaza agregar una nota si el ticket se elimina después de la lectura inicial', async () => {
    const context = setup();
    deletedAfterRead(context);
    await expect(context.tickets.addNote('ticket-1', { body: 'Nota' }, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(context.prisma.ticketNote.create).not.toHaveBeenCalled();
  });

  it('bloquea la fila y relee el ticket antes de mutar', async () => {
    const context = setup();
    const order: string[] = [];
    context.prisma.$queryRaw.mockImplementation(async () => { order.push('lock'); return []; });
    context.prisma.ticket.findUnique.mockImplementation(async () => {
      order.push('read');
      return order.length === 1 ? active : deleted;
    });
    await expect(context.tickets.update('ticket-1', { title: 'Nuevo' }, admin)).rejects.toBeInstanceOf(NotFoundException);
    expect(order).toEqual(['read', 'lock', 'read']);
  });
});
