import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PermissionsGuard } from '../src/common/permissions.guard';
import { hasPermission, PERMISSIONS, defaultPermissions } from '../src/common/permissions';
import { PrismaService } from '../src/infrastructure/prisma.service';
import { UsersService } from '../src/modules/users/users.service';

const actor = { id: 'actor', name: 'Actor', role: Role.ADMIN, kind: 'user' as const, permissions: [...defaultPermissions(Role.ADMIN)] };

function record(overrides: Record<string, unknown> = {}) {
  return {
    id: 'admin-1',
    name: 'Admin',
    email: 'admin@sky.co',
    role: Role.ADMIN,
    active: true,
    deletedAt: null,
    permissions: [...defaultPermissions(Role.ADMIN)],
    ...overrides,
  };
}

function setup() {
  const prisma: Record<string, any> = {
    user: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn(), update: vi.fn(), create: vi.fn() },
    apiClient: { findUnique: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run(prisma)),
  };
  return { prisma, service: new UsersService(prisma as unknown as PrismaService) };
}

describe('permisos individuales', () => {
  it('resuelve los permisos por rol y los consulta', () => {
    expect(defaultPermissions(Role.ADMIN)).toContain(PERMISSIONS.USERS_MANAGE);
    expect(defaultPermissions(Role.TECHNICIAN)).toContain(PERMISSIONS.TICKETS_CHANGE_STATUS);
    expect(defaultPermissions(Role.TECHNICIAN)).not.toContain(PERMISSIONS.TICKETS_CREATE);
    expect(hasPermission({ permissions: [PERMISSIONS.TICKETS_CREATE] }, PERMISSIONS.TICKETS_CREATE)).toBe(true);
    expect(hasPermission({ permissions: [] }, PERMISSIONS.TICKETS_CREATE)).toBe(false);
  });

  it('el guard exige todos los permisos indicados', () => {
    const guard = new PermissionsGuard({ getAllAndOverride: () => [PERMISSIONS.USERS_MANAGE] } as never);
    const context = (permissions: string[]) => ({ getHandler: () => ({}), getClass: () => ({}), switchToHttp: () => ({ getRequest: () => ({ principal: { permissions } }) }) }) as never;
    expect(() => guard.canActivate(context([PERMISSIONS.USERS_MANAGE]))).not.toThrow();
    expect(() => guard.canActivate(context([PERMISSIONS.TICKETS_VIEW_ALL]))).toThrow(ForbiddenException);
  });
});

describe('gestión de empleados', () => {
  let context: ReturnType<typeof setup>;
  beforeEach(() => { context = setup(); });

  it('oculta empleados eliminados de listas y selectores', async () => {
    context.prisma.user.findMany.mockResolvedValue([]);
    await context.service.list(actor);
    await context.service.technicians();
    expect(context.prisma.user.findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: { deletedAt: null } }));
    expect(context.prisma.user.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: { role: Role.TECHNICIAN, active: true, deletedAt: null },
    }));
  });

  it('impide desactivar al último administrador con gestión de usuarios', async () => {
    context.prisma.user.findUnique.mockResolvedValue(record());
    context.prisma.user.count.mockResolvedValue(0);
    await expect(context.service.setUserActive('admin-1', false, actor)).rejects.toBeInstanceOf(ForbiddenException);
    expect(context.prisma.user.update).not.toHaveBeenCalled();
  });

  it('permite desactivar un administrador cuando queda otro válido', async () => {
    context.prisma.user.findUnique.mockResolvedValue(record());
    context.prisma.user.count.mockResolvedValue(1);
    context.prisma.user.update.mockResolvedValue(record({ active: false }));
    await context.service.setUserActive('admin-1', false, actor);
    expect(context.prisma.user.count).toHaveBeenCalledWith({
      where: { id: { not: 'admin-1' }, role: Role.ADMIN, active: true, deletedAt: null, permissions: { has: PERMISSIONS.USERS_MANAGE } },
    });
  });

  it('impide la autoeliminación y la auto-desactivación', async () => {
    await expect(context.service.deleteUser('actor', actor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(context.service.setUserActive('actor', false, actor)).rejects.toBeInstanceOf(ForbiddenException);
    expect(context.prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('elimina con borrado lógico y desactiva la cuenta', async () => {
    context.prisma.user.findUnique.mockResolvedValue(record({ id: 'tech-1', role: Role.TECHNICIAN, permissions: defaultPermissions(Role.TECHNICIAN) }));
    context.prisma.user.update.mockResolvedValue(record({ id: 'tech-1', active: false }));
    await context.service.deleteUser('tech-1', actor);
    expect(context.prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'tech-1' },
      data: expect.objectContaining({ active: false, deletedAt: expect.any(Date) }),
    }));
  });

  it('impide eliminar al último administrador', async () => {
    context.prisma.user.findUnique.mockResolvedValue(record());
    context.prisma.user.count.mockResolvedValue(0);
    await expect(context.service.deleteUser('admin-1', actor)).rejects.toBeInstanceOf(ForbiddenException);
    expect(context.prisma.user.update).not.toHaveBeenCalled();
  });

  it('no opera sobre empleados ya eliminados', async () => {
    context.prisma.user.findUnique.mockResolvedValue(record({ deletedAt: new Date() }));
    await expect(context.service.deleteUser('admin-1', actor)).rejects.toBeInstanceOf(NotFoundException);
    context.prisma.user.findUnique.mockResolvedValue(record({ deletedAt: new Date() }));
    await expect(context.service.setUserActive('admin-1', true, actor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('impide que un agente gestione empleados', async () => {
    const agent = { ...actor, kind: 'agent' as const };
    await expect(context.service.list(agent)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(context.service.create({ name: 'X', email: 'x@sky.co', password: 'Password1', role: Role.ASSISTANT }, agent)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(context.service.setUserActive('admin-1', false, agent)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(context.service.deleteUser('admin-1', agent)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(context.service.updatePermissions('admin-1', { permissions: [] }, agent)).rejects.toBeInstanceOf(ForbiddenException);
    expect(context.prisma.user.findMany).not.toHaveBeenCalled();
    expect(context.prisma.user.create).not.toHaveBeenCalled();
    expect(context.prisma.user.update).not.toHaveBeenCalled();
    expect(context.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('impide quitar la gestión de usuarios al último administrador', async () => {
    context.prisma.user.findUnique.mockResolvedValue(record());
    context.prisma.user.count.mockResolvedValue(0);
    await expect(context.service.updatePermissions('admin-1', { permissions: [PERMISSIONS.TICKETS_VIEW_ALL] }, actor))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(context.prisma.user.update).not.toHaveBeenCalled();
  });

  it('permite conservar o conceder permisos individuales', async () => {
    context.prisma.user.findUnique.mockResolvedValue(record({ permissions: [] }));
    context.prisma.user.update.mockResolvedValue(record({ permissions: [PERMISSIONS.TICKETS_CREATE] }));
    await context.service.updatePermissions('admin-1', { permissions: [PERMISSIONS.TICKETS_CREATE] }, actor);
    expect(context.prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'admin-1' },
      data: { permissions: [PERMISSIONS.TICKETS_CREATE] },
    }));
  });

  it('verifica la invariante y escribe dentro de una transacción serializable', async () => {
    context.prisma.user.findUnique.mockResolvedValue(record());
    context.prisma.user.count.mockResolvedValue(1);
    context.prisma.user.update.mockResolvedValue(record());
    await context.service.setUserActive('admin-1', false, actor);
    await context.service.updatePermissions('admin-1', { permissions: [PERMISSIONS.TICKETS_VIEW_ALL] }, actor);
    await context.service.deleteUser('admin-1', actor);
    expect(context.prisma.$transaction).toHaveBeenCalledTimes(3);
    expect(context.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
  });

  it('reintenta la operación ante un conflicto de serialización', async () => {
    context.prisma.$transaction.mockRejectedValueOnce(Object.assign(new Error('conflicto'), { code: 'P2034' }));
    context.prisma.user.findUnique.mockResolvedValue(record({ id: 'tech-1', role: Role.TECHNICIAN, permissions: defaultPermissions(Role.TECHNICIAN) }));
    context.prisma.user.update.mockResolvedValue(record({ id: 'tech-1', active: false }));
    await context.service.deleteUser('tech-1', actor);
    expect(context.prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('propaga el conflicto de serialización tras agotar los reintentos', async () => {
    context.prisma.$transaction.mockRejectedValue(Object.assign(new Error('conflicto'), { code: 'P2034' }));
    await expect(context.service.deleteUser('admin-1', actor)).rejects.toThrow('conflicto');
    expect(context.prisma.$transaction).toHaveBeenCalledTimes(3);
  });
});
