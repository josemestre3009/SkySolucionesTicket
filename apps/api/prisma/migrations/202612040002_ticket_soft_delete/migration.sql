-- Borrado lógico de tickets y permiso explícito para eliminar.
ALTER TABLE "Ticket" ADD COLUMN "deletedAt" TIMESTAMP(3);

UPDATE "User"
SET "permissions" = array_append("permissions", 'TICKETS_DELETE')
WHERE "role" = 'ADMIN' AND NOT ('TICKETS_DELETE' = ANY("permissions"));
