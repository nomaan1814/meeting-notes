import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { AppModule } from './app.module';
import type { EnvironmentVariables } from './config/env';
import { warnIfNotLoopback } from './config/host';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { abortOnError: false });
  app.useWebSocketAdapter(new WsAdapter(app));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));

  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  const host = config.get('HOST', { infer: true });
  const port = config.get('PORT', { infer: true });

  const logger = new Logger('Bootstrap');
  warnIfNotLoopback(host, logger);
  await app.listen(port, host);
  logger.log(`Listening on http://${host}:${port} (WebSocket: /transcription)`);
}

bootstrap().catch((err: unknown) => {
  new Logger('Bootstrap').error(err instanceof Error ? err.message : 'Could not start');
  process.exit(1);
});
