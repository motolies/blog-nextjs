import { describe, expect, it } from 'vitest';
import {
  canonicalLayout,
  type DiagramKind,
  defaultLayoutFor,
  describeLayout,
  detectDiagramKind,
  findLayoutOption,
  LAYOUT_OPTIONS,
  readLayout,
  writeLayout,
} from './mermaidLayout';
import { loadMermaid } from './mermaidRenderer';
import { mermaidInitOptions } from './mermaidTheme';

const MINDMAP = 'mindmap\n  root((주제))\n    가지';

const ELK = { layout: 'elk' };
const RIGHT = { layout: 'tidy-tree', orientation: 'LR' };
const LEFT = { layout: 'tidy-tree', orientation: 'RL' };

/** frontmatter 본문을 `---` 로 감싸 마인드맵 앞에 붙인다. */
function withFrontmatter(...body: string[]): string {
  return ['---', ...body, '---', MINDMAP].join('\n');
}

describe('detectDiagramKind', () => {
  it.each<[string, DiagramKind | null]>([
    ['flowchart TD\n  A --> B', 'flowchart'],
    ['graph LR\n  A --> B', 'flowchart'],
    ['classDiagram\n  class A', 'class'],
    ['erDiagram\n  A ||--o{ B : has', 'er'],
    ['stateDiagram\n  [*] --> A', 'state'],
    ['stateDiagram-v2\n  [*] --> A', 'state'],
    [MINDMAP, 'mindmap'],
    ['sequenceDiagram\n  A->>B: hi', null],
    ['block-beta\n  columns 1', null],
    ['', null],
  ])('%j → %s', (code, kind) => {
    expect(detectDiagramKind(code)).toBe(kind);
  });

  it('빈 줄·주석·여러 줄 지시문·frontmatter 뒤의 키워드를 찾는다', () => {
    expect(detectDiagramKind(`\n\n${MINDMAP}`)).toBe('mindmap');
    expect(detectDiagramKind(`%% flowchart 아님\n\n${MINDMAP}`)).toBe('mindmap');
    expect(detectDiagramKind(`%%{init: {\n  "theme": "base"\n}}%%\n${MINDMAP}`)).toBe('mindmap');
    expect(detectDiagramKind(withFrontmatter('title: flowchart'))).toBe('mindmap');
    expect(detectDiagramKind(`---\ntitle: a\n---\n%% 주석\n${MINDMAP}`)).toBe('mindmap');
  });

  it('닫히지 않은 frontmatter 는 판별하지 않는다', () => {
    expect(detectDiagramKind(`---\n${MINDMAP}`)).toBeNull();
  });
});

describe('LAYOUT_OPTIONS · defaultLayoutFor', () => {
  it.each(Object.entries(LAYOUT_OPTIONS))('%s 의 첫 선택지가 기본값이다', (kind, options) => {
    expect(options[0].layout).toBe(defaultLayoutFor(kind as DiagramKind));
    expect(options[0].orientation).toBeUndefined();
  });

  it('마인드맵만 좌우 트리이고 종류를 모르면 계층형이다', () => {
    expect(defaultLayoutFor('mindmap')).toBe('tree');
    expect(defaultLayoutFor('flowchart')).toBe('layered');
    expect(defaultLayoutFor(null)).toBe('layered');
  });

  it.each(Object.entries(LAYOUT_OPTIONS))('%s 의 선택지 id 는 겹치지 않는다', (_, options) => {
    expect(new Set(options.map(({ id }) => id)).size).toBe(options.length);
  });

  it('tidy-tree 는 마인드맵에만 있고 마인드맵에는 compass 가 없다', () => {
    const layoutsOf = (kind: DiagramKind) => LAYOUT_OPTIONS[kind].map(({ layout }) => layout);
    expect(layoutsOf('mindmap')).toEqual(['tree', 'tidy-tree', 'tidy-tree', 'layered']);
    for (const kind of ['flowchart', 'class', 'er', 'state'] as const) {
      expect(layoutsOf(kind)).not.toContain('tidy-tree');
    }
  });

  // 등록되지 않은 이름은 오류 없이 기본 레이아웃으로 그려지고 경고만 남는다
  it.each<[DiagramKind, string]>([
    ['flowchart', 'flowchart TD\n  A --> B'],
    ['class', 'classDiagram\n  A <|-- B'],
    ['er', 'erDiagram\n  A ||--o{ B : has'],
    ['state', 'stateDiagram-v2\n  [*] --> A'],
    ['mindmap', MINDMAP],
  ])('%s 의 선택지는 모두 설치된 mermaid 가 아는 레이아웃이다', async (kind, source) => {
    const mermaid = await loadMermaid();
    mermaid.initialize({ startOnLoad: false, ...mermaidInitOptions('default', source) });
    for (const option of LAYOUT_OPTIONS[kind]) {
      const { warnings } = await mermaid.render('test', writeLayout(source, option) ?? '');
      expect(warnings, option.id).toEqual([]);
    }
  });
});

describe('한쪽 트리 실제 렌더', () => {
  const SOURCE = 'mindmap\n  root((주제))\n    가지\n      잎\n    다른 가지';

  /** 노드 도형의 가로 중심을 루트와 나머지로 나눠 돌려준다. */
  function nodeCenters(svg: string): { root: number; others: number[] } {
    const centers = [
      ...svg.matchAll(/<g class="mindmap-node ([^"]*)"[^>]*><(circle|rect)([^>]*)>/g),
    ];
    const centerOf = (shape: string, attrs: string) => {
      const read = (name: string) => Number(new RegExp(` ${name}="([^"]*)"`).exec(attrs)?.[1]);
      return shape === 'circle' ? read('cx') : read('x') + read('width') / 2;
    };
    const root = centers.filter(([, classes]) => classes.includes('section-root'));
    const others = centers.filter(([, classes]) => !classes.includes('section-root'));
    expect(root).toHaveLength(1);
    expect(others).toHaveLength(3);
    return {
      root: centerOf(root[0][2], root[0][3]),
      others: others.map(([, , shape, attrs]) => centerOf(shape, attrs)),
    };
  }

  async function renderCenters(source: string) {
    const mermaid = await loadMermaid();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      // 노드가 모두 rect·circle 로 그려지는 테마로 좌표를 읽는다. 배치는 테마와 무관하다.
      theme: 'redux',
      layout: mermaidInitOptions('default', source).layout,
      output: { cssVariables: false },
    });
    const { svg, warnings } = await mermaid.render('test', source);
    expect(warnings).toEqual([]);
    return nodeCenters(svg);
  }

  it('LR 은 루트가 맨 왼쪽, RL 은 맨 오른쪽이다 — 본문과 같은 strict 설정', async () => {
    const right = await renderCenters(writeLayout(SOURCE, RIGHT) ?? '');
    for (const center of right.others) expect(center).toBeGreaterThan(right.root);
    const left = await renderCenters(writeLayout(SOURCE, LEFT) ?? '');
    for (const center of left.others) expect(center).toBeLessThan(left.root);
  });

  it('기본값(좌우 트리)은 루트 양쪽으로 가지가 나뉜다', async () => {
    const { root, others } = await renderCenters(SOURCE);
    expect(others.some((center) => center < root)).toBe(true);
    expect(others.some((center) => center > root)).toBe(true);
  });
});

describe('findLayoutOption · describeLayout', () => {
  it('적혀 있지 않으면 기본값이다', () => {
    expect(findLayoutOption('mindmap', null)?.id).toBe('tree');
    expect(findLayoutOption('flowchart', null)?.id).toBe('layered');
  });

  it('tidy-tree 는 방향까지 맞아야 찾는다', () => {
    expect(findLayoutOption('mindmap', RIGHT)?.id).toBe('tidy-tree:LR');
    expect(findLayoutOption('mindmap', LEFT)?.id).toBe('tidy-tree:RL');
    expect(findLayoutOption('mindmap', { layout: 'tidy-tree' })).toBeNull();
    for (const orientation of ['auto', 'two-sided', 'TB', 'BT']) {
      expect(findLayoutOption('mindmap', { layout: 'tidy-tree', orientation })).toBeNull();
    }
    expect(findLayoutOption('flowchart', RIGHT)).toBeNull();
  });

  it('tidy-tree 가 아니면 남아 있는 방향을 무시하고, 옛 이름도 찾는다', () => {
    expect(findLayoutOption('mindmap', { layout: 'layered', orientation: 'LR' })?.id).toBe(
      'layered',
    );
    expect(findLayoutOption('mindmap', { layout: 'cose-bilkent' })?.id).toBe('tree');
    expect(findLayoutOption('flowchart', { layout: 'dagre' })?.id).toBe('layered');
    expect(findLayoutOption('flowchart', ELK)).toBeNull();
  });

  it('목록에 없는 tidy-tree 는 방향까지 드러낸다', () => {
    expect(describeLayout({ layout: 'tidy-tree', orientation: 'TB' })).toBe('tidy-tree TB');
    expect(describeLayout({ layout: 'tidy-tree' })).toBe('tidy-tree');
    expect(describeLayout({ layout: 'elk', orientation: 'LR' })).toBe('elk');
  });
});

describe('canonicalLayout', () => {
  it('옛 이름만 지금 이름으로 바꾸고 나머지는 그대로 둔다', () => {
    expect(canonicalLayout('flowchart', 'dagre')).toBe('layered');
    expect(canonicalLayout('mindmap', 'dagre')).toBe('layered');
    expect(canonicalLayout('mindmap', 'cose-bilkent')).toBe('tree');
    expect(canonicalLayout('flowchart', 'cose-bilkent')).toBe('cose-bilkent');
    expect(canonicalLayout('flowchart', 'elk.force')).toBe('elk.force');
  });
});

describe('readLayout', () => {
  it('config 아래의 layout 을 따옴표·주석을 떼고 읽는다', () => {
    expect(readLayout(withFrontmatter('config:', '  layout: elk'))).toEqual(ELK);
    expect(readLayout(withFrontmatter('config:', '  layout: "elk.force" # 메모'))).toEqual({
      layout: 'elk.force',
    });
    expect(
      readLayout(withFrontmatter('title: a', 'config:', '    look: classic', '    layout: elk')),
    ).toEqual(ELK);
  });

  it('tidyTree 의 방향을 함께 읽는다', () => {
    const lines = ['config:', '  tidyTree: # 방향', '    orientation: "LR" # 오른쪽'];
    expect(readLayout(withFrontmatter(...lines, '  layout: tidy-tree'))).toEqual(RIGHT);
    expect(readLayout(withFrontmatter('config:', '  layout: tidy-tree'))).toEqual({
      layout: 'tidy-tree',
    });
    expect(readLayout(withFrontmatter(...lines))).toBeNull();
  });

  it('다른 키 아래의 orientation 이나 flow 형식 방향은 읽지 않는다', () => {
    const layout = '  layout: tidy-tree';
    expect(
      readLayout(withFrontmatter('config:', layout, '  mindmap:', '    orientation: LR')),
    ).toEqual({ layout: 'tidy-tree' });
    expect(readLayout(withFrontmatter('config:', layout, '  tidyTree: {orientation: LR}'))).toEqual(
      { layout: 'tidy-tree' },
    );
  });

  it('없으면 null', () => {
    expect(readLayout(MINDMAP)).toBeNull();
    expect(readLayout(withFrontmatter('title: a'))).toBeNull();
    expect(readLayout(withFrontmatter('config:', '  look: classic'))).toBeNull();
    expect(readLayout(withFrontmatter('config:', '  layout:'))).toBeNull();
  });

  it('config 바로 아래가 아닌 layout 은 읽지 않는다', () => {
    expect(readLayout(withFrontmatter('layout: elk'))).toBeNull();
    expect(readLayout(withFrontmatter('config:', '  flowchart:', '    layout: elk'))).toBeNull();
  });

  it('flow 형식은 읽지 않는다', () => {
    expect(readLayout(withFrontmatter('config: {layout: elk}'))).toBeNull();
  });
});

describe('writeLayout — 넣기·바꾸기', () => {
  it('frontmatter 가 없으면 새로 만든다', () => {
    expect(writeLayout(MINDMAP, ELK)).toBe(withFrontmatter('config:', '  layout: elk'));
  });

  it('config 가 없으면 다른 키 뒤에 블록을 더한다', () => {
    expect(writeLayout(withFrontmatter('title: 제목'), ELK)).toBe(
      withFrontmatter('title: 제목', 'config:', '  layout: elk'),
    );
  });

  it('layout 이 없으면 기존 들여쓰기에 맞춰 넣는다', () => {
    expect(writeLayout(withFrontmatter('config:', '    look: classic'), ELK)).toBe(
      withFrontmatter('config:', '    layout: elk', '    look: classic'),
    );
  });

  it('빈 config 에는 두 칸 들여써 넣는다', () => {
    expect(writeLayout(withFrontmatter('config:', 'title: a'), ELK)).toBe(
      withFrontmatter('config:', '  layout: elk', 'title: a'),
    );
  });

  it('있던 값만 바꾸고 다른 키와 주석은 남긴다', () => {
    expect(
      writeLayout(
        withFrontmatter('title: 제목', 'config:', '  layout: elk # 메모', '  look: classic'),
        { layout: 'dagre' },
      ),
    ).toBe(withFrontmatter('title: 제목', 'config:', '  layout: dagre # 메모', '  look: classic'));
  });

  it('CRLF 코드에는 CRLF 줄을 넣는다', () => {
    const code = MINDMAP.replaceAll('\n', '\r\n');
    const written = writeLayout(code, ELK) ?? '';
    expect(written.replaceAll('\r\n', '')).not.toContain('\n');
    expect(readLayout(written)).toEqual(ELK);
    expect(writeLayout(written, null)).toBe(code);
  });
});

describe('writeLayout — 지우기(null)', () => {
  it('비게 된 config 와 frontmatter 를 함께 지운다', () => {
    expect(writeLayout(withFrontmatter('config:', '  layout: elk'), null)).toBe(MINDMAP);
  });

  it('다른 config 키가 있으면 layout 줄만 지운다', () => {
    expect(writeLayout(withFrontmatter('config:', '  layout: elk', '  look: classic'), null)).toBe(
      withFrontmatter('config:', '  look: classic'),
    );
  });

  it('title 이 있으면 frontmatter 는 남긴다', () => {
    expect(writeLayout(withFrontmatter('title: 제목', 'config:', '  layout: elk'), null)).toBe(
      withFrontmatter('title: 제목'),
    );
  });

  it('지울 layout 이 없으면 그대로 돌려준다', () => {
    const titled = withFrontmatter('title: 제목');
    expect(writeLayout(MINDMAP, null)).toBe(MINDMAP);
    expect(writeLayout(titled, null)).toBe(titled);
  });
});

describe('writeLayout — 한쪽 트리', () => {
  const rightLines = ['config:', '  layout: tidy-tree', '  tidyTree:', '    orientation: LR'];

  it('레이아웃과 방향을 함께 쓴다', () => {
    expect(writeLayout(MINDMAP, RIGHT)).toBe(withFrontmatter(...rightLines));
    expect(writeLayout(withFrontmatter('title: 제목'), RIGHT)).toBe(
      withFrontmatter('title: 제목', ...rightLines),
    );
  });

  it('있던 레이아웃을 바꾸고 방향은 그 다음 줄에 둔다', () => {
    expect(
      writeLayout(
        withFrontmatter(
          'config:',
          '    look: classic',
          '    layout: layered # 메모',
          '    curve: basis',
        ),
        LEFT,
      ),
    ).toBe(
      withFrontmatter(
        'config:',
        '    look: classic',
        '    layout: tidy-tree # 메모',
        '    tidyTree:',
        '      orientation: RL',
        '    curve: basis',
      ),
    );
  });

  it('방향만 바꾸고 주석은 남긴다', () => {
    const code = withFrontmatter(...rightLines.slice(0, 3), '    orientation: LR # 메모');
    const flipped = withFrontmatter(...rightLines.slice(0, 3), '    orientation: RL # 메모');
    expect(writeLayout(code, LEFT)).toBe(flipped);
    expect(writeLayout(flipped, RIGHT)).toBe(code);
  });

  it('tidyTree 가 비었거나 다른 키만 있으면 그 안에 방향을 넣는다', () => {
    const base = ['config:', '  layout: tidy-tree', '  tidyTree:'];
    expect(writeLayout(withFrontmatter(...base), RIGHT)).toBe(withFrontmatter(...rightLines));
    expect(writeLayout(withFrontmatter(...base, '      other: 1'), RIGHT)).toBe(
      withFrontmatter(...base, '      orientation: LR', '      other: 1'),
    );
  });

  it('다른 레이아웃으로 바꾸면 tidyTree 를 지운다', () => {
    expect(writeLayout(withFrontmatter(...rightLines), { layout: 'layered' })).toBe(
      withFrontmatter('config:', '  layout: layered'),
    );
  });

  it('기본값으로 되돌리면 비게 된 config·frontmatter 까지 지운다', () => {
    expect(writeLayout(withFrontmatter(...rightLines), null)).toBe(MINDMAP);
    expect(writeLayout(withFrontmatter('title: 제목', ...rightLines), null)).toBe(
      withFrontmatter('title: 제목'),
    );
    expect(writeLayout(withFrontmatter(...rightLines, '  look: classic'), null)).toBe(
      withFrontmatter('config:', '  look: classic'),
    );
  });

  it('tidyTree 의 다른 키는 남긴다', () => {
    const code = withFrontmatter(...rightLines, '    other: 1');
    expect(writeLayout(code, { layout: 'layered' })).toBe(
      withFrontmatter('config:', '  layout: layered', '  tidyTree:', '    other: 1'),
    );
    expect(writeLayout(code, null)).toBe(withFrontmatter('config:', '  tidyTree:', '    other: 1'));
  });

  it('CRLF 코드에는 CRLF 줄을 넣고 되돌리면 원본이 된다', () => {
    const code = MINDMAP.replaceAll('\n', '\r\n');
    const written = writeLayout(code, RIGHT) ?? '';
    expect(written).toBe(withFrontmatter(...rightLines).replaceAll('\n', '\r\n'));
    expect(readLayout(written)).toEqual(RIGHT);
    expect(writeLayout(written, null)).toBe(code);
  });

  it.each([
    ['flow 형식 tidyTree', '  tidyTree: {orientation: LR}'],
    ['다음 줄에 놓인 방향', '  tidyTree:\n    orientation:\n      LR'],
  ])('%s 는 반쯤 고치지 않고 null', (_, tidyTree) => {
    const code = withFrontmatter('config:', '  layout: tidy-tree', tidyTree);
    expect(writeLayout(code, LEFT)).toBeNull();
    expect(writeLayout(code, { layout: 'layered' })).toBeNull();
    expect(writeLayout(code, null)).toBeNull();
  });
});

describe('writeLayout — 고칠 수 없는 형태', () => {
  it.each([
    ['flow 형식 config', withFrontmatter('config: {layout: elk}')],
    ['다음 줄에 놓인 flow 형식', withFrontmatter('config:', '  {layout: elk}')],
    ['flow 형식 frontmatter', withFrontmatter('{config: {layout: elk}}')],
    ['여러 줄에 걸친 layout 값', withFrontmatter('config:', '  layout:', '    elk')],
    ['닫히지 않은 frontmatter', `---\nconfig:\n${MINDMAP}`],
  ])('%s 은 null', (_, code) => {
    expect(writeLayout(code, { layout: 'dagre' })).toBeNull();
    expect(writeLayout(code, null)).toBeNull();
  });
});

describe('writeLayout 왕복', () => {
  const sources = [
    MINDMAP,
    `\n\n${MINDMAP}\n`,
    `%% 주석\n${MINDMAP}`,
    withFrontmatter('title: 제목'),
    withFrontmatter('title: 제목', 'config:', '  look: classic'),
  ];

  it.each(sources)('쓴 값이 그대로 읽히고, 기본값으로 되돌리면 원본이 된다: %j', (source) => {
    for (const option of LAYOUT_OPTIONS.mindmap) {
      const written = writeLayout(source, option) ?? '';
      expect(findLayoutOption('mindmap', readLayout(written))).toBe(option);
      expect(detectDiagramKind(written)).toBe('mindmap');
      expect(writeLayout(written, null)).toBe(source);
    }
  });
});
