import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAuthCookie,
  clearAuthCookie,
  extractBackendAuthCookie,
  getAuthTokenFromRequest,
} from './authCookie';

/**
 * 인증 쿠키의 헤더 문자열을 고정한다 — cookie 라이브러리를 올려도 로그인 유지·로그아웃이
 * 같은 Set-Cookie 를 내야 한다.
 */
const TOKEN = 'aaa.bbb-ccc_ddd.eee';

afterEach(() => vi.unstubAllEnvs());

describe('getAuthTokenFromRequest', () => {
  it('여러 쿠키 중 인증 쿠키만 꺼낸다', () => {
    const headers = new Headers({ cookie: `theme=dark; hvy_access_token=${TOKEN}; a=b` });
    expect(getAuthTokenFromRequest(headers)).toBe(TOKEN);
  });

  it('인코딩된 값은 디코딩한다', () => {
    const headers = new Headers({ cookie: 'hvy_access_token=Bearer%20abc%3D' });
    expect(getAuthTokenFromRequest(headers)).toBe('Bearer abc=');
  });

  it('쿠키 헤더나 인증 쿠키가 없으면 null', () => {
    expect(getAuthTokenFromRequest(new Headers())).toBeNull();
    expect(getAuthTokenFromRequest(new Headers({ cookie: 'theme=dark' }))).toBeNull();
    expect(getAuthTokenFromRequest(null)).toBeNull();
  });
});

describe('buildAuthCookie', () => {
  it('Max-Age 를 포함한 속성을 붙인다', () => {
    expect(buildAuthCookie(TOKEN, { maxAge: 3600 })).toBe(
      `hvy_access_token=${TOKEN}; Max-Age=3600; Path=/; HttpOnly; SameSite=Lax`,
    );
  });

  it('유효하지 않은 maxAge 는 빼서 세션 쿠키로 둔다', () => {
    const session = `hvy_access_token=${TOKEN}; Path=/; HttpOnly; SameSite=Lax`;
    expect(buildAuthCookie(TOKEN)).toBe(session);
    expect(buildAuthCookie(TOKEN, { maxAge: 0 })).toBe(session);
    expect(buildAuthCookie(TOKEN, { maxAge: Number.NaN })).toBe(session);
  });

  it('쿠키에 못 쓰는 문자는 인코딩해 다시 읽을 수 있다', () => {
    const raw = 'Bearer a;b=한글';
    const [pair] = buildAuthCookie(raw).split('; ');
    expect(getAuthTokenFromRequest(new Headers({ cookie: pair }))).toBe(raw);
  });

  it('프로덕션에서는 Secure 를 붙인다', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(buildAuthCookie(TOKEN)).toContain('; Secure');
  });
});

describe('clearAuthCookie', () => {
  it('빈 값과 Max-Age=0 으로 즉시 만료시킨다', () => {
    expect(clearAuthCookie()).toBe('hvy_access_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax');
  });
});

describe('extractBackendAuthCookie', () => {
  it('백엔드 Set-Cookie 에서 값과 Max-Age 를 꺼낸다', () => {
    expect(
      extractBackendAuthCookie(['other=1', `Authorization=${TOKEN}; Max-Age=3600; Path=/`]),
    ).toEqual({ value: TOKEN, maxAge: 3600 });
  });

  it('인증 쿠키가 없으면 null', () => {
    expect(extractBackendAuthCookie(['other=1'])).toBeNull();
  });
});
