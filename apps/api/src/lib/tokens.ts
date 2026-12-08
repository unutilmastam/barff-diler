import { ACCESS_TOKEN_TTL_SEC, ROLE_VALUES, type Role } from '@barff/shared';
import { jwtVerify, SignJWT } from 'jose';
import { createHmac, randomBytes } from 'node:crypto';

const ISSUER = 'barff-diler';
const AUDIENCE = 'barff-diler-api';

export interface AccessClaims {
  /** users.public_id */
  sub: string;
  role: Role;
}

/**
 * Access — qisqa muddatli JWT (HS256, 15 daq), faqat xotirada saqlanadi.
 * Refresh — tasodifiy 256-bit qiymat; bazada faqat HMAC-SHA256 xeshi (docs/03 refresh_tokens).
 */
export class TokenService {
  private readonly accessKey: Uint8Array;

  constructor(
    secrets: { access: string; refresh: string },
    private readonly accessTtlSec = ACCESS_TOKEN_TTL_SEC,
  ) {
    this.accessKey = new TextEncoder().encode(secrets.access);
    this.refreshSecret = secrets.refresh;
  }

  private readonly refreshSecret: string;

  get accessTtl(): number {
    return this.accessTtlSec;
  }

  signAccess(claims: AccessClaims): Promise<string> {
    return new SignJWT({ role: claims.role })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${String(this.accessTtlSec)}s`)
      .sign(this.accessKey);
  }

  async verifyAccess(token: string): Promise<AccessClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.accessKey, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      const role = payload.role;
      if (typeof payload.sub !== 'string' || !ROLE_VALUES.some((r) => r === role)) return null;
      return { sub: payload.sub, role: role as Role };
    } catch {
      return null;
    }
  }

  newRefresh(): { token: string; hash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hashRefresh(token) };
  }

  hashRefresh(token: string): string {
    return createHmac('sha256', this.refreshSecret).update(token).digest('hex');
  }
}
