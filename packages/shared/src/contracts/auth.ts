import { z } from 'zod';
import type { Locale } from '../locale.js';
import type { Currency } from '../money.js';
import { currencySchema, localeSchema, type LocalizedText } from './common.js';

/*
 * POST   /auth/register        RegisterInput -> Me       (sets session cookie)
 * POST   /auth/login           LoginInput -> Me
 * POST   /auth/demo            DemoLoginInput -> Me      (404 unless DEMO_LOGIN=true)
 * POST   /auth/logout          -> {ok}
 * GET    /auth/me              -> Me | 401
 * PATCH  /auth/me              UpdateMeInput -> Me
 * POST   /auth/password        ChangePasswordInput -> {ok}
 * GET    /auth/config          -> PublicConfig           (public)
 * GET    /team                 -> TeamMember[]
 * POST   /team/invites         InviteInput -> InviteCreated   (OWNER, MANAGER)
 * GET    /team/invites         -> PendingInvite[]        (OWNER, MANAGER)
 * DELETE /team/invites/:id     -> {ok}                   (OWNER, or the person who made it)
 * GET    /team/invites/:token  -> InvitePreview          (public)
 * PATCH  /team/:membershipId   UpdateTeamMemberInput -> TeamMember (OWNER)
 * DELETE /team/:membershipId   -> {ok}                   (OWNER)
 * GET    /addresses, POST /addresses AddressInput, PATCH /addresses/:id, DELETE /addresses/:id -> Address
 */

export const passwordSchema = z.string().min(10).max(200);

export const registerSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    email: z.email().max(200).transform((v) => v.toLowerCase()),
    password: passwordSchema,
    locale: localeSchema,
    /** Joining an existing company with an invite link. */
    inviteToken: z.string().max(200).optional(),
    accountType: z.enum(['BUYER', 'SUPPLIER']).optional(),
    companyName: z.string().trim().max(120).optional(),
    country: z.string().length(2).optional(),
  })
  .refine((v) => v.inviteToken || v.accountType, { path: ['accountType'], message: 'Choose buyer or supplier' })
  .refine((v) => v.inviteToken || v.accountType !== 'SUPPLIER' || v.companyName, {
    path: ['companyName'],
    message: 'Enter your company name',
  });
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email().max(200).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.input<typeof loginSchema>;

export const demoLoginSchema = z.object({ as: z.enum(['buyer', 'supplier', 'admin']) });
export type DemoLoginInput = z.input<typeof demoLoginSchema>;

export const updateMeSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  locale: localeSchema.optional(),
  currency: currencySchema.optional(),
  companyName: z.string().trim().min(1).max(120).optional(),
});
export type UpdateMeInput = z.input<typeof updateMeSchema>;

export const changePasswordSchema = z.object({ current: z.string().min(1).max(200), next: passwordSchema });
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

export type OrgType = 'BUYER' | 'SUPPLIER';
export type MemberRole = 'OWNER' | 'MANAGER' | 'AGENT';

export interface Me {
  id: string;
  email: string;
  name: string;
  locale: Locale;
  currency: Currency;
  isAdmin: boolean;
  isDemo: boolean;
  /** `suspended` is set while an administrator has closed the company for new business. */
  org: { id: string; type: OrgType; slug: string; name: string; names: LocalizedText; role: MemberRole; suspended?: { reason: string } } | null;
  unread: { messages: number; notifications: number };
  cartCount: number;
}

export interface PublicConfig {
  demoLogin: { buyer: boolean; supplier: boolean; admin: boolean };
  ai: { text: boolean; images: boolean };
  payments: 'SIMULATED';
}

export const inviteSchema = z.object({ role: z.enum(['MANAGER', 'AGENT']) });
export type InviteInput = z.input<typeof inviteSchema>;
export interface InviteCreated { token: string; expiresAt: string }
export interface PendingInvite { id: string; role: MemberRole; createdBy: string; /** Whether the person asking may withdraw it. */ mayRevoke: boolean; expiresAt: string }
export interface InvitePreview { orgName: string; orgType: OrgType; role: MemberRole }
export interface TeamMember { membershipId: string; userId: string; name: string; email: string; role: MemberRole; joinedAt: string }
export const updateTeamMemberSchema = z.object({ role: z.enum(['MANAGER', 'AGENT']) });

export const addressSchema = z.object({
  label: z.string().trim().max(40).optional(),
  recipient: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(5).max(30),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(100),
  region: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().min(2).max(20),
  country: z.string().length(2),
  isDefault: z.boolean().optional(),
});
export type AddressInput = z.input<typeof addressSchema>;
export type Address = z.output<typeof addressSchema> & { id: string };
