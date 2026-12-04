import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma.service';
import { Principal } from '../../common/principal';
import { defaultPermissions, PERMISSIONS } from '../../common/permissions';
import { CreateApiClientDto, CreateUserDto, ResetPasswordDto, UpdatePermissionsDto } from './users.dto';

type UserRecord = { id: string; name: string; email: string; role: Role; active: boolean; deletedAt: Date | null; permissions: string[] };
type Tx = Prisma.TransactionClient;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}
  async list(principal: Principal) {
    this.assertHumanManager(principal);
    return this.prisma.user.findMany({ where: { deletedAt: null }, select: { id: true, name: true, email: true, role: true, phone: true, active: true, permissions: true }, orderBy: { name: 'asc' } });
  }
  technicians() { return this.prisma.user.findMany({ where: { role: Role.TECHNICIAN, active: true, deletedAt: null }, select: { id: true, name: true, role: true, active: true }, orderBy: { name: 'asc' } }); }
  async create(dto: CreateUserDto, principal: Principal) {
    this.assertHumanManager(principal);
    const { password, ...data } = dto;
    try { return await this.prisma.user.create({ data: { ...data, email: dto.email.toLowerCase(), permissions: defaultPermissions(dto.role), passwordHash: await argon2.hash(password) }, select: { id: true, name: true, email: true, role: true, active: true, permissions: true } }); }
    catch { throw new ConflictException('El correo ya existe.'); }
  }
  async setUserActive(id: string, active: boolean, principal: Principal) {
    this.assertHumanManager(principal);
    if (id === principal.id && !active) throw new ForbiddenException('No puede desactivar su propia cuenta.');
    return this.serializable(async (tx) => {
      const found = await this.findEmployee(id, tx);
      if (!active && this.isAdminManager(found)) await this.assertAnotherAdmin(found.id, tx);
      return tx.user.update({ where: { id }, data: { active }, select: { id: true, name: true, email: true, role: true, phone: true, active: true, permissions: true } });
    });
  }
  async updatePermissions(id: string, dto: UpdatePermissionsDto, principal: Principal) {
    this.assertHumanManager(principal);
    return this.serializable(async (tx) => {
      const found = await this.findEmployee(id, tx);
      if (this.isAdminManager(found) && !dto.permissions.includes(PERMISSIONS.USERS_MANAGE)) await this.assertAnotherAdmin(found.id, tx);
      return tx.user.update({ where: { id }, data: { permissions: dto.permissions }, select: { id: true, name: true, email: true, role: true, phone: true, active: true, permissions: true } });
    });
  }
  async deleteUser(id: string, principal: Principal) {
    this.assertHumanManager(principal);
    if (id === principal.id) throw new ForbiddenException('No puede eliminar su propia cuenta.');
    return this.serializable(async (tx) => {
      const found = await this.findEmployee(id, tx);
      if (this.isAdminManager(found)) await this.assertAnotherAdmin(found.id, tx);
      await tx.user.update({ where: { id }, data: { active: false, deletedAt: new Date() } });
      return { removed: true };
    });
  }
  async resetPassword(id: string, dto: ResetPasswordDto, principal: Principal) {
    if (principal.kind !== 'user') throw new ForbiddenException('Solo un administrador humano puede restablecer contraseñas.');
    if (id === principal.id) throw new ForbiddenException('Use el cambio de contraseña de su cuenta.');
    await this.findEmployee(id);
    return this.prisma.user.update({ where: { id }, data: { passwordHash: await argon2.hash(dto.newPassword) }, select: { id: true, name: true, email: true } });
  }
  agents() { return this.prisma.apiClient.findMany({ select: { id: true, name: true, keyPrefix: true, role: true, active: true, lastUsedAt: true, createdAt: true } }); }
  async createAgent(dto: CreateApiClientDto, creator: Principal) {
    if (creator.kind !== 'user') throw new ForbiddenException('Solo un administrador humano puede crear credenciales de agente.');
    const key = `sky_${randomBytes(32).toString('base64url')}`;
    const client = await this.prisma.apiClient.create({ data: { name: dto.name, role: dto.role, keyPrefix: key.slice(0, 12), keyHash: createHash('sha256').update(key).digest('hex'), createdById: creator.id } });
    return { id: client.id, name: client.name, role: client.role, apiKey: key, warning: 'Guarde esta clave ahora. No volverá a mostrarse.' };
  }
  async setAgentActive(id: string, active: boolean) {
    const found = await this.prisma.apiClient.findUnique({ where: { id } });
    if (!found) throw new NotFoundException('Agente no encontrado.');
    return this.prisma.apiClient.update({ where: { id }, data: { active }, select: { id: true, name: true, active: true } });
  }

  private async findEmployee(id: string, db: Tx = this.prisma as unknown as Tx): Promise<UserRecord> {
    const found = await db.user.findUnique({ where: { id } });
    if (!found || found.deletedAt) throw new NotFoundException('Empleado no encontrado.');
    return found as UserRecord;
  }
  private isAdminManager(user: { role: Role; active: boolean; deletedAt: Date | null; permissions: string[] }) {
    return user.role === Role.ADMIN && user.active && !user.deletedAt && user.permissions.includes(PERMISSIONS.USERS_MANAGE);
  }
  private async assertAnotherAdmin(excludingId: string, db: Tx = this.prisma as unknown as Tx) {
    const count = await db.user.count({
      where: { id: { not: excludingId }, role: Role.ADMIN, active: true, deletedAt: null, permissions: { has: PERMISSIONS.USERS_MANAGE } },
    });
    if (!count) throw new ForbiddenException('No puede dejar el sistema sin un administrador activo con gestión de usuarios.');
  }
  // Serializa la verificación y la escritura; ante conflicto de serialización reintenta.
  private async serializable<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(run, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        const serializationConflict = (error as { code?: string }).code === 'P2034';
        if (!serializationConflict || attempt >= 3) throw error;
      }
    }
  }
  private assertHumanManager(principal: Principal) {
    if (principal.kind !== 'user' || !principal.permissions.includes(PERMISSIONS.USERS_MANAGE)) {
      throw new ForbiddenException('Solo un administrador humano puede gestionar empleados.');
    }
  }
}
