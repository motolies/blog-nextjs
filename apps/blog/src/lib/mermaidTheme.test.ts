import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import {
  MERMAID_DARK_TOKENS,
  MERMAID_EXPORT_BACKGROUND,
  mermaidInitOptions,
  mermaidThemeOptions,
  toMermaidTheme,
  withDiagramStyle,
} from './mermaidTheme';

const THEME_DIR = fileURLToPath(new URL('../../../../packages/ui/src/theme/', import.meta.url));

/** 테마 CSS 에서 `--dl-<이름>: <hex>` 선언을 이름 → 값으로 읽는다. */
function readThemeTokens(fileName: string): Map<string, string> {
  const css = readFileSync(`${THEME_DIR}${fileName}`, 'utf8');
  const tokens = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/--dl-([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
    tokens.set(name, value.toLowerCase());
  }
  return tokens;
}

describe('MERMAID_DARK_TOKENS', () => {
  const darkTokens = readThemeTokens('blog-dark.css');

  it.each(Object.entries(MERMAID_DARK_TOKENS))(
    '%s 는 blog-dark.css 토큰 값과 같다',
    (name, value) => {
      expect(darkTokens.get(name)).toBe(value);
    },
  );
});

describe('MERMAID_EXPORT_BACKGROUND', () => {
  it('라이트 배경은 blog.css 의 표면색(gray-000)이다', () => {
    expect(MERMAID_EXPORT_BACKGROUND.default).toBe(readThemeTokens('blog.css').get('gray-000'));
  });

  it('다크 배경은 blog-dark.css 의 표면색(gray-000)이다', () => {
    expect(MERMAID_EXPORT_BACKGROUND.dark).toBe(readThemeTokens('blog-dark.css').get('gray-000'));
  });
});

describe('mermaidThemeOptions', () => {
  it('라이트는 내장 classic 색을 그대로 두고 선 두께만 올린다', () => {
    const options = mermaidThemeOptions('default');
    expect(options.theme).toBe('classic');
    expect(options.themeVariables).toEqual({ strokeWidth: 2, clusterStrokeWidth: 1.5 });
  });

  it('다크는 base 위에 팔레트를 쌓고 배경을 내보내기 배경과 맞춘다', () => {
    const options = mermaidThemeOptions('dark');
    expect(options.theme).toBe('base');
    expect(options.themeVariables.darkMode).toBe(true);
    expect(options.themeVariables.strokeWidth).toBe(2);
    expect(options.themeVariables.background).toBe(MERMAID_EXPORT_BACKGROUND.dark);
  });

  it.each(['default', 'dark'] as const)(
    '%s 는 mermaid 12·13 이 바꾼 기본값 대신 11 때의 레이아웃·선·노드 폭을 고정한다',
    (theme) => {
      const options = mermaidInitOptions(theme, 'flowchart TD\n  A --> B');
      expect(options.layout).toBe('layered');
      expect(options.curve).toBe('basis');
      expect(options.flowchart).toEqual({ wrappingWidth: 200, minNodeWidth: 0 });
      expect(options.state).toEqual({ wrappingWidth: 200, minNodeWidth: 0 });
    },
  );

  it('다크는 섹션 색 12칸을 모두 채운다 — 비면 base 가 검정으로 계산한다', () => {
    const { themeVariables } = mermaidThemeOptions('dark');
    for (let index = 0; index < 12; index += 1) {
      expect(themeVariables[`cScale${index}`]).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('mermaidInitOptions', () => {
  it.each(['default', 'dark'] as const)(
    '%s 에서 마인드맵만 좌우 트리로 바꾸고 나머지 설정은 그대로 둔다',
    (theme) => {
      expect(mermaidInitOptions(theme, 'mindmap\n  root((주제))')).toEqual({
        ...mermaidThemeOptions(theme),
        layout: 'tree',
      });
    },
  );

  it('layout 을 따르지 않는 종류는 계층형을 유지한다', () => {
    expect(mermaidInitOptions('default', 'sequenceDiagram\n  A->>B: hi').layout).toBe('layered');
  });
});

describe('toMermaidTheme', () => {
  it('dark 만 다크로, 나머지는 라이트로 옮긴다', () => {
    expect(toMermaidTheme('dark')).toBe('dark');
    expect(toMermaidTheme('light')).toBe('default');
    expect(toMermaidTheme('system')).toBe('default');
    expect(toMermaidTheme(undefined)).toBe('default');
  });
});

/**
 * 설치된 mermaid 로 실제로 그려 본다(13 부터 DOM 없이 렌더된다). 모르는 설정·없어진 설정은 오류가 아니라
 * 경고로만 알려 주므로, mermaid 를 올렸을 때 조용히 모양이 바뀌는 것을 여기서 잡는다.
 */
describe('실제 렌더', () => {
  const SOURCES = {
    flowchart: 'flowchart TD\n  subgraph S[묶음]\n    A --> B\n  end\n  B -.-> C',
    sequence:
      'sequenceDiagram\n  A->>+B: 요청\n  loop 반복\n    B-->>-A: 응답\n  end\n  Note over A: 메모',
    class: 'classDiagram\n  class A {\n    +run() void\n  }\n  A <|.. B',
    er: 'erDiagram\n  A ||--o{ B : has\n  A {\n    int id PK\n  }',
    state: 'stateDiagram-v2\n  [*] --> A',
    block: 'block-beta\n  columns 2\n  block:g:2\n    a["가"]\n    b["나"]\n  end',
    mindmap: 'mindmap\n  root((주제))\n    가지',
  } as const;

  async function render(source: string, theme: 'default' | 'dark') {
    mermaid.initialize({ startOnLoad: false, ...mermaidInitOptions(theme, source) });
    return mermaid.render('test', source);
  }

  it.each(Object.entries(SOURCES))(
    '%s 는 라이트·다크 모두 경고 없이 그려진다',
    async (_, source) => {
      for (const theme of ['default', 'dark'] as const) {
        const { svg, warnings } = await render(source, theme);
        expect(warnings).toEqual([]);
        expect(svg).not.toContain('var(--');
      }
    },
  );

  it('라이트는 mermaid 11 때와 같은 색으로 그린다', async () => {
    const { svg } = await render(SOURCES.flowchart, 'default');
    expect(svg).toContain('#ececff');
    expect(svg).toContain('#9370db');
  });

  it('다크 ER 의 0/N 마커 원은 흰색이 아니라 배경색이다', async () => {
    const { svg } = await render(SOURCES.er, 'dark');
    expect(svg).toMatch(new RegExp(`<circle[^>]*fill="${MERMAID_EXPORT_BACKGROUND.dark}"`));
  });

  it.each([
    ['sequence', ['class="messageLine0"', 'class="messageLine1"', 'class="note"']],
    ['sequence', ['class="activation0"', 'class="labelBox"', 'class="mermaid mermaid-sequence"']],
    ['class', ['<path class="divider"']],
    ['er', ['<path class="divider"']],
    ['flowchart', ['edge-pattern-dotted', 'stroke-dasharray="2"']],
    ['block', ['composite', 'stroke-opacity="0.2"']],
    ['mindmap', ['mindmap-node', '<line class="node-line-']],
  ] as const)('%s 에 보충 스타일이 기대는 요소가 남아 있다: %j', async (kind, expected) => {
    const { svg } = await render(SOURCES[kind], 'dark');
    for (const part of expected) expect(svg).toContain(part);
  });

  it('보충 스타일은 여는 태그 바로 뒤에 들어가고 모든 선택자가 그 SVG 로 한정된다', async () => {
    const { svg } = await render(SOURCES.sequence, 'dark');
    const styled = withDiagramStyle(svg, 'test', 'dark');
    const css = /^<svg[^>]*><style>([^<]*)<\/style>/.exec(styled)?.[1] ?? '';
    const selectors = [...css.matchAll(/([^{}]+)\{[^}]*\}/g)].flatMap(([, list]) =>
      list.split(','),
    );
    expect(selectors.length).toBeGreaterThan(5);
    for (const selector of selectors) expect(selector).toMatch(/^#test[ .]/);
    expect(styled.replace(/<style>[^<]*<\/style>/, '')).toBe(svg);
  });
});
