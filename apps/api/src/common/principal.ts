import { Role } from '@prisma/client';
import { Permission } from './permissions';

export type Principal = { id: string; name: string; role: Role; kind: 'user' | 'agent'; permissions: Permission[] };

declare module 'express-serve-static-core' {
  interface Request { principal?: Principal; }
}
