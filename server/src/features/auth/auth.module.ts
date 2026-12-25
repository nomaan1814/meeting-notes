import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RefreshToken } from './refresh-token.entity';
import { TokensModule } from './tokens.module';
import { User } from './user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User, RefreshToken]), TokensModule],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
  exports: [TokensModule, JwtAuthGuard],
})
export class AuthModule {}
