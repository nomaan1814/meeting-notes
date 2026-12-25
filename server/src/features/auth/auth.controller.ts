import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AuthService, type Session } from './auth.service';
import { LoginDto, RefreshDto, SignupDto } from './dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  signup(@Body() body: SignupDto): Promise<Session> {
    return this.auth.signup(body.email, body.password);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() body: LoginDto): Promise<Session> {
    return this.auth.login(body.email, body.password);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: RefreshDto): Promise<Session> {
    return this.auth.refresh(body.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Body() body: RefreshDto): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }
}
