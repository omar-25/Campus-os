import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isObjectIdOrHexString } from 'mongoose';

export interface AuthAccount {
  id: string;
  name: string;
  email: string;
}

@Injectable()
export class AuthAccountsService {
  constructor(private readonly config: ConfigService) {}

  async byEmail(authorization: string, email: string) {
    return this.readAccount(
      await this.lookup('users', { email }, authorization),
    );
  }

  async byId(authorization: string, accountId: string) {
    const account = (await this.byIds(authorization, [accountId])).find(
      ({ id }) => id === accountId,
    );
    if (!account) throw new NotFoundException('Campus OS account not found');
    return account;
  }

  async names(authorization: string, ids: string[]) {
    const unresolved = [
      ...new Set(ids.filter((id) => isObjectIdOrHexString(id))),
    ];
    const names = new Map<string, string>();
    // Resolve at most the Auth endpoint's batch limit per request.
    while (unresolved.length) {
      try {
        for (const { id, name } of await this.byIds(
          authorization,
          unresolved.splice(0, 50),
        )) {
          names.set(id, name);
        }
      } catch {
        // Account lookup is optional for browsing existing room content.
        break;
      }
    }
    return names;
  }

  private async byIds(authorization: string, ids: string[]) {
    const accounts = await this.lookup(
      'users/lookup',
      { ids: ids.join(',') },
      authorization,
    );
    if (!Array.isArray(accounts))
      throw new BadGatewayException('Auth returned invalid account data');
    return accounts.map((entry: unknown) => this.readAccount(entry));
  }

  private readAccount(value: unknown): AuthAccount {
    if (value && typeof value === 'object') {
      const { id, name, email } = value as Partial<AuthAccount>;
      if (
        typeof id === 'string' &&
        isObjectIdOrHexString(id) &&
        typeof name === 'string' &&
        name.trim() &&
        typeof email === 'string' &&
        email.trim()
      ) {
        return { id, name, email };
      }
    }
    throw new BadGatewayException('Auth returned invalid account data');
  }

  private async lookup(
    path: string,
    query: Record<string, string>,
    authorization: string,
  ): Promise<unknown> {
    const configured = this.config.get<string>('AUTH_SERVICE_URL');
    const base =
      configured ??
      (this.config.get('NODE_ENV') === 'development'
        ? 'http://localhost:4001'
        : undefined);
    if (!base)
      throw new ServiceUnavailableException(
        'Auth account lookup is not configured',
      );
    let reply: Response;
    try {
      const url = new URL(`/auth/${path}`, base);
      url.search = new URLSearchParams(query).toString();
      reply = await fetch(url, {
        headers: { Authorization: authorization },
        redirect: 'error',
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Could not reach Auth account lookup',
      );
    }
    if (reply.status === 401)
      throw new UnauthorizedException('Sign in again to look up accounts');
    if (reply.status === 403)
      throw new ForbiddenException('Auth requires an active administrator');
    if (reply.status === 404)
      throw new NotFoundException('Campus OS account not found');
    if (!reply.ok) throw new BadGatewayException('Auth account lookup failed');
    return reply.json().catch(() => {
      throw new BadGatewayException('Auth returned invalid account data');
    });
  }
}
