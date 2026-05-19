import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AuthGuard } from '@nestjs/passport';
import { AuthService } from './auth.service';
import {
  LoginDto,
  SignupDto,
  TotpVerifyDto,
  PasswordResetRequestDto,
  PasswordResetConfirmDto,
  InvitationAcceptDto,
} from './dto/login.dto';
import { SessionGuard, IS_PUBLIC_KEY } from '../common/guards/session.guard';
import { SetMetadata } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { SessionUser } from '@oa-chat-center/shared-types';

const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

type SessionRequest = FastifyRequest & {
  session: { user?: SessionUser; set(key: string, val: unknown): void; delete(): void };
};

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('signup')
  async signup(
    @Body() body: unknown,
    @Req() req: SessionRequest,
  ): Promise<SessionUser> {
    const dto = SignupDto.parse(body);
    const user = await this.authService.signup(dto);
    req.session.set('user', user);
    return user;
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() req: SessionRequest,
  ): Promise<SessionUser> {
    const dto = LoginDto.parse(body);
    const user = await this.authService.login(dto);
    req.session.set('user', user);
    return user;
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Req() req: SessionRequest): { ok: boolean } {
    req.session.delete();
    return { ok: true };
  }

  @Public()
  @Get('google/start')
  @UseGuards(AuthGuard('google'))
  googleStart(): void {
    // Passport redirects
  }

  @Public()
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleCallback(
    @Req() req: SessionRequest & { user?: SessionUser },
    @Res() reply: FastifyReply,
  ): Promise<void> {
    if (!req.user) throw new UnauthorizedException();
    req.session.set('user', req.user);
    await reply.redirect('/inbox', 302);
  }

  @Post('2fa/setup')
  async totpSetup(
    @CurrentUser() user: SessionUser,
  ): Promise<{ secret: string; qrCodeUrl: string }> {
    return this.authService.setupTotp(user.id);
  }

  @Post('2fa/verify')
  @HttpCode(200)
  async totpVerify(
    @Body() body: unknown,
    @CurrentUser() user: SessionUser,
    @Req() req: SessionRequest,
  ): Promise<{ ok: boolean }> {
    const dto = TotpVerifyDto.parse(body);
    await this.authService.verifyAndEnableTotp(user.id, dto);
    // Refresh session to reflect totpEnabled: true
    const updated = { ...user, totpEnabled: true };
    req.session.set('user', updated);
    return { ok: true };
  }

  @Post('2fa/disable')
  @HttpCode(200)
  async totpDisable(
    @Body() body: unknown,
    @CurrentUser() user: SessionUser,
    @Req() req: SessionRequest,
  ): Promise<{ ok: boolean }> {
    const dto = TotpVerifyDto.parse(body);
    await this.authService.disableTotp(user.id, dto);
    const updated = { ...user, totpEnabled: false };
    req.session.set('user', updated);
    return { ok: true };
  }

  @Public()
  @Post('password-reset/request')
  @HttpCode(200)
  async passwordResetRequest(@Body() body: unknown): Promise<{ ok: boolean }> {
    PasswordResetRequestDto.parse(body);
    // Stub — full implementation requires email queue (task #notifications)
    return { ok: true };
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(200)
  async passwordResetConfirm(@Body() body: unknown): Promise<{ ok: boolean }> {
    PasswordResetConfirmDto.parse(body);
    // Stub — full implementation in notifications module
    return { ok: true };
  }

  @Public()
  @Post('invitations/accept')
  async acceptInvitation(
    @Body() body: unknown,
    @Req() req: SessionRequest,
  ): Promise<SessionUser> {
    const dto = InvitationAcceptDto.parse(body);
    const user = await this.authService.acceptInvitation(dto);
    req.session.set('user', user);
    return user;
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser): SessionUser {
    return user;
  }

  @Post('ws-token')
  @HttpCode(200)
  async wsToken(
    @CurrentUser() user: SessionUser,
  ): Promise<{ token: string }> {
    const tenantId = user.activeTenantId ?? '';
    return this.authService.issueWsToken(user, tenantId);
  }
}
