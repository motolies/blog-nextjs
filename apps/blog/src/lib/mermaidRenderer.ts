import type { Mermaid } from 'mermaid';
import { MERMAID_FONT_FAMILY } from './mermaidBlock';
import { type MermaidTheme, mermaidInitOptions, withDiagramStyle } from './mermaidTheme';

// 테마 정의는 mermaidTheme.ts 가 소유한다 — /util/mermaid 에디터와 같은 설정을 쓰도록 거기서 가져온다.
export { type MermaidTheme, toMermaidTheme } from './mermaidTheme';

let mermaidPromise: Promise<Mermaid> | null = null;
let fontsPromise: Promise<void> | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();
let diagramSeq = 0;

/**
 * mermaid 를 처음 필요할 때 한 번만 불러온다. 다이어그램이 없는 글에서는 이 함수가 호출되지 않아
 * 청크 요청 자체가 없다. 로드 실패는 캐시하지 않는다 — 일시적 네트워크 오류 뒤 재시도할 수 있게.
 *
 * 본문과 /util/mermaid 에디터가 함께 쓴다. 마인드맵 한쪽 트리(tidy-tree)를 여기서 한 번만 등록해, 에디터에서
 * 만든 코드를 글에 붙여도 같은 그림이 나온다. 등록하는 것은 가벼운 로더 목록이고, 엔진은 그 레이아웃을 쓰는
 * 다이어그램을 처음 그릴 때 받는다.
 */
export function loadMermaid(): Promise<Mermaid> {
  if (!mermaidPromise) {
    mermaidPromise = Promise.all([import('mermaid'), import('@mermaid-js/layout-tidy-tree')])
      .then(([{ default: mermaid }, { default: tidyTreeLayouts }]) => {
        mermaid.registerLayoutLoaders(tidyTreeLayouts);
        return mermaid;
      })
      .catch((error: unknown) => {
        mermaidPromise = null;
        throw error;
      });
  }
  return mermaidPromise;
}

/**
 * 라벨 폭 측정 전에 웹폰트를 확실히 받아 둔다.
 * document.fonts.ready 는 페이지가 아직 쓰지 않은 face 를 기다리지 않으므로, 한글 face(D2Coding)는
 * 한글 글자로 명시 로드해야 한다. 늦게 도착한 폰트로 바뀌면 측정 폭과 실제 폭이 어긋나 라벨이 잘린다.
 */
function waitForFonts(): Promise<void> {
  if (!fontsPromise) {
    fontsPromise = Promise.all([
      document.fonts.load('16px "JetBrains Mono"'),
      document.fonts.load('16px "D2Coding"', '가'),
    ]).then(
      () => undefined,
      () => undefined,
    );
  }
  return fontsPromise;
}

/**
 * 렌더된 SVG 의 원래 크기. mermaid 는 width="100%" + max-width 로 내보내 화면 폭이 원래 크기를
 * 가리므로, 화면과 무관한 viewBox 를 기준으로 삼는다(없으면 현재 박스로 대신한다).
 */
export function svgNaturalSize(svg: SVGSVGElement): { width: number; height: number } {
  const box = svg.viewBox?.baseVal;
  if (box && box.width > 0 && box.height > 0) {
    return { width: box.width, height: box.height };
  }
  const rect = svg.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
}

/** SVG id 는 CSS 스코프(#id)와 화살표 marker 참조에 쓰여 페이지 안에서 겹치면 안 된다. */
export function nextDiagramId(): string {
  diagramSeq += 1;
  return `mermaid-diagram-${diagramSeq}`;
}

/**
 * 소스를 SVG 문자열로 렌더한다. 실패하면 mermaid 의 오류를 그대로 던진다.
 *
 * - securityLevel 'strict': 링크를 http(s)·mailto·상대 경로로 제한하고 click 콜백을 막는다. 라벨은 SVG 글자로만
 *   그려져 HTML 이 실행될 자리가 없다.
 *   글 본문은 작성자가 넣었더라도 방문자 브라우저에서 실행되므로 /util/mermaid(본인 입력, loose)와 다르게 둔다.
 * - 렌더는 DOM 을 건드리지 않는다. 문법 오류가 나면 던지기만 하고 페이지에 남기는 것이 없다.
 * - mermaid 설정은 전역 싱글톤이라 initialize→render 를 직렬 큐로 묶어 테마·레이아웃이 섞이지 않게 한다.
 */
export function renderMermaid(id: string, source: string, theme: MermaidTheme): Promise<string> {
  const task = renderQueue.then(async () => {
    const [mermaid] = await Promise.all([loadMermaid(), waitForFonts()]);
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      ...mermaidInitOptions(theme, source),
      fontFamily: MERMAID_FONT_FAMILY,
    });
    const { svg } = await mermaid.render(id, source);
    return withDiagramStyle(svg, id, theme);
  });
  renderQueue = task.catch(() => undefined);
  return task;
}
