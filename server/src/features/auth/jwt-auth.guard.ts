import {
  createParamDecorator,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { TokensService } from './tokens.service';

type AuthedRequest = Request & { userId?: string };

/** Lets a request in only with a valid access token: "Authorization: Bearer <token>" */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly tokens: TokensService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.headers.authorization ?? '';
    const userId = this.tokens.verifyAccess(header.startsWith('Bearer ') ? header.slice(7) : null);
    if (!userId) throw new UnauthorizedException();
    request.userId = userId;
    return true;
  }
}

/** The id of the signed-in user, in a controller method */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    return context.switchToHttp().getRequest<AuthedRequest>().userId as string;
  },
);
