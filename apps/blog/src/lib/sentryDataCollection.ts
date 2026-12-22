import type * as Sentry from '@sentry/nextjs';

type DataCollection = NonNullable<NonNullable<Parameters<typeof Sentry.init>[0]>['dataCollection']>;

/** IP·프록시 경로·사용자 식별에 쓰이는 헤더/쿼리 이름 조각 — 인증 토큰류는 SDK 가 항상 걸러낸다. */
const IDENTIFYING_KEYS = ['forwarded', '-ip', 'remote-', 'via', '-user'];

/**
 * 이벤트에 실을 데이터 범위 — 브라우저·서버 Sentry.init 이 공유한다.
 *
 * SDK 11 은 `sendDefaultPii: false` 를 없애고, 비워 두면 쿠키·요청/응답 본문·사용자 정보까지 수집한다.
 * BFF 가 로그인 본문과 인증 쿠키를 다루므로 전부 명시적으로 끄고, 10 의 기본 범위만 남긴다.
 */
export const SENTRY_DATA_COLLECTION: DataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { deny: IDENTIFYING_KEYS }, response: { deny: IDENTIFYING_KEYS } },
  httpBodies: [],
  urlQueryParams: { deny: IDENTIFYING_KEYS },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  graphQL: { document: false, variables: false },
  databaseQueryData: false,
  queues: false,
};
