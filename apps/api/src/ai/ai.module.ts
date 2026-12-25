import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../core/env.js';
import { AiService } from './ai.service.js';
import { FakeAiProvider } from './fake.provider.js';
import { OpenAiProvider } from './openai.provider.js';
import { AI_PROVIDER } from './provider.js';
import { TranslationService } from './translation.service.js';

@Global()
@Module({
  providers: [
    { provide: AI_PROVIDER, inject: [ENV], useFactory: (env: Env) => (env.AI_PROVIDER === 'fake' ? new FakeAiProvider() : env.OPENAI_API_KEY ? new OpenAiProvider(env.OPENAI_API_KEY, env.AI_BASE_URL) : null) },
    AiService,
    TranslationService,
  ],
  exports: [AI_PROVIDER, AiService, TranslationService],
})
export class AiModule {}
