import { Logger } from '@nestjs/common';
import { WebSocketGateway, type OnGatewayConnection } from '@nestjs/websockets';
import type { IncomingMessage } from 'node:http';
import { TokensService } from '../auth';
import type { RawData, WebSocket } from 'ws';
import type { ServerMessage } from './messages';
import { Session } from './session';
import { TranscriptionService } from './transcription.service';

/**
 * The WebSocket the app connects to. It reads raw binary messages itself,
 * because the built-in message handling expects JSON.
 */
@WebSocketGateway({ path: '/transcription' })
export class TranscriptionGateway implements OnGatewayConnection {
  private readonly logger = new Logger(TranscriptionGateway.name);

  constructor(
    private readonly service: TranscriptionService,
    private readonly tokens: TokensService,
  ) {}

  handleConnection(client: WebSocket, request: IncomingMessage): void {
    // The app connects to /transcription?token=<access token>
    const token = new URL(request.url ?? '', 'http://localhost').searchParams.get('token');
    if (!this.tokens.verifyAccess(token)) {
      client.close(4401, 'Unauthorized');
      return;
    }

    const session = new Session();
    this.logger.log(`session=${session.id} connected`);

    client.on('message', (data: RawData, isBinary: boolean) => {
      void this.reply(client, session, data, isBinary);
    });
    client.on('close', () => {
      session.open = false; // answers still on their way are dropped
      this.logger.log(`session=${session.id} closed`);
    });
    client.on('error', () => {
      session.open = false;
    });
  }

  private async reply(client: WebSocket, session: Session, data: RawData, isBinary: boolean) {
    const message = await this.service.handle(session, toBuffer(data), isBinary);
    this.send(client, session, message);
  }

  private send(client: WebSocket, session: Session, message: ServerMessage): void {
    if (!session.open || client.readyState !== client.OPEN) return;
    client.send(JSON.stringify(message));
  }
}

function toBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
}
