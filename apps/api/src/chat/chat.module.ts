import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { MessageTranslator, TRANSLATE_QUEUE, TranslateWorker } from './message-translator.js';
import { MessageViews } from './message-views.js';

/** Global: deals and orders post cards into conversations. */
@Global()
@Module({
  imports: [BullModule.registerQueue({ name: TRANSLATE_QUEUE })],
  controllers: [ChatController],
  providers: [AccessService, ChatService, MessageViews, MessageTranslator, TranslateWorker],
  exports: [AccessService, ChatService, MessageViews],
})
export class ChatModule {}
