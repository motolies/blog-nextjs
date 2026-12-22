/**
 * mermaid 레이아웃 선택의 순수 로직 — DOM·mermaid 에 의존하지 않아 node 환경에서 단위 테스트한다.
 *
 * 레이아웃의 단일 출처는 코드의 frontmatter 다(`config.layout`, 한쪽 트리는 `config.tidyTree.orientation` 까지). 에디터 콤보박스는 여기서 읽고 쓰므로,
 * 코드를 글 본문에 그대로 붙여도 같은 그림이 나온다.
 */

/** layout 설정을 따르는 다이어그램 종류. sequence·block 등은 자체 배치를 써서 다루지 않는다. */
export type DiagramKind = 'flowchart' | 'class' | 'er' | 'state' | 'mindmap';

/** 선택지로 내놓는 레이아웃 이름(mermaid 에 등록된 이름 그대로). */
export type MermaidLayout = 'layered' | 'compass' | 'swimlane' | 'tree' | 'tidy-tree';

/** frontmatter 에 적힌 레이아웃. orientation 은 `tidyTree.orientation` 이고 tidy-tree 만 따른다. */
export interface LayoutSetting {
  readonly layout: string;
  readonly orientation?: string;
}

/** 콤보박스 선택지. 같은 layout 이 방향만 달리해 여러 번 나오므로 id 로 구분한다. */
export interface LayoutOption extends LayoutSetting {
  readonly id: string;
  readonly layout: MermaidLayout;
  readonly label: string;
}

const KIND_BY_KEYWORD: ReadonlyMap<string, DiagramKind> = new Map([
  ['flowchart', 'flowchart'],
  ['graph', 'flowchart'],
  ['classDiagram', 'class'],
  ['classDiagram-v2', 'class'],
  ['erDiagram', 'er'],
  ['stateDiagram', 'state'],
  ['stateDiagram-v2', 'state'],
  ['mindmap', 'mindmap'],
]);

const LAYERED: LayoutOption = { id: 'layered', layout: 'layered', label: '계층형 (Layered)' };
const COMPASS: LayoutOption = { id: 'compass', layout: 'compass', label: '격자형 (Compass)' };
const SWIMLANE: LayoutOption = { id: 'swimlane', layout: 'swimlane', label: '레인 (Swimlane)' };
const TREE: LayoutOption = { id: 'tree', layout: 'tree', label: '좌우 트리 (Tree)' };
const TREE_RIGHT: LayoutOption = {
  id: 'tidy-tree:LR',
  layout: 'tidy-tree',
  orientation: 'LR',
  label: '한쪽 트리 → (Tidy Tree)',
};
const TREE_LEFT: LayoutOption = {
  id: 'tidy-tree:RL',
  layout: 'tidy-tree',
  orientation: 'RL',
  label: '한쪽 트리 ← (Tidy Tree)',
};
const GRAPH_OPTIONS: readonly LayoutOption[] = [LAYERED, COMPASS];

/**
 * 종류별 레이아웃 선택지. 첫 항목이 기본값이다.
 * mermaid 13 에 내장된 것과 `loadMermaid`(mermaidRenderer.ts)가 등록하는 tidy-tree 만 넣는다. ELK 계열
 * (`elk`, `elk.*`)·`grid` 는 등록하지 않았고, 그런 이름은 오류 없이 기본 레이아웃으로 그려진다.
 *
 * - swimlane 은 flowchart 에서만 레인을 그린다.
 * - tidy-tree 는 마인드맵의 한쪽 방향(LR·RL)만 내놓는다. 방향을 정하지 않으면 tree 와, TB 는 layered 와
 *   거의 같은 그림이다.
 * - 마인드맵에 compass 를 넣지 않는다 — 가지가 서로 겹쳐 읽기 어렵다.
 */
export const LAYOUT_OPTIONS: Readonly<Record<DiagramKind, readonly LayoutOption[]>> = {
  flowchart: [...GRAPH_OPTIONS, SWIMLANE],
  class: GRAPH_OPTIONS,
  er: GRAPH_OPTIONS,
  state: GRAPH_OPTIONS,
  mindmap: [TREE, TREE_RIGHT, TREE_LEFT, LAYERED],
};

/** 종류별 기본 레이아웃. 마인드맵만 좌우 트리이고, 종류를 모르면 계층형으로 본다. */
export function defaultLayoutFor(kind: DiagramKind | null): MermaidLayout {
  return kind === 'mindmap' ? 'tree' : 'layered';
}

/**
 * 옛 레이아웃 이름을 지금 이름으로 바꾼다 — mermaid 가 같은 엔진으로 처리하는 별칭이다. 이미 써 둔 글의
 * `layout: dagre` 가 콤보박스에서 목록에 없는 값으로 보이지 않게 한다. 별칭이 아니면 그대로 돌려준다.
 */
export function canonicalLayout(kind: DiagramKind, layout: string): string {
  if (layout === 'dagre') return 'layered';
  if (kind === 'mindmap' && layout === 'cose-bilkent') return 'tree';
  return layout;
}

/** tidy-tree 가 아니면 방향은 그림에 영향이 없으므로 뗀다. 옛 레이아웃 이름도 지금 이름으로 맞춘다. */
function normalizeSetting(kind: DiagramKind, setting: LayoutSetting): LayoutSetting {
  const layout = canonicalLayout(kind, setting.layout);
  return layout === 'tidy-tree' ? { layout, orientation: setting.orientation } : { layout };
}

/** 코드에 적힌 레이아웃에 해당하는 선택지. 적혀 있지 않으면 기본값이고, 목록에 없는 조합이면 null. */
export function findLayoutOption(
  kind: DiagramKind,
  setting: LayoutSetting | null,
): LayoutOption | null {
  const options = LAYOUT_OPTIONS[kind];
  if (!setting) return options[0];
  const { layout, orientation } = normalizeSetting(kind, setting);
  return (
    options.find((option) => option.layout === layout && option.orientation === orientation) ?? null
  );
}

/** 목록에 없는 레이아웃을 콤보박스에 보여 줄 이름 — tidy-tree 는 방향까지 드러낸다. */
export function describeLayout({ layout, orientation }: LayoutSetting): string {
  return layout === 'tidy-tree' && orientation ? `${layout} ${orientation}` : layout;
}

/** 줄 단위로 나눈 코드에서 여는·닫는 `---` 의 줄 번호. */
interface Fences {
  readonly open: number;
  readonly close: number;
}

/** 줄 끝의 CR 을 남긴 채 나눈다 — 다시 합쳤을 때 손대지 않은 줄이 그대로 남는다. */
function splitLines(code: string): string[] {
  return code.split('\n');
}

function indentOf(line: string): string {
  return /^[ \t]*/.exec(line)?.[0] ?? '';
}

/** 빈 줄도 YAML 주석도 아닌, 키나 값이 있는 줄인지 본다. */
function isContent(line: string): boolean {
  const text = line.trim();
  return text !== '' && !text.startsWith('#');
}

/**
 * frontmatter 경계를 찾는다. 없으면 null, 열리기만 하고 닫히지 않았으면 'unclosed'.
 * 에디터는 앞뒤 공백을 잘라 렌더하므로 앞의 빈 줄은 건너뛴다.
 */
function findFences(lines: readonly string[]): Fences | 'unclosed' | null {
  const open = lines.findIndex((line) => line.trim() !== '');
  if (open < 0 || lines[open].trim() !== '---') return null;
  const fence = `${indentOf(lines[open])}---`;
  const close = lines.findIndex((line, index) => index > open && line.trimEnd() === fence);
  return close < 0 ? 'unclosed' : { open, close };
}

/** 첫 키워드로 다이어그램 종류를 판별한다. layout 을 따르지 않는 종류와 알 수 없는 코드는 null. */
export function detectDiagramKind(code: string): DiagramKind | null {
  const lines = splitLines(code);
  const fences = findFences(lines);
  if (fences === 'unclosed') return null;
  const body = (fences ? lines.slice(fences.close + 1) : lines)
    .join('\n')
    .replace(/%%\{[\s\S]*?\}%%/g, '')
    .replace(/%%.*$/gm, '');
  const keyword = /^\s*([A-Za-z][\w-]*)/.exec(body)?.[1];
  return (keyword && KIND_BY_KEYWORD.get(keyword)) || null;
}

/** 줄을 `키: 값 # 주석` 으로 나눈 결과. head 는 콜론까지, comment 는 앞 공백과 CR 을 포함한다. */
interface KeyLine {
  readonly key: string;
  readonly head: string;
  readonly value: string;
  readonly comment: string;
}

function parseKeyLine(line: string): KeyLine | null {
  const match =
    /^([ \t]*(["']?)([\w.-]+)\2[ \t]*:)(?:[ \t]+("[^"]*"|'[^']*'|[^\s#].*?))??([ \t]+#.*|\s*)$/.exec(
      line,
    );
  if (!match) return null;
  return { head: match[1], key: match[3], value: match[4] ?? '', comment: match[5] };
}

/** 들여쓰기가 같은 키들이 모인 블록. to 는 포함하지 않는다. */
interface Block {
  readonly from: number;
  readonly to: number;
  readonly indent: string;
}

type KeyPath = readonly [string, ...string[]];

const LAYOUT_PATH: KeyPath = ['config', 'layout'];
const ORIENTATION_PATH: KeyPath = ['config', 'tidyTree', 'orientation'];

/**
 * from~to 줄을 블록 형식 매핑으로 본다. 비어 있으면 emptyIndent 를 들여쓰기로 삼는다.
 * flow 형식(`{…}`)처럼 줄 단위로 안전하게 고칠 수 없는 형태면 null.
 */
function toBlock(
  lines: readonly string[],
  from: number,
  to: number,
  emptyIndent: string,
): Block | null {
  const first = lines.findIndex((line, index) => index >= from && index < to && isContent(line));
  if (first < 0) return { from, to, indent: emptyIndent };
  return parseKeyLine(lines[first]) ? { from, to, indent: indentOf(lines[first]) } : null;
}

/** 블록의 바로 아래 단계에서 키가 있는 줄을 찾는다. */
function findKey(lines: readonly string[], block: Block, key: string): number | null {
  for (let index = block.from; index < block.to; index += 1) {
    if (!isContent(lines[index]) || indentOf(lines[index]) !== block.indent) continue;
    if (parseKeyLine(lines[index])?.key === key) return index;
  }
  return null;
}

/** 키 아래에 딸린 블록. 키와 같은 줄에 값이 있거나(`config: {…}`) 블록 형식이 아니면 null. */
function childBlock(lines: readonly string[], parent: Block, keyLine: number): Block | null {
  if (parseKeyLine(lines[keyLine])?.value) return null;
  let to = keyLine + 1;
  while (
    to < parent.to &&
    (!isContent(lines[to]) || indentOf(lines[to]).length > parent.indent.length)
  ) {
    to += 1;
  }
  return toBlock(lines, keyLine + 1, to, `${parent.indent}  `);
}

/** 이 줄만 고치거나 지워도 되는 한 줄짜리 스칼라인지 본다. 여러 줄에 걸친 값·앵커 등은 아니다. */
function isPlainScalar(lines: readonly string[], block: Block, keyLine: number): boolean {
  const next = lines.findIndex(
    (line, index) => index > keyLine && index < block.to && isContent(line),
  );
  const continues = next >= 0 && indentOf(lines[next]).length > block.indent.length;
  return !continues && !/^[{[|>&*!]/.test(parseKeyLine(lines[keyLine])?.value ?? '');
}

/**
 * 경로를 따라 내려간 결과. blocks 는 거쳐 온 블록(바깥부터), keyLines 는 그 안에서 찾은 키의 줄이다.
 * 경로 끝까지 찾았으면 keyLines 의 길이가 경로와 같고, 중간에 없으면 그만큼 짧다.
 */
interface Located {
  readonly blocks: readonly [Block, ...Block[]];
  readonly keyLines: readonly number[];
}

/** frontmatter 안에서 키 경로를 찾는다. 줄 단위로 안전하게 고칠 수 없는 형태를 만나면 null. */
function locate(lines: readonly string[], fences: Fences, path: KeyPath): Located | null {
  const top = toBlock(lines, fences.open + 1, fences.close, indentOf(lines[fences.open]));
  if (!top) return null;
  const blocks: [Block, ...Block[]] = [top];
  const keyLines: number[] = [];
  let block = top;
  for (const [depth, key] of path.entries()) {
    const keyLine = findKey(lines, block, key);
    if (keyLine === null) break;
    keyLines.push(keyLine);
    if (depth === path.length - 1) {
      if (!isPlainScalar(lines, block, keyLine)) return null;
      break;
    }
    const child = childBlock(lines, block, keyLine);
    if (!child) return null;
    blocks.push(child);
    block = child;
  }
  return { blocks, keyLines };
}

/** 경로에 있는 값을 읽는다. 없거나, 비었거나, 블록 형식이 아니면 null. */
function readValue(lines: readonly string[], fences: Fences, path: KeyPath): string | null {
  const keyLine = locate(lines, fences, path)?.keyLines[path.length - 1];
  if (keyLine === undefined) return null;
  const value = parseKeyLine(lines[keyLine])?.value ?? '';
  return value.replace(/^(["'])(.*)\1$/, '$2') || null;
}

/**
 * 경로의 값을 넣거나 바꾼다. 없는 단계는 만들어 넣는다 — 맨 바깥 키는 frontmatter 끝에, 안쪽 키는 부모 바로
 * 아래에 둔다. 형제 키 after 가 있으면 그 다음 줄에 둔다.
 */
function setValue(
  lines: readonly string[],
  fences: Fences,
  path: KeyPath,
  value: string,
  after?: string,
): string[] | null {
  const located = locate(lines, fences, path);
  if (!located) return null;
  const { blocks, keyLines } = located;
  const next = [...lines];
  const found = keyLines.length;

  if (found === path.length) {
    const line = keyLines[found - 1];
    const parsed = parseKeyLine(lines[line]);
    if (!parsed) return null;
    next[line] = `${parsed.head} ${value}${parsed.comment}`;
    return next;
  }

  const eol = lines[fences.open].endsWith('\r') ? '\r' : '';
  const block = blocks[found];
  const added = path.slice(found).map((key, index, rest) => {
    const indent = block.indent + '  '.repeat(index);
    return `${indent}${key}:${index === rest.length - 1 ? ` ${value}` : ''}${eol}`;
  });
  const sibling = after === undefined ? null : findKey(lines, block, after);
  const parentLine = found === 0 ? fences.close : keyLines[found - 1] + 1;
  next.splice(sibling === null ? parentLine : sibling + 1, 0, ...added);
  return next;
}

/** 경로의 줄을 지우고, 그 결과 비게 된 상위 키와 frontmatter 도 함께 지운다. */
function removeValue(lines: readonly string[], fences: Fences, path: KeyPath): string[] | null {
  const located = locate(lines, fences, path);
  if (!located) return null;
  const { blocks, keyLines } = located;
  if (keyLines.length < path.length) return [...lines];

  const removed = new Set([keyLines[path.length - 1]]);
  const isEmptied = ({ from, to }: Block) =>
    lines.slice(from, to).every((line, offset) => removed.has(from + offset) || line.trim() === '');
  for (let depth = path.length - 1; depth > 0 && isEmptied(blocks[depth]); depth -= 1) {
    removed.add(keyLines[depth - 1]);
  }
  if (isEmptied(blocks[0])) {
    return lines.filter((_, index) => index < fences.open || index > fences.close);
  }
  return lines.filter((_, index) => !removed.has(index));
}

/** frontmatter 에 적힌 레이아웃을 읽는다. `config.layout` 이 없거나 블록 형식이 아니면 null. */
export function readLayout(code: string): LayoutSetting | null {
  const lines = splitLines(code);
  const fences = findFences(lines);
  if (!fences || fences === 'unclosed') return null;
  const layout = readValue(lines, fences, LAYOUT_PATH);
  if (!layout) return null;
  const orientation = readValue(lines, fences, ORIENTATION_PATH);
  return orientation ? { layout, orientation } : { layout };
}

/**
 * frontmatter 의 레이아웃을 넣거나 바꾼다. setting 이 null 이면 지운다. 방향이 없는 레이아웃으로 바꾸면
 * 남아 있던 `tidyTree.orientation` 도 지운다. 다른 키와 다이어그램 본문은 건드리지 않는다.
 * 안전하게 고칠 수 없는 형태면 null 을 돌려주고 호출부가 사용자에게 알린다.
 */
export function writeLayout(code: string, setting: LayoutSetting | null): string | null {
  type Edit = (lines: readonly string[], fences: Fences) => string[] | null;
  const orientation = setting?.orientation;
  const edits: readonly Edit[] = [
    (lines, fences) =>
      setting
        ? setValue(lines, fences, LAYOUT_PATH, setting.layout)
        : removeValue(lines, fences, LAYOUT_PATH),
    (lines, fences) =>
      orientation
        ? setValue(lines, fences, ORIENTATION_PATH, orientation, 'layout')
        : removeValue(lines, fences, ORIENTATION_PATH),
  ];

  let lines = splitLines(code);
  if (setting && !findFences(lines)) {
    const eol = code.includes('\r\n') ? '\r' : '';
    lines = [`---${eol}`, `---${eol}`, ...lines];
  }
  for (const edit of edits) {
    const fences = findFences(lines);
    if (fences === 'unclosed') return null;
    if (!fences) break;
    const edited = edit(lines, fences);
    if (!edited) return null;
    lines = edited;
  }
  return lines.join('\n');
}
