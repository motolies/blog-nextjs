/**
 * Sentry 빌드 업로드 오류 판별 순수 함수 — next.config.ts 가 읽으므로 @sentry/nextjs 를 import 하지 않는다.
 */

/** sentry CLI 가 릴리스 생성 API 실패에 붙이는 메시지 접두사 */
const RELEASE_CREATE_FAILURE_PREFIX = 'Failed to create release';

/**
 * 릴리스 레코드 생성 실패인지 판별한다.
 * CLI 가 던지는 SentryError 에는 어떤 요청이 실패했는지 알려 주는 코드나 HTTP status 가 없어(exitCode·stderr 뿐) 메시지 접두사로 가린다.
 * CLI 가 문구를 바꾸면 false 가 되어 빌드가 다시 실패한다 — 업로드 실패를 놓치는 쪽으로는 어긋나지 않는다.
 */
export function isReleaseCreateFailure(err: Error): boolean {
  return err.message.startsWith(RELEASE_CREATE_FAILURE_PREFIX);
}
