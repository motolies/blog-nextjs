'use client';

import { Button, InlineNotice, Input, Select, showToast } from '@hvy/ui';
import {
  ArrowLeft,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Maximize,
  Minimize,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import type React from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MERMAID_FONT_FAMILY, parseMermaidEditorHash } from '@/lib/mermaidBlock';
import {
  describeLayout,
  detectDiagramKind,
  findLayoutOption,
  LAYOUT_OPTIONS,
  readLayout,
  writeLayout,
} from '@/lib/mermaidLayout';
import { loadMermaid } from '@/lib/mermaidRenderer';
import {
  MERMAID_EXPORT_BACKGROUND,
  mermaidInitOptions,
  toMermaidTheme,
  withDiagramStyle,
} from '@/lib/mermaidTheme';
import { downloadBlob, downloadDataUrl } from '@/util/browserUtils';

const SAMPLE_CODES = {
  flowchart: [
    {
      name: '기본 플로우차트',
      code: `flowchart TD
    A[시작] --> B{조건 확인}
    B -->|Yes| C[처리 실행]
    B -->|No| D[대체 처리]
    C --> E[결과 저장]
    D --> E
    E --> F[완료]`,
    },
    {
      name: '의사결정 트리',
      code: `flowchart TD
    A[요청 수신] --> B{인증 확인}
    B -->|실패| C[401 반환]
    B -->|성공| D{권한 확인}
    D -->|없음| E[403 반환]
    D -->|있음| F{데이터 유효성}
    F -->|실패| G[400 반환]
    F -->|통과| H[처리 실행]
    H --> I[200 반환]`,
    },
    {
      name: '에러 처리 흐름',
      code: `flowchart LR
    A[API 호출] --> B{응답 확인}
    B -->|성공| C[데이터 처리]
    B -->|실패| D{재시도 가능?}
    D -->|Yes, 3회 미만| E[대기 후 재시도]
    E --> A
    D -->|No| F[에러 로그]
    F --> G[사용자 알림]
    C --> H[완료]`,
    },
  ],
  sequence: [
    {
      name: '옵저버 패턴',
      code: `sequenceDiagram
    participant Subject as Subject<br/>(OrderService)
    participant Observer1 as Observer 1<br/>(EmailService)
    participant Observer2 as Observer 2<br/>(PointService)
    participant Observer3 as Observer 3<br/>(InventoryService)

    Note over Subject,Observer3: 1. 옵저버 등록
    Observer1->>Subject: registerObserver()
    Observer2->>Subject: registerObserver()
    Observer3->>Subject: registerObserver()

    Note over Subject,Observer3: 2. 상태 변경 발생
    Subject->>Subject: 주문 완료 처리

    Note over Subject,Observer3: 3. 모든 옵저버에게 알림
    Subject->>Observer1: update(OrderEvent)
    Subject->>Observer2: update(OrderEvent)
    Subject->>Observer3: update(OrderEvent)

    Observer1-->>Subject: 이메일 발송 완료
    Observer2-->>Subject: 포인트 적립 완료
    Observer3-->>Subject: 재고 감소 완료`,
    },
    {
      name: 'API 인증 흐름',
      code: `sequenceDiagram
    participant C as 클라이언트
    participant G as API 게이트웨이
    participant Auth as 인증 서버
    participant S as 서비스

    C->>G: 요청 (JWT 토큰 포함)
    G->>Auth: 토큰 검증 요청
    Auth-->>G: 검증 결과
    alt 토큰 유효
        G->>S: 요청 전달
        S-->>G: 응답 데이터
        G-->>C: 200 OK
    else 토큰 만료
        G-->>C: 401 Unauthorized
        C->>Auth: 토큰 갱신 요청
        Auth-->>C: 새 Access Token
    end`,
    },
    {
      name: '주문 처리',
      code: `sequenceDiagram
    participant U as 사용자
    participant O as 주문 서비스
    participant P as 결제 서비스
    participant I as 재고 서비스

    U->>O: 주문 생성 요청
    O->>I: 재고 확인
    I-->>O: 재고 충분
    O->>P: 결제 요청
    P-->>O: 결제 완료
    O->>I: 재고 차감
    O-->>U: 주문 완료`,
    },
  ],
  classDiagram: [
    {
      name: '옵저버 패턴',
      code: `classDiagram
    class Subject {
        <<interface>>
        +registerObserver(Observer): void
        +removeObserver(Observer): void
        +notifyObservers(): void
    }

    class ConcreteSubject {
        -observers: List~Observer~
        -state: Object
        +registerObserver(Observer): void
        +removeObserver(Observer): void
        +notifyObservers(): void
        +getState(): Object
        +setState(Object): void
    }

    class Observer {
        <<interface>>
        +update(Object): void
    }

    class ConcreteObserverA {
        -subject: Subject
        +update(Object): void
    }

    class ConcreteObserverB {
        -subject: Subject
        +update(Object): void
    }

    Subject <|.. ConcreteSubject
    Observer <|.. ConcreteObserverA
    Observer <|.. ConcreteObserverB
    Subject o--> Observer : notifies
    ConcreteSubject --> Observer : "1..*"

    note for Subject "상태 변경을 알리는 주제"
    note for Observer "상태 변경에 반응하는 관찰자"`,
    },
    {
      name: '전략 패턴',
      code: `classDiagram
    class Context {
        -strategy: Strategy
        +setStrategy(Strategy): void
        +executeStrategy(): void
    }

    class Strategy {
        <<interface>>
        +execute(): void
    }

    class ConcreteStrategyA {
        +execute(): void
    }

    class ConcreteStrategyB {
        +execute(): void
    }

    Context --> Strategy
    Strategy <|.. ConcreteStrategyA
    Strategy <|.. ConcreteStrategyB

    note for Context "전략을 사용하는 컨텍스트"
    note for Strategy "알고리즘 인터페이스"`,
    },
    {
      name: '팩토리 패턴',
      code: `classDiagram
    class Creator {
        <<abstract>>
        +createProduct(): Product
        +operation(): void
    }

    class ConcreteCreatorA {
        +createProduct(): Product
    }

    class ConcreteCreatorB {
        +createProduct(): Product
    }

    class Product {
        <<interface>>
        +use(): void
    }

    class ConcreteProductA {
        +use(): void
    }

    class ConcreteProductB {
        +use(): void
    }

    Creator <|-- ConcreteCreatorA
    Creator <|-- ConcreteCreatorB
    ConcreteCreatorA ..> ConcreteProductA : creates
    ConcreteCreatorB ..> ConcreteProductB : creates
    Product <|.. ConcreteProductA
    Product <|.. ConcreteProductB`,
    },
  ],
  erDiagram: [
    {
      name: '주문 시스템',
      code: `erDiagram
    USER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    PRODUCT ||--o{ LINE_ITEM : "ordered in"

    USER {
        int id PK
        string name
        string email
    }
    ORDER {
        int id PK
        int user_id FK
        date created_at
    }
    PRODUCT {
        int id PK
        string name
        decimal price
    }
    LINE_ITEM {
        int id PK
        int order_id FK
        int product_id FK
        int quantity
    }`,
    },
    {
      name: '블로그 시스템',
      code: `erDiagram
    USER ||--o{ POST : writes
    POST ||--o{ COMMENT : has
    POST }o--o{ TAG : tagged

    USER {
        int id PK
        string username
        string email
    }
    POST {
        int id PK
        int user_id FK
        string title
        text content
        datetime created_at
    }
    COMMENT {
        int id PK
        int post_id FK
        int user_id FK
        text body
    }
    TAG {
        int id PK
        string name
    }`,
    },
    {
      name: '학생 관리',
      code: `erDiagram
    STUDENT ||--o{ ENROLLMENT : enrolls
    COURSE ||--o{ ENROLLMENT : includes
    TEACHER ||--o{ COURSE : teaches

    STUDENT {
        int id PK
        string name
        string email
        date birth_date
    }
    COURSE {
        int id PK
        int teacher_id FK
        string title
        int credits
    }
    TEACHER {
        int id PK
        string name
        string department
    }
    ENROLLMENT {
        int student_id FK
        int course_id FK
        string grade
    }`,
    },
  ],
  blockDiagram: [
    {
      name: '화면 UI 레이아웃',
      // token-exempt(22): 샘플 다이어그램 **코드 문자열** — mermaid 의 style 지시문이고
      // 색 체계는 mermaid 가 소유한다(앱 DOM 이 아니라 mermaid 가 그리는 SVG 에 적용된다).
      code: `block-beta
    columns 4

    H["헤더 (64px)"]:4

    N["사이드 메뉴 (1/4)"]:1
    C["메인 콘텐츠 영역 (3/4)"]:3

    F["푸터 (48px)"]:4

    style H fill:#333,color:#fff
    style N fill:#e1f5fe,stroke:#01579b,color:#333
    style C fill:#fff,stroke:#333,color:#333
    style F fill:#f4f4f4,color:#333`,
    },
    {
      name: '시스템 아키텍처',
      code: `block-beta
    columns 3
    title["시스템 아키텍처"]:3
    space
    block:infra:2
        web["웹 서버"]
        app["앱 서버"]
    end
    db[("데이터베이스")]
    web --> app
    app --> db`,
    },
    {
      name: 'CI/CD 파이프라인',
      code: `block-beta
    columns 5
    A["1. Push"]:1
    B["2. Build"]:1
    C["3. Test"]:1
    D["4. Staging"]:1
    E["5. Production"]:1`,
    },
  ],
  stateDiagram: [
    {
      name: '요청 처리',
      code: `stateDiagram-v2
    [*] --> 대기중
    대기중 --> 처리중 : 요청 접수
    처리중 --> 검토중 : 처리 완료
    검토중 --> 승인됨 : 승인
    검토중 --> 반려됨 : 반려
    반려됨 --> 처리중 : 재처리 요청
    승인됨 --> [*]

    state 처리중 {
        [*] --> 데이터검증
        데이터검증 --> 비즈니스로직
        비즈니스로직 --> 결과생성
        결과생성 --> [*]
    }`,
    },
    {
      name: '주문 상태',
      code: `stateDiagram-v2
    [*] --> 주문접수
    주문접수 --> 결제대기 : 주문 확인
    결제대기 --> 결제완료 : 결제 성공
    결제대기 --> 주문취소 : 결제 실패
    결제완료 --> 배송준비 : 상품 준비
    배송준비 --> 배송중 : 배송 시작
    배송중 --> 배송완료 : 배송 완료
    배송완료 --> [*]
    주문취소 --> [*]`,
    },
    {
      name: '인증 상태',
      code: `stateDiagram-v2
    [*] --> 비로그인
    비로그인 --> 로그인중 : 로그인 시도
    로그인중 --> 로그인 : 인증 성공
    로그인중 --> 비로그인 : 인증 실패
    로그인 --> 비로그인 : 로그아웃
    로그인 --> 토큰갱신중 : 토큰 만료
    토큰갱신중 --> 로그인 : 갱신 성공
    토큰갱신중 --> 비로그인 : 갱신 실패`,
    },
  ],
  mindmap: [
    {
      name: '기술 스택',
      code: `mindmap
  root((웹 서비스))
    프론트엔드
      React
      Next.js
      TypeScript
    백엔드
      Spring Boot
      REST API
    데이터
      PostgreSQL
      Redis
    운영
      Docker
      CI/CD
      모니터링`,
    },
    {
      name: '프로젝트 계획',
      code: `mindmap
  root((프로젝트))
    기획
      요구사항 정리
      일정 산정
    설계
      화면 설계
      데이터 모델
    개발
      기능 구현
      코드 리뷰
    검증
      단위 테스트
      통합 테스트
    출시
      배포
      회고`,
    },
    {
      name: '노드 모양',
      code: `mindmap
  root((노드 모양))
    기본 모양
    square[사각형]
    rounded(둥근 사각형)
    circle((원))
    hexagon{{육각형}}
    cloud)구름(
    bang))폭발((`,
    },
    {
      name: '한쪽 트리',
      code: `---
config:
  layout: tidy-tree
  tidyTree:
    orientation: LR
---
mindmap
  root((장애 대응))
    감지
      알림 수신
        지표 임계값
        오류 로그
      영향 범위 확인
    조치
      원인 분석
        최근 배포
        외부 연동
      복구
        롤백
        설정 변경
    회고
      기록 정리
      재발 방지`,
    },
  ],
};

const SAMPLE_TYPES = [
  { key: 'flowchart', label: 'Flowchart' },
  { key: 'sequence', label: 'Sequence' },
  { key: 'classDiagram', label: 'Class' },
  { key: 'erDiagram', label: 'ER Diagram' },
  { key: 'blockDiagram', label: 'Block' },
  { key: 'stateDiagram', label: 'State' },
  { key: 'mindmap', label: 'Mindmap' },
];

// 화면 맞춤(fit) 시 캔버스 가장자리에 남길 여백(px)
const FIT_PADDING = 16;

// 내보내기용 svg 복제본 생성: 프리뷰 줌/팬 스타일을 제거하고 다이어그램 고유 크기를 width/height로 명시한다.
// 배경은 복제본 맨 앞에 <rect> 로 넣는다 — 다이어그램 색이 이 배경을 전제로 하고, CSS background-color 는
// 벡터 편집기·슬라이드 도구가 무시해서 SVG 파일에는 도형으로 남겨야 한다.
const createExportSvg = (
  svgElement: SVGSVGElement,
  background: string,
): { clone: SVGSVGElement; width: number; height: number } => {
  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.style.transform = '';
  clone.style.transformOrigin = '';
  clone.style.transition = '';
  clone.style.maxWidth = '';

  const viewBox = svgElement.viewBox?.baseVal;
  let intrinsicWidth = viewBox?.width ?? 0;
  let intrinsicHeight = viewBox?.height ?? 0;
  // viewBox 원점은 음수일 수 있다(sequence·block). viewBox 가 없으면 사용자 좌표 원점(0,0)이 기준이다.
  let originX = viewBox?.x ?? 0;
  let originY = viewBox?.y ?? 0;

  if (intrinsicWidth <= 0 || intrinsicHeight <= 0) {
    const bbox = svgElement.getBBox();
    intrinsicWidth = bbox.width;
    intrinsicHeight = bbox.height;
    originX = 0;
    originY = 0;
  }

  const width = Math.ceil(intrinsicWidth);
  const height = Math.ceil(intrinsicHeight);
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  // 크기를 올림하며 생기는 가장자리 틈까지 덮도록 사방 1px 여유를 둔다.
  // fill 속성(style 을 읽지 않는 도구용)과 인라인 style(다이어그램 스타일시트보다 우선)을 함께 준다.
  const backdrop = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  backdrop.setAttribute('x', String(originX - 1));
  backdrop.setAttribute('y', String(originY - 1));
  backdrop.setAttribute('width', String(intrinsicWidth + 2));
  backdrop.setAttribute('height', String(intrinsicHeight + 2));
  backdrop.setAttribute('fill', background);
  backdrop.setAttribute('style', `fill:${background};stroke:none`);
  clone.insertBefore(backdrop, clone.firstChild);

  return { clone, width, height };
};

/** 코드에 적힌 레이아웃이 선택지에 없을 때 콤보박스가 쓰는 값. */
const UNLISTED_LAYOUT = 'unlisted';

interface LayoutControlProps {
  readonly code: string;
  readonly onCodeChange: (code: string) => void;
}

/**
 * 레이아웃 콤보박스. 값을 따로 들지 않고 코드의 frontmatter 에서 읽고 쓴다 — 코드를 직접 고치거나
 * 샘플을 바꿔도 따라가고, 코드를 글에 붙여도 고른 레이아웃이 유지된다.
 * layout 을 따르지 않는 종류(sequence·block 등)에서는 그리지 않는다.
 */
function LayoutControl({ code, onCodeChange }: LayoutControlProps) {
  const selectId = useId();
  const kind = detectDiagramKind(code);
  if (!kind) return null;

  const [defaultOption] = LAYOUT_OPTIONS[kind];
  const setting = readLayout(code);
  const selected = findLayoutOption(kind, setting);
  const options = LAYOUT_OPTIONS[kind].map(({ id, label }) => ({
    value: id,
    label: id === defaultOption.id ? `${label} · 기본` : label,
  }));
  if (!selected && setting) {
    options.push({ value: UNLISTED_LAYOUT, label: `${describeLayout(setting)} (목록에 없음)` });
  }

  // 기본값은 코드에 적지 않는다 — 고르면 frontmatter 에서 레이아웃 설정을 지운다
  const handleChange = (id: string) => {
    const option = LAYOUT_OPTIONS[kind].find((candidate) => candidate.id === id);
    if (!option) return;
    const nextCode = writeLayout(code, option.id === defaultOption.id ? null : option);
    if (nextCode === null) {
      showToast(
        '코드 맨 위 설정(---)의 형식 때문에 레이아웃을 바꿀 수 없습니다. 직접 수정해주세요.',
        'warning',
      );
      return;
    }
    onCodeChange(nextCode);
  };

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <label htmlFor={selectId} className="text-xs text-dl-fg-muted flex-shrink-0">
        레이아웃
      </label>
      <Select
        id={selectId}
        value={selected?.id ?? UNLISTED_LAYOUT}
        onValueChange={handleChange}
        placeholder="레이아웃"
        size="xs"
        options={options}
        className="w-48 min-w-0"
      />
    </div>
  );
}

export default function MermaidPage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const diagramTheme = toMermaidTheme(resolvedTheme);
  const [code, setCode] = useState(SAMPLE_CODES.flowchart[0].code);
  const [scaleMode, setScaleMode] = useState('ratio');
  const [scale, setScale] = useState(2);
  const [customWidth, setCustomWidth] = useState(1920);
  const [customHeight, setCustomHeight] = useState(1080);
  const [error, setError] = useState<string | null>(null);
  const [isClient, setIsClient] = useState(false);
  const [isMermaidReady, setIsMermaidReady] = useState(false);
  const [selectedSample, setSelectedSample] = useState('flowchart');
  const [selectedSampleIndex, setSelectedSampleIndex] = useState(0);

  const [previewZoom, setPreviewZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isEditorVisible, setIsEditorVisible] = useState(true);
  const [activeTab, setActiveTab] = useState('editor');

  const previewRef = useRef<HTMLDivElement>(null);
  const fullscreenPreviewRef = useRef<HTMLDivElement>(null);
  const mermaidRef = useRef<any>(null);
  const renderRequestIdRef = useRef(0);
  const renderQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingFitRef = useRef(false);

  const applyPreviewTransform = useCallback(
    (container: HTMLDivElement | null) => {
      const svg = container?.querySelector('svg');

      if (!svg) {
        return;
      }

      svg.style.transform = `scale(${previewZoom}) translate(${panOffset.x / previewZoom}px, ${panOffset.y / previewZoom}px)`;
      svg.style.transformOrigin = 'center center';
      svg.style.transition = isDragging ? 'none' : 'transform 0.1s ease-out';
    },
    [isDragging, panOffset.x, panOffset.y, previewZoom],
  );

  // 다이어그램이 캔버스에 여백 포함 꽉 차도록 zoom을 계산해 적용 (transform 해제 후 동기 측정으로 트랜지션 중간값 오차 방지)
  const fitToCanvas = useCallback((container: HTMLDivElement | null) => {
    const svg = container?.querySelector('svg');

    if (!svg || !container) {
      setPreviewZoom(1);
      setPanOffset({ x: 0, y: 0 });
      return;
    }

    svg.style.transition = 'none';
    svg.style.transform = 'none';
    const rect = svg.getBoundingClientRect();

    if (rect.width <= 0 || rect.height <= 0) {
      setPreviewZoom(1);
      setPanOffset({ x: 0, y: 0 });
      return;
    }

    const availWidth = Math.max(container.clientWidth - FIT_PADDING * 2, 1);
    const availHeight = Math.max(container.clientHeight - FIT_PADDING * 2, 1);
    const fitZoom = Math.min(
      Math.max(Math.min(availWidth / rect.width, availHeight / rect.height), 0.1),
      5,
    );

    // state 반영은 페인트 이후라 같은 동기 블록에서 인라인 transform을 먼저 적용해 깜빡임 방지
    svg.style.transform = `scale(${fitZoom}) translate(0px, 0px)`;
    setPreviewZoom(fitZoom);
    setPanOffset({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    setIsClient(true);
    // 본문 다이어그램의 "새 탭에서 편집"이 #code= 로 넘긴 소스를 이어받는다(없거나 깨졌으면 기본 예제 유지)
    const sharedCode = parseMermaidEditorHash(window.location.hash);
    if (sharedCode) setCode(sharedCode);
  }, []);

  // 여기서는 mermaid 를 불러오기만 한다 — 설정이 코드와 테마에 따라 달라져 렌더 직전에 initialize 한다.
  useEffect(() => {
    if (!isClient) return;
    const initMermaid = async () => {
      try {
        mermaidRef.current = await loadMermaid();
        setIsMermaidReady(true);
      } catch (e: any) {
        setError('Mermaid 초기화에 실패했습니다.');
      }
    };
    initMermaid();
  }, [isClient]);

  // 다이어그램 색은 mermaid 가 소유한다 — 테마를 따라가지 않으면 다크에서 글자가 배경에 묻힌다.
  // 색·선 두께·기본 레이아웃은 글 본문과 같은 정의(mermaidTheme)를 쓴다 — "새 탭에서 편집"으로 넘어와도 같은 그림이다.
  const renderDiagram = useCallback(
    async (container: HTMLDivElement | null) => {
      if (!mermaidRef.current || !container) return;

      const requestId = ++renderRequestIdRef.current;
      const trimmedCode = code.trim();

      if (!trimmedCode) {
        if (container.isConnected) {
          container.innerHTML = '';
        }
        if (requestId === renderRequestIdRef.current) {
          setError(null);
        }
        return;
      }

      try {
        // mermaid 설정은 전역 싱글톤이라 initialize→parse→render 를 한 줄로 세워 설정이 섞이지 않게 한다.
        // 차례가 왔을 때 이미 낡은 요청이면 그리지 않는다.
        const task = renderQueueRef.current.then(async (): Promise<string | null> => {
          if (requestId !== renderRequestIdRef.current) return null;
          mermaidRef.current.initialize({
            startOnLoad: false,
            ...mermaidInitOptions(diagramTheme, trimmedCode),
            securityLevel: 'loose',
            fontFamily: MERMAID_FONT_FAMILY,
          });
          await mermaidRef.current.parse(trimmedCode);
          const id = `mermaid-${Date.now()}`;
          const { svg } = await mermaidRef.current.render(id, trimmedCode);
          return withDiagramStyle(svg, id, diagramTheme);
        });
        renderQueueRef.current = task.catch(() => undefined);
        const svg = await task;

        if (svg === null || requestId !== renderRequestIdRef.current || !container.isConnected) {
          return;
        }

        container.innerHTML = svg;
        applyPreviewTransform(container);

        // 전체화면 전환 등으로 예약된 화면 맞춤을 렌더 완료 시점에 수행
        if (pendingFitRef.current) {
          pendingFitRef.current = false;
          fitToCanvas(container);
        }

        setError(null);
      } catch (e: any) {
        if (requestId !== renderRequestIdRef.current || !container.isConnected) {
          return;
        }

        let errorMsg = e.message || 'Mermaid 문법 오류';
        errorMsg = errorMsg.replace(/💣/g, '').replace(/Syntax error in text\s*/gi, '');
        if (errorMsg.includes('No diagram type detected')) {
          errorMsg =
            '다이어그램 타입을 인식할 수 없습니다. flowchart, sequenceDiagram 등으로 시작해주세요.';
        }
        setError(errorMsg.trim() || '문법 오류');
        container.innerHTML = '';
      }
    },
    [applyPreviewTransform, code, diagramTheme, fitToCanvas],
  );

  useEffect(() => {
    if (!mermaidRef.current || !isMermaidReady) return;

    const target = isFullscreen ? fullscreenPreviewRef.current : previewRef.current;
    if (!target) return;

    const timer = setTimeout(
      () => {
        void renderDiagram(target);
      },
      isFullscreen ? 80 : 300,
    );

    return () => clearTimeout(timer);
  }, [code, isFullscreen, isMermaidReady, renderDiagram, diagramTheme]);

  useEffect(() => {
    const target = isFullscreen ? fullscreenPreviewRef.current : previewRef.current;
    applyPreviewTransform(target);
  }, [applyPreviewTransform, isFullscreen]);

  // 화면 줌/팬과 무관하게 전체 다이어그램을 담기 위해 정규화된 복제본을 화면 밖에 붙여 캡처
  const downloadPng = async () => {
    let wrapper: HTMLDivElement | null = null;
    try {
      const { toPng } = await import('html-to-image');
      const svgElement = (
        isFullscreen ? fullscreenPreviewRef.current : previewRef.current
      )?.querySelector('svg');
      if (!svgElement) {
        showToast('다이어그램을 먼저 생성해주세요.', 'warning');
        return;
      }

      const background = MERMAID_EXPORT_BACKGROUND[diagramTheme];
      const { clone, width, height } = createExportSvg(svgElement, background);

      // display/visibility 숨김은 빈 이미지가 되므로 화면 밖 배치로 computed style을 유지
      wrapper = document.createElement('div');
      wrapper.style.position = 'fixed';
      wrapper.style.left = '-99999px';
      wrapper.style.top = '0';
      wrapper.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(clone);
      document.body.appendChild(wrapper);

      await document.fonts.ready;

      const pixelRatio =
        scaleMode === 'ratio' ? scale : Math.min(customWidth / width, customHeight / height);
      const dataUrl = await toPng(clone as any, {
        backgroundColor: background,
        width,
        height,
        pixelRatio,
      });
      downloadDataUrl(dataUrl, `mermaid-diagram-${Date.now()}.png`);
      showToast('PNG 다운로드 완료');
    } catch (e: any) {
      showToast(`다운로드 실패: ${e.message}`, 'error');
    } finally {
      wrapper?.remove();
    }
  };

  const downloadSvg = () => {
    const svgElement = (
      isFullscreen ? fullscreenPreviewRef.current : previewRef.current
    )?.querySelector('svg');
    if (!svgElement) {
      showToast('다이어그램을 먼저 생성해주세요.', 'warning');
      return;
    }
    // 화면 줌/팬 스타일이 제거된 복제본을 직렬화해 파일에 transform이 새어나가지 않도록 함
    const { clone } = createExportSvg(svgElement, MERMAID_EXPORT_BACKGROUND[diagramTheme]);
    const svgData = new XMLSerializer().serializeToString(clone);
    try {
      downloadBlob(
        new Blob([svgData], { type: 'image/svg+xml' }),
        `mermaid-diagram-${Date.now()}.svg`,
      );
      showToast('SVG 다운로드 완료');
    } catch (e: any) {
      showToast(`다운로드 실패: ${e.message}`, 'error');
    }
  };

  const handleSampleChange = (type: string) => {
    setSelectedSample(type);
    setSelectedSampleIndex(0);
    setCode(SAMPLE_CODES[type][0].code);
  };

  const handleSampleIndexChange = (indexStr: string) => {
    const index = Number(indexStr);
    setSelectedSampleIndex(index);
    setCode((SAMPLE_CODES as any)[selectedSample][index].code);
  };

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setPreviewZoom((prev) => Math.min(Math.max(prev * delta, 0.1), 5));
  }, []);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      setIsDragging(true);
      setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
    },
    [panOffset],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isDragging) return;
      setPanOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    },
    [isDragging, dragStart],
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // 현재 활성 프리뷰 컨테이너 기준으로 다이어그램을 캔버스에 꽉 차게 맞춤
  const handleResetZoom = useCallback(() => {
    fitToCanvas(isFullscreen ? fullscreenPreviewRef.current : previewRef.current);
  }, [fitToCanvas, isFullscreen]);

  // 전환 시점엔 대상 컨테이너가 아직 없으므로 화면 맞춤을 예약하고 렌더 완료 후 수행 (진입/종료 양방향)
  const toggleFullscreen = useCallback(() => {
    pendingFitRef.current = true;
    setIsFullscreen((prev) => !prev);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) toggleFullscreen();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, toggleFullscreen]);

  if (!isClient) {
    return <div className="p-4 flex justify-center items-center min-h-[50vh]">로딩 중...</div>;
  }

  const ZoomControls = () => (
    <div className="flex items-center gap-0.5">
      <Button
        variant="ghost"
        className="aspect-square p-0 h-7 w-7"
        onClick={() => setPreviewZoom((z) => Math.max(z * 0.8, 0.1))}
      >
        <ZoomOut className="h-3.5 w-3.5" />
      </Button>
      <span className="text-xs w-11 text-center">{Math.round(previewZoom * 100)}%</span>
      <Button
        variant="ghost"
        className="aspect-square p-0 h-7 w-7"
        onClick={() => setPreviewZoom((z) => Math.min(z * 1.2, 5))}
      >
        <ZoomIn className="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        className="aspect-square p-0 h-7 w-7"
        onClick={handleResetZoom}
        title="화면 맞춤"
      >
        <Crosshair className="h-3.5 w-3.5" />
      </Button>
    </div>
  );

  const DownloadControls = () => (
    <div className="flex gap-1.5 items-center flex-wrap">
      <Select
        value={scaleMode}
        onValueChange={setScaleMode}
        placeholder="배율"
        size="xs"
        options={[
          { value: 'ratio', label: '배율' },
          { value: 'custom', label: '픽셀' },
        ]}
        className="w-20"
      />

      {scaleMode === 'ratio' ? (
        <Select
          value={String(scale)}
          onValueChange={(v) => setScale(Number(v))}
          placeholder="배율"
          size="xs"
          options={[
            { value: '1', label: '1x' },
            { value: '2', label: '2x' },
            { value: '3', label: '3x' },
            { value: '4', label: '4x' },
          ]}
          className="w-16"
        />
      ) : (
        <div className="flex items-center gap-1">
          <Input
            type="number"
            value={customWidth}
            onChange={(e) => setCustomWidth(Number(e.target.value))}
            className="h-8 w-16 sm:w-20 text-xs"
            min={100}
            max={8000}
          />
          <span className="text-xs">×</span>
          <Input
            type="number"
            value={customHeight}
            onChange={(e) => setCustomHeight(Number(e.target.value))}
            className="h-8 w-16 sm:w-20 text-xs"
            min={100}
            max={8000}
          />
        </div>
      )}

      <div className="flex gap-1">
        <Button variant="primary" size="sm" onClick={downloadPng}>
          <Download className="h-3.5 w-3.5 mr-1" />
          PNG
        </Button>
        <Button variant="primary" size="sm" onClick={downloadSvg}>
          <Download className="h-3.5 w-3.5 mr-1" />
          SVG
        </Button>
      </div>
    </div>
  );

  const previewInteractionProps = {
    onWheel: handleWheel,
    onMouseDown: handleMouseDown,
    onMouseMove: handleMouseMove,
    onMouseUp: handleMouseUp,
    onMouseLeave: handleMouseUp,
  };
  // 바탕은 내보내기 배경과 같은 표면색이다 — 화면에서 본 그대로 파일에 담긴다
  const previewAreaClassName = `flex-1 overflow-hidden flex justify-center items-center bg-dl-surface border ${isDragging ? 'cursor-grabbing' : 'cursor-grab'} select-none`;

  // 일반 모드
  return (
    <>
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Button
            className="aspect-square p-0"
            variant="ghost"
            onClick={() => router.push('/util')}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl sm:text-3xl font-bold">Mermaid Editor</h1>
        </div>

        {/* 샘플 선택 */}
        <div className="border rounded-md p-3 mb-3">
          <p className="text-sm font-medium mb-2">샘플 다이어그램</p>
          <div className="flex gap-1.5 mb-2 overflow-x-auto">
            {SAMPLE_TYPES.map(({ key, label }) => (
              <button
                type="button"
                key={key}
                onClick={() => handleSampleChange(key)}
                className={`text-sm px-3 py-1 rounded-full border transition-all flex-shrink-0 whitespace-nowrap ${selectedSample === key ? 'bg-dl-primary text-dl-primary-fg border-dl-primary font-semibold' : 'hover:bg-dl-option-hover'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <Select
            value={String(selectedSampleIndex)}
            onValueChange={handleSampleIndexChange}
            placeholder="샘플 선택"
            options={(SAMPLE_CODES as any)[selectedSample].map((sample: any, index: number) => ({
              value: String(index),
              label: sample.name,
            }))}
            className="w-full sm:w-56"
          />
        </div>

        {/* 모바일 탭 전환 */}
        <div className="flex md:hidden border-b mb-3" role="tablist" aria-label="에디터 뷰 전환">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'editor'}
            aria-controls="panel-editor"
            id="tab-editor"
            onClick={() => setActiveTab('editor')}
            className={`flex-1 py-2.5 text-sm font-medium text-center border-b-2 transition-colors duration-200 ${activeTab === 'editor' ? 'border-dl-primary text-dl-primary-ink' : 'border-transparent text-dl-fg-muted hover:text-dl-fg'}`}
          >
            코드
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'preview'}
            aria-controls="panel-preview"
            id="tab-preview"
            onClick={() => setActiveTab('preview')}
            className={`flex-1 py-2.5 text-sm font-medium text-center border-b-2 transition-colors duration-200 ${activeTab === 'preview' ? 'border-dl-primary text-dl-primary-ink' : 'border-transparent text-dl-fg-muted hover:text-dl-fg'}`}
          >
            미리보기
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 h-[calc(100dvh-26rem)] min-h-[300px] md:h-[65vh]">
          {/* 에디터 영역 */}
          <div
            role="tabpanel"
            id="panel-editor"
            aria-labelledby="tab-editor"
            className={`border rounded-md p-3 flex-col min-h-0 overflow-hidden ${activeTab !== 'editor' ? 'hidden md:flex' : 'flex'}`}
          >
            <p className="font-semibold mb-2 hidden md:block">코드</p>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="flex-1 w-full font-mono text-sm resize-none border rounded p-2 outline-none focus:ring-1 focus:ring-dl-primary"
            />
          </div>

          {/* 프리뷰 영역 */}
          <div
            role="tabpanel"
            id="panel-preview"
            aria-labelledby="tab-preview"
            className={`border rounded-md p-3 flex-col min-h-0 overflow-hidden ${activeTab !== 'preview' ? 'hidden md:flex' : 'flex'}`}
          >
            {/* 헤더 */}
            <div className="flex justify-between items-center mb-2 flex-wrap gap-1">
              <p className="font-semibold hidden md:block">미리보기</p>
              <div className="flex items-center gap-1 flex-wrap min-w-0">
                <LayoutControl code={code} onCodeChange={setCode} />
                <ZoomControls />
                <Button
                  variant="ghost"
                  className="aspect-square p-0 h-7 w-7"
                  onClick={toggleFullscreen}
                  title="전체화면"
                >
                  <Maximize className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* 다운로드 컨트롤 */}
            <div className="flex justify-end mb-2">
              <DownloadControls />
            </div>

            {error && (
              <InlineNotice tone="error" live className="mb-2">
                {error}
              </InlineNotice>
            )}

            <div
              ref={previewRef}
              {...previewInteractionProps}
              className={`${previewAreaClassName} rounded`}
            />
          </div>
        </div>

        <div className="mt-4 p-3 bg-dl-option-hover rounded-md">
          <p className="text-sm font-semibold mb-1">Mermaid 문법 참고</p>
          <p className="text-sm text-dl-fg-muted">
            Mermaid는 텍스트 기반으로 다이어그램을 생성하는 도구입니다. Flowchart, Sequence Diagram,
            Class Diagram, ER Diagram, Block Diagram, State Diagram, Mindmap 등 다양한 다이어그램을
            지원합니다. 자세한 문법은{' '}
            <a
              href="https://mermaid.js.org/syntax/flowchart.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-dl-primary-ink hover:underline"
            >
              Mermaid 공식 문서
            </a>
            를 참고하세요.
          </p>
        </div>
      </div>

      {isFullscreen &&
        isClient &&
        createPortal(
          <div className="fixed inset-0 z-[1200] bg-dl-canvas flex flex-col">
            <div className="p-2 border-b flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-dl-surface shadow-sm">
              <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-start">
                <div className="flex items-center gap-2">
                  <Button className="aspect-square p-0" variant="ghost" onClick={toggleFullscreen}>
                    <Minimize className="h-5 w-5" />
                  </Button>
                  <span className="font-semibold">미리보기</span>
                  <span className="text-xs text-dl-fg-muted hidden sm:inline">(ESC로 닫기)</span>
                </div>
                <div className="sm:hidden">
                  <ZoomControls />
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                <div className="hidden sm:flex items-center gap-3">
                  <ZoomControls />
                  <div className="h-4 border-l" />
                </div>
                <LayoutControl code={code} onCodeChange={setCode} />
                <DownloadControls />
              </div>
            </div>

            {error && (
              <InlineNotice tone="error" live className="mx-4 mt-2">
                {error}
              </InlineNotice>
            )}

            <div
              ref={fullscreenPreviewRef}
              {...previewInteractionProps}
              className={`${previewAreaClassName} border-0 rounded-none`}
            />

            <div
              className={`fixed z-[1300] shadow-2xl overflow-hidden border bg-dl-surface transition-all duration-300 bottom-0 inset-x-0 rounded-t-xl sm:bottom-5 sm:right-5 sm:left-auto sm:inset-x-auto sm:rounded-lg ${isEditorVisible ? 'sm:w-[420px]' : 'w-auto sm:w-auto'}`}
              style={{ maxHeight: isEditorVisible ? '45vh' : 'auto' }}
            >
              <div className="flex items-center px-3 py-2 border-b bg-dl-grid-header">
                <span className="text-sm font-bold flex-1">코드</span>
                <Button
                  variant="ghost"
                  className="aspect-square p-0 h-6 w-6"
                  onClick={() => setIsEditorVisible(!isEditorVisible)}
                >
                  {isEditorVisible ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
              {isEditorVisible && (
                <textarea
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full font-mono text-xs p-3 resize-none border-none outline-none"
                  style={{ height: 'calc(45vh - 40px)' }}
                />
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
