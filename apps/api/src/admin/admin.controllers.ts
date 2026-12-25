import { Controller, Get, Param, Post } from '@nestjs/common';
import { blockSchema, decisionSchema, disableSchema, reportSchema, suspendSchema } from '@zelo/shared';
import { z } from 'zod';
import { AdminOnly, Me, type Actor } from '../auth/session.js';
import { ZBody, ZQuery } from '../core/validate.js';
import { AdminOverviewService } from './admin-overview.service.js';
import { AdminService } from './admin.service.js';
import { ReportsService } from './reports.service.js';

const supplierQuery = z.object({ status: z.enum(['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED']).optional() });
const searchQuery = z.object({ q: z.string().trim().max(100).optional() });

/** There is deliberately no route here that reads a conversation. */
@Controller('admin')
@AdminOnly()
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly overviews: AdminOverviewService) {}
  @Get('overview') overview() { return this.overviews.overview(); }
  @Get('suppliers') suppliers(@ZQuery(supplierQuery) q: z.output<typeof supplierQuery>) { return this.admin.suppliers(q.status); }
  @Post('suppliers/:orgId/decision') decide(@Me() actor: Actor, @Param('orgId') id: string, @ZBody(decisionSchema) body: z.output<typeof decisionSchema>) { return this.admin.decide(actor, id, body); }
  @Post('suppliers/:orgId/suspend') suspend(@Me() actor: Actor, @Param('orgId') id: string, @ZBody(suspendSchema) body: z.output<typeof suspendSchema>) { return this.admin.suspend(actor, id, body); }
  @Get('products') products(@ZQuery(searchQuery) q: z.output<typeof searchQuery>) { return this.admin.products(q.q); }
  @Post('products/:id/block') block(@Me() actor: Actor, @Param('id') id: string, @ZBody(blockSchema) body: z.output<typeof blockSchema>) { return this.admin.block(actor, id, body); }
  @Get('users') users(@ZQuery(searchQuery) q: z.output<typeof searchQuery>) { return this.admin.users(q.q); }
  @Post('users/:id/disable') disable(@Me() actor: Actor, @Param('id') id: string, @ZBody(disableSchema) body: z.output<typeof disableSchema>) { return this.admin.disable(actor, id, body.disabled); }
  @Get('reports') reports() { return this.admin.reports(); }
  @Post('reports/:id/resolve') resolve(@Me() actor: Actor, @Param('id') id: string) { return this.admin.resolve(actor, id); }
  @Get('audit') audit() { return this.admin.auditLog(); }
}

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Post() create(@Me() actor: Actor, @ZBody(reportSchema) body: z.output<typeof reportSchema>) { return this.reports.create(actor, body); }
}
