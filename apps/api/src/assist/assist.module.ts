import { Module } from '@nestjs/common';
import { AssistContextService } from './assist-context.js';
import { AssistController } from './assist.controller.js';
import { AssistService } from './assist.service.js';

@Module({ controllers: [AssistController], providers: [AssistService, AssistContextService], exports: [AssistService, AssistContextService] })
export class AssistModule {}
