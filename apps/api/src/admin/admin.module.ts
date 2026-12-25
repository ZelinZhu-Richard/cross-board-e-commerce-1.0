import { Module } from '@nestjs/common';
import { AdminOverviewService } from './admin-overview.service.js';
import { AdminController, ReportsController } from './admin.controllers.js';
import { AdminService } from './admin.service.js';
import { ReportsService } from './reports.service.js';

@Module({ controllers: [AdminController, ReportsController], providers: [AdminService, AdminOverviewService, ReportsService] })
export class AdminModule {}
