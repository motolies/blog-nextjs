import { describe, expect, it } from 'vitest';
import { isReleaseCreateFailure } from './sentryUpload';

describe('isReleaseCreateFailure', () => {
  it('릴리스 생성 API 실패를 가려낸다', () => {
    expect(
      isReleaseCreateFailure(new Error('Failed to create release: 500 Internal Server Error')),
    ).toBe(true);
  });

  it.each([
    'Failed to assemble artifact bundle: 500 Internal Server Error',
    'Failed to get chunk upload options: 500 Internal Server Error',
    "Failed to update release 'test123': 500 Internal Server Error",
    'Upload aborted: Failed to create release',
    '',
  ])('그 밖의 오류는 릴리스 생성 실패로 보지 않는다: %s', (message) => {
    expect(isReleaseCreateFailure(new Error(message))).toBe(false);
  });
});
