import { defaultLayoutFor, detectDiagramKind, type MermaidLayout } from './mermaidLayout';

/**
 * mermaid 다이어그램 테마 — 글 본문·크게 보기 모달(mermaidRenderer)과 /util/mermaid 에디터가
 * 함께 쓰는 단일 정의. 세 곳이 같은 그림을 그리도록 설정을 여기 한 곳에서만 만든다.
 *
 * mermaid 런타임을 import 하지 않는 순수 모듈이라 node 환경에서 단위 테스트한다.
 *
 * - 라이트: 내장 `classic` 테마(12 까지의 `default`)의 색을 그대로 쓰고 선 두께만 올린다. 13 의 `default` 는
 *   이름만 같은 새 테마라 색과 노드 크기가 다르다.
 * - 다크: 내장 다크 테마가 아니라 `base` 위에 팔레트를 쌓는다. 값을 모두 이 파일이 정하기 위해서다.
 * - 레이아웃·모양·노드 폭 기본값은 mermaid 11 때의 값으로 고정한다(아래 CLASSIC_APPEARANCE 참조).
 * - 보충 스타일은 mermaid 가 그린 요소의 클래스명(messageLine0, divider, labelBox 등)에 기댄다.
 *   mermaid 버전을 올릴 때는 /util/mermaid 의 종류별 샘플을 라이트·다크로 눈으로 확인할 것.
 */

/** 사이트 라이트/다크에 대응하는 다이어그램 테마 키. */
export type MermaidTheme = 'default' | 'dark';

/**
 * mermaid 12·13 이 바꾼 기본값을 11 때의 값으로 되돌리는 설정. 그대로 두면 이미 게시된 글의 다이어그램이
 * 다시 배치되고, 이 파일의 팔레트·두께와도 어긋난다. 노드 모양·여백은 테마(classic·base)가 정한다.
 *
 * - layout: 13 에 내장된 계층형 엔진이다(옛 이름 dagre). 마인드맵은 전역 layout 이 있으면 자체 기본값(tree)
 *   대신 그 값을 따르므로, mermaidInitOptions 가 소스를 보고 되돌린다.
 * - curve: 13 은 직각으로 꺾이는 선(rounded)이 기본이다. basis 가 전의 곡선이다. ER 은 이 값을 읽지 않는다.
 * - wrappingWidth: 12 부터 라벨 줄바꿈 폭이 200 → 120 으로 줄었다.
 * - minNodeWidth: 12 부터 생긴 노드 최소 폭(기본 120)이다. 0 이면 라벨 폭만큼만 그린다.
 * - output.cssVariables: 색을 CSS 변수가 아닌 값으로 쓴다. 테마가 바뀌면 다시 그리므로 변수가 필요 없고,
 *   내려받은 SVG 를 여는 벡터 편집기는 변수를 풀지 못한다.
 */
const CLASSIC_APPEARANCE = {
  layout: 'layered',
  curve: 'basis',
  flowchart: { wrappingWidth: 200, minNodeWidth: 0 },
  state: { wrappingWidth: 200, minNodeWidth: 0 },
  output: { cssVariables: false },
} as const;

/** mermaid.initialize 에 펼쳐 넣는 모양 관련 설정 묶음. */
export type MermaidThemeOptions = typeof CLASSIC_APPEARANCE & {
  readonly theme: 'classic' | 'base';
  readonly themeVariables: Readonly<Record<string, string | number | boolean>>;
};

/** 소스 종류에 맞는 레이아웃까지 정해진 초기화 설정. */
export type MermaidInitOptions = Omit<MermaidThemeOptions, 'layout'> & {
  readonly layout: MermaidLayout;
};

/** 엣지·노드 테두리의 기본 두께(px). 본문 최소 배율 0.7 에서도 1px 이상으로 그려지는 값이다. */
const STROKE_WIDTH = 2;

/** 클러스터·activation 같은 보조 컨테이너의 두께(px). */
const SECONDARY_STROKE_WIDTH = 1.5;

// 값은 packages/ui/src/theme/blog-dark.css 의 Tier 1 토큰과 같아야 한다 — mermaidTheme.test.ts 가 강제한다.
// token-exempt(19): 외부 라이브러리 테마 — mermaid themeVariables 는 색을 직접 연산해서 var(--dl-*) 를 받지 못한다.
export const MERMAID_DARK_TOKENS = {
  'gray-000': '#282c34',
  'gray-100': '#2e3138',
  'gray-150': '#32363e',
  'gray-200': '#1d2025',
  'gray-300': '#3c4049',
  'gray-600': '#7d8492',
  'gray-700': '#9da5b4',
  'gray-800': '#c9cdd6',
  black: '#abb2bf',
  'brand-500': '#61afef',
  'brand-050': '#253b52',
  'brand-150': '#2f5476',
  'green-500': '#98c379',
  'green-050': '#2b3a2c',
  'orange-500': '#d19a66',
  'orange-050': '#3a3226',
  'red-050': '#3c2a2e',
  'red-ink': '#e88892',
} as const;

// token-exempt(1): 같은 이유 — 배경은 blog.css 의 gray-000 이다.
const LIGHT_BACKGROUND = '#ffffff';

const D = MERMAID_DARK_TOKENS;

/**
 * 내보내기(PNG·SVG) 배경색 — 화면의 표면색(dl-surface)과 같다.
 * 다이어그램 색은 이 배경을 전제로 골랐으므로, 내보낼 때도 같은 배경을 깔아야 대비가 유지된다.
 */
export const MERMAID_EXPORT_BACKGROUND: Readonly<Record<MermaidTheme, string>> = {
  default: LIGHT_BACKGROUND,
  dark: D['gray-000'],
};

/** mindmap·timeline 등 섹션 색을 쓰는 다이어그램의 다크 채움 순환. */
const DARK_SECTION_FILLS = [
  D['brand-050'],
  D['green-050'],
  D['orange-050'],
  D['red-050'],
  D['brand-150'],
  D['gray-150'],
] as const;

/**
 * 다크 팔레트를 mermaid themeVariables 키에 매핑한다.
 * 노드는 파랑 틴트 채움 + 브랜드 파랑 테두리, 선은 중립 회색, 노트는 주황 틴트다.
 * 채움과 배경의 대비는 일부러 낮고(1.2:1 안팎), 형태 경계는 3:1 이상인 테두리가 맡는다.
 * cScale 을 빼면 base 의 다크 계산이 섹션 색을 검정으로 만들므로 12칸을 모두 채운다.
 */
function buildDarkThemeVariables(): Record<string, string | number | boolean> {
  const sectionFills = Object.fromEntries(
    Array.from({ length: 12 }, (_, index) => [
      `cScale${index}`,
      DARK_SECTION_FILLS[index % DARK_SECTION_FILLS.length],
    ]),
  );

  return {
    darkMode: true,
    strokeWidth: STROKE_WIDTH,
    clusterStrokeWidth: SECONDARY_STROKE_WIDTH,
    background: D['gray-000'],

    // 노드
    primaryColor: D['brand-050'],
    mainBkg: D['brand-050'],
    primaryBorderColor: D['brand-500'],
    nodeBorder: D['brand-500'],
    primaryTextColor: D['gray-800'],
    nodeTextColor: D['gray-800'],
    textColor: D.black,

    // 선·엣지 라벨
    lineColor: D['gray-700'],
    arrowheadColor: D['gray-700'],
    edgeLabelBackground: D['gray-300'],

    // 클러스터(subgraph)
    clusterBkg: D['gray-200'],
    clusterBorder: D['gray-600'],
    titleColor: D['gray-800'],

    // 보조·3차 색
    secondaryColor: D['green-050'],
    secondaryBorderColor: D['green-500'],
    secondaryTextColor: D['gray-800'],
    tertiaryColor: D['gray-300'],
    tertiaryBorderColor: D['gray-600'],
    tertiaryTextColor: D['gray-800'],

    // 노트
    noteBkgColor: D['orange-050'],
    noteBorderColor: D['orange-500'],
    noteTextColor: D['gray-800'],

    // sequence
    actorBkg: D['brand-050'],
    actorBorder: D['brand-500'],
    actorTextColor: D['gray-800'],
    actorLineColor: D['gray-600'],
    signalColor: D['gray-700'],
    signalTextColor: D.black,
    labelBoxBkgColor: D['gray-100'],
    labelBoxBorderColor: D['gray-600'],
    labelTextColor: D['gray-800'],
    loopTextColor: D.black,
    activationBkgColor: D['brand-150'],
    activationBorderColor: D['brand-500'],
    sequenceNumberColor: D['gray-200'],

    // class · ER
    classText: D['gray-800'],
    rowOdd: D['gray-100'],
    rowEven: D['gray-150'],
    // 0/N 마커 원 — 기본은 배경과 무관하게 흰색이다
    erMarkerFill: D['gray-000'],

    // state
    stateBkg: D['brand-050'],
    stateLabelColor: D['gray-800'],
    transitionColor: D['gray-700'],
    transitionLabelColor: D.black,
    compositeBackground: D['gray-200'],
    compositeTitleBackground: D['brand-050'],
    altBackground: D['gray-150'],

    // 섹션 색·오류
    ...sectionFills,
    scaleLabelColor: D['gray-800'],
    errorBkgColor: D['red-050'],
    errorTextColor: D['red-ink'],
  };
}

/** 선택자 목록과 선언. 선택자는 SVG id 를 앞에 붙여 그 다이어그램에만 적용한다. */
type StyleRule = readonly [selectors: readonly string[], declarations: string];

/**
 * themeVariables 로 바꿀 수 없는 두께·점선을 맞추는 보충 스타일. mermaid 13 은 themeCSS 를 받지 않고
 * 모든 값을 SVG 속성으로 쓰므로 withDiagramStyle 이 SVG 안에 직접 넣는다(내보낸 파일에도 남는다).
 *
 * CSS 는 SVG 속성을 항상 이긴다. 작성자가 `style`·`linkStyle` 로 정할 수 있는 요소는 건드리지 않고,
 * 점선은 mermaid 기본 간격("2")일 때만 바꿔 작성자가 정한 간격을 남긴다.
 *
 * - sequence 메시지선·노트는 strokeWidth 를 따르지 않는다.
 * - class·ER 구분선은 strokeWidth 를 따라 테두리만큼 두꺼워지므로 얇게 되돌린다.
 * - 점선은 두꺼워지면 기본 간격이 실선처럼 뭉개져 간격을 넓힌다.
 * - block 묶음 테두리는 20% 불투명도로 그려져 거의 보이지 않는다.
 */
const DIAGRAM_STYLE: readonly StyleRule[] = [
  [['.messageLine0', '.messageLine1', '.mermaid-sequence .note'], `stroke-width:${STROKE_WIDTH}px`],
  [['path.divider'], 'stroke-width:1px'],
  [
    ['.activation0', '.activation1', '.activation2', '.labelBox'],
    `stroke-width:${SECONDARY_STROKE_WIDTH}px`,
  ],
  [['.composite[stroke-opacity]'], `stroke-opacity:1;stroke-width:${SECONDARY_STROKE_WIDTH}px`],
  [['.edge-pattern-dotted [stroke-dasharray="2"]'], 'stroke-dasharray:2 4'],
];

/** 다크에서만 더하는 규칙 — 마인드맵 노드 밑줄은 채움색을 반전한 색이라 다크에서 흰 줄로 튄다. */
const DARK_DIAGRAM_STYLE: readonly StyleRule[] = [
  [['.mindmap-node line[class^="node-line-"]'], 'stroke-width:0'],
];

/** 렌더된 SVG 문자열의 여는 태그 바로 뒤에 보충 스타일을 넣는다. id 는 렌더할 때 준 SVG id 다. */
export function withDiagramStyle(svg: string, id: string, theme: MermaidTheme): string {
  const rules = theme === 'dark' ? [...DIAGRAM_STYLE, ...DARK_DIAGRAM_STYLE] : DIAGRAM_STYLE;
  const css = rules
    .map(([selectors, declarations]) => {
      const scoped = selectors.map((selector) =>
        selector.startsWith('.mermaid-') ? `#${id}${selector}` : `#${id} ${selector}`,
      );
      return `${scoped.join(',')}{${declarations}}`;
    })
    .join('');
  return svg.replace(/^\s*<svg\b[^>]*>/, (tag) => `${tag}<style>${css}</style>`);
}

const THEME_OPTIONS: Readonly<Record<MermaidTheme, MermaidThemeOptions>> = {
  default: {
    theme: 'classic',
    ...CLASSIC_APPEARANCE,
    themeVariables: { strokeWidth: STROKE_WIDTH, clusterStrokeWidth: SECONDARY_STROKE_WIDTH },
  },
  dark: {
    theme: 'base',
    ...CLASSIC_APPEARANCE,
    themeVariables: buildDarkThemeVariables(),
  },
};

/** next-themes 의 resolvedTheme('light' | 'dark')을 다이어그램 테마 키로 옮긴다. 미정이면 라이트로 본다. */
export function toMermaidTheme(resolvedTheme: string | undefined): MermaidTheme {
  return resolvedTheme === 'dark' ? 'dark' : 'default';
}

/** 다이어그램 테마 키에 해당하는 mermaid 설정(theme·themeVariables·모양 기본값)을 돌려준다. */
export function mermaidThemeOptions(theme: MermaidTheme): MermaidThemeOptions {
  return THEME_OPTIONS[theme];
}

/**
 * 소스를 렌더하기 직전 mermaid.initialize 에 넣을 설정. 본문과 에디터가 함께 써서 같은 그림이 나온다.
 * 레이아웃은 종류별 기본값이고, 소스의 frontmatter 에 지정된 layout 이 있으면 mermaid 가 그것을 우선한다.
 */
export function mermaidInitOptions(theme: MermaidTheme, source: string): MermaidInitOptions {
  return { ...mermaidThemeOptions(theme), layout: defaultLayoutFor(detectDiagramKind(source)) };
}
