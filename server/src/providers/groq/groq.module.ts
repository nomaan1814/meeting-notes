import { Module } from '@nestjs/common';
import { CHAT_FETCH, GroqChatClient } from './groq-chat.client';

@Module({
  providers: [GroqChatClient, { provide: CHAT_FETCH, useValue: fetch }],
  exports: [GroqChatClient],
})
export class GroqModule {}
