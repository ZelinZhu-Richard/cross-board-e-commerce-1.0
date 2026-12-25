/**
 * Creates an administrator, or makes an existing account one.
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_NAME=... pnpm --filter @zelo/api admin:create
 * An existing account gets the new password and is signed out everywhere: emails are not verified,
 * so whoever registered the address first must not become an administrator with it.
 */
import { passwordSchema } from '@zelo/shared';
import { z } from 'zod';
import { hashPassword } from '../src/auth/auth.service.js';
import { loadEnv } from '../src/core/env.js';
import { PrismaService } from '../src/core/prisma.js';

const input = z.object({
  ADMIN_EMAIL: z.email().max(200).transform((v) => v.toLowerCase()), ADMIN_PASSWORD: passwordSchema, ADMIN_NAME: z.string().trim().min(1).max(80).default('Administrator'),
});

async function main() {
  const env = loadEnv();
  const parsed = input.safeParse(process.env);
  // Names of the fields only: a validation message must never repeat what was typed.
  if (!parsed.success) throw new Error(`Missing or not valid: ${[...new Set(parsed.error.issues.map((i) => i.path.join('.')))].join(', ')}`);
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD, ADMIN_NAME: name } = parsed.data;
  const prisma = new PrismaService(env);
  try {
    const passwordHash = await hashPassword(ADMIN_PASSWORD);
    const existed = await prisma.$transaction(async (tx) => {
      const before = await tx.user.findUnique({ where: { email } });
      if (before?.isDemo) throw new Error('Demo accounts cannot be made administrators');
      const user = before
        ? await tx.user.update({ where: { id: before.id }, data: { platformRole: 'ADMIN', passwordHash, disabledAt: null } })
        : await tx.user.create({ data: { email, name, passwordHash, platformRole: 'ADMIN' } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.auditLog.create({ data: { action: before ? 'admin.promote' : 'admin.create', target: user.id } });
      return before !== null;
    });
    console.log(existed ? 'Existing account is now an administrator. Its password was replaced.' : 'Administrator created.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : 'Failed'); process.exitCode = 1; });
