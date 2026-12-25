import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AddressController, AuthController, TeamController } from './auth.controllers.js';
import { AuthService } from './auth.service.js';
import { SessionGuard, SessionService } from './session.js';

@Global()
@Module({ controllers: [AuthController, TeamController, AddressController], providers: [AuthService, SessionService, { provide: APP_GUARD, useClass: SessionGuard }], exports: [SessionService] })
export class AuthModule {}
