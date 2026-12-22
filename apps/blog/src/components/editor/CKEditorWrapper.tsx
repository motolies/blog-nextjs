import { CKEditor } from '@ckeditor/ckeditor5-react';
import { showToast } from '@hvy/ui';
// MarkdownGfm* 은 통합 ckeditor5 패키지가 재수출한다 — 단독 @ckeditor/ckeditor5-markdown-gfm 을
// 따로 의존하면 코어 버전이 갈라져 ckeditor-duplicated-modules 가 난다(pnpm 격리에서 실제 발생).
import {
  Alignment,
  Autoformat,
  AutoImage,
  Autosave,
  BlockQuote,
  Bold,
  ButtonView,
  ClassicEditor,
  Code,
  CodeBlock,
  Emoji,
  Essentials,
  FindAndReplace,
  FontBackgroundColor,
  FontColor,
  FontFamily,
  FontSize,
  GeneralHtmlSupport,
  Heading,
  Highlight,
  HorizontalLine,
  HtmlComment,
  HtmlEmbed,
  IconSource,
  ImageBlock,
  ImageCaption,
  ImageInline,
  ImageInsert,
  ImageInsertViaUrl,
  ImageResize,
  ImageStyle,
  ImageTextAlternative,
  ImageToolbar,
  ImageUpload,
  Indent,
  IndentBlock,
  Italic,
  Link,
  LinkImage,
  List,
  ListProperties,
  MarkdownGfmDataProcessor,
  MarkdownGfmHtmlToMd,
  MarkdownGfmMdToHtml,
  MediaEmbed,
  Mention,
  Paragraph,
  PasteFromOffice,
  RemoveFormat,
  ShowBlocks,
  SourceEditing,
  SpecialCharacters,
  SpecialCharactersArrows,
  SpecialCharactersCurrency,
  SpecialCharactersEssentials,
  SpecialCharactersLatin,
  SpecialCharactersMathematical,
  SpecialCharactersText,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  TableCaption,
  TableCellProperties,
  TableColumnResize,
  TableLayout,
  TableProperties,
  TableToolbar,
  TextTransformation,
  TodoList,
  Underline,
  WordCount,
} from 'ckeditor5';
import translations from 'ckeditor5/translations/ko.js';
import { useEffect, useRef, useState } from 'react';
import 'ckeditor5/ckeditor5.css';
import { normalizeCodeBlockClasses } from '@/lib/mermaidBlock';
import { sanitizeThemeHostileStyles } from '@/util/contentStyleSanitizer';

/**
 * 코드블록 언어 목록. 첫 항목이 미지정 블록의 기본값이다.
 * 여기 없는 언어 클래스는 에디터가 plaintext 로 읽고 GHS 가 원래 클래스만 덧붙여 보존한다
 * (`language-plaintext language-X`) — mermaid 를 넣은 이유가 이것이다.
 */
const CODE_BLOCK_LANGUAGES = [
  { language: 'plaintext', label: 'Plain text' },
  { language: 'javascript', label: 'JavaScript' },
  { language: 'typescript', label: 'TypeScript' },
  { language: 'python', label: 'Python' },
  { language: 'java', label: 'Java' },
  { language: 'css', label: 'CSS' },
  { language: 'html', label: 'HTML' },
  { language: 'sql', label: 'SQL' },
  { language: 'shell', label: 'Shell' },
  { language: 'json', label: 'JSON' },
  { language: 'xml', label: 'XML' },
  { language: 'yaml', label: 'YAML' },
  { language: 'mermaid', label: 'Mermaid' },
] as const;

const CODE_BLOCK_LANGUAGE_IDS = CODE_BLOCK_LANGUAGES.map((entry) => entry.language);

/**
 * 에디터에 넣기 직전의 본문 정리 — 과거 글의 `language-plaintext language-X` 이중 클래스를
 * 단일 클래스로 바꿔, 에디터가 X 를 언어로 인식하게 한다(그대로 두면 plaintext 로 읽혀
 * 마크다운 모드 왕복 시 X 가 사라진다). 저장하면 정리된 형태로 반영된다.
 */
function toEditorData(data: string | undefined): string {
  return normalizeCodeBlockClasses(data ?? '', CODE_BLOCK_LANGUAGE_IDS);
}

interface EditorInitErrorProps {
  message: string;
}

function EditorInitError({ message }: EditorInitErrorProps) {
  return (
    <div
      className="rounded-lg border border-dl-danger-border bg-dl-danger-bg px-4 py-3 text-sm text-dl-danger-ink"
      role="alert"
    >
      <p className="font-semibold">에디터 초기화에 실패했습니다.</p>
      <p className="mt-1 text-dl-danger-ink">{message}</p>
    </div>
  );
}

interface CreateEditorConfigParams {
  defaultData: string;
  imageUploadAdapter: (loader: unknown) => unknown;
  uploadServer: (editor: unknown, file: File) => Promise<void>;
  onChangeDataRef: React.MutableRefObject<
    (data: string, options?: { shouldSave?: boolean; trigger?: string }) => void
  >;
}

function createEditorConfig({
  defaultData,
  imageUploadAdapter,
  uploadServer,
  onChangeDataRef,
}: CreateEditorConfigParams) {
  // biome-ignore lint/complexity/useArrowFunction: CKEditor 가 플러그인을 new 로 인스턴스화한다 — 화살표 함수는 생성자가 될 수 없다
  const customImageUploadPlugin = function (editor: any) {
    editor.plugins.get('FileRepository').createUploadAdapter = (loader: unknown) => {
      return imageUploadAdapter(loader);
    };
  };

  // 클립보드에 text/plain만 있는 붙여넣기(마크다운 원문 복사 등)를 GFM으로 해석해 리치 콘텐츠로 변환하는 플러그인.
  // PasteFromMarkdownExperimental은 span 래핑 HTML까지 마크다운으로 재해석해 에디터 내부 복사 서식(fontColor 등)을
  // 유실시키는 부작용이 있어, 공개 API(MarkdownGfmDataProcessor)로 text/plain 전용 변환만 직접 구현한다.
  // biome-ignore lint/complexity/useArrowFunction: CKEditor 가 플러그인을 new 로 인스턴스화한다 — 화살표 함수는 생성자가 될 수 없다
  const markdownPastePlugin = function (editor: any) {
    const gfmProcessor = new MarkdownGfmDataProcessor(editor.data.viewDocument);
    let shiftPressed = false;
    editor.editing.view.document.on('keydown', (_evt: unknown, data: any) => {
      shiftPressed = data.shiftKey;
    });
    editor.plugins
      .get('ClipboardPipeline')
      .on('inputTransformation', (_evt: unknown, data: any) => {
        // Shift 붙여넣기(서식 없이 붙여넣기 의도)·에디터 내부 복사·HTML 클립보드는 변환하지 않는다
        if (shiftPressed || data.sourceEditorId || data.dataTransfer.getData('text/html')) {
          return;
        }
        const plainText = data.dataTransfer.getData('text/plain');
        if (plainText) {
          data.content = gfmProcessor.toView(plainText);
        }
      });
  };

  // 외부(MD 뷰어, 웹페이지 등)에서 복사한 콘텐츠의 테마 적대적 인라인 스타일을 붙여넣기 시점에 제거하는 플러그인.
  // - PasteFromOffice(high)와 파이프라인 최종 변환(low) 사이의 기본 우선순위에서 실행.
  // - 에디터 내부 복사(sourceEditorId 존재)는 툴바로 설정한 의도된 서식이므로 정화하지 않는다.
  // biome-ignore lint/complexity/useArrowFunction: CKEditor 가 플러그인을 new 로 인스턴스화한다 — 화살표 함수는 생성자가 될 수 없다
  const pasteSanitizerPlugin = function (editor: any) {
    editor.plugins
      .get('ClipboardPipeline')
      .on('inputTransformation', (_evt: unknown, data: any) => {
        if (data.sourceEditorId || data.content.isEmpty) {
          return;
        }
        const processor = editor.data.htmlProcessor;
        const doc = new DOMParser().parseFromString(processor.toData(data.content), 'text/html');
        sanitizeThemeHostileStyles(doc.body);
        data.content = processor.toView(doc.body.innerHTML);
      });
  };

  // 파일 업로드 진행 중 여부 확인. 소스/마크다운 편집 전환 시 업로드 중 콘텐츠가 깨지는 것을 막는 가드
  const hasPendingUploads = (editor: any) => {
    return editor.plugins.get('FileRepository').loaders.length > 0;
  };

  // HTML 소스 편집 버튼 교체 플러그인. 내장 sourceEditing 버튼은 autosave 대기(pending action) 중
  // 비활성화되어 편집 후 waitingTime(30초) 동안 누를 수 없으므로, pending action과 무관하게 동작하는
  // 버튼으로 교체한다. 단, 파일 업로드 진행 중에는 전환을 차단한다.
  // biome-ignore lint/complexity/useArrowFunction: CKEditor 가 플러그인을 new 로 인스턴스화한다 — 화살표 함수는 생성자가 될 수 없다
  const htmlSourceEditingButtonPlugin = function (editor: any) {
    editor.ui.componentFactory.add('htmlSourceEditing', (locale: any) => {
      const sourceEditing = editor.plugins.get('SourceEditing');
      const buttonView = new ButtonView(locale) as any;
      buttonView.set({
        label: 'HTML 소스 편집',
        icon: IconSource,
        tooltip: true,
        isToggleable: true,
      });
      buttonView.bind('isOn').to(sourceEditing, 'isSourceEditingMode');
      buttonView
        .bind('isEnabled')
        .to(
          sourceEditing,
          'isEnabled',
          editor,
          'isReadOnly',
          (isEnabled: boolean, isReadOnly: boolean) => isEnabled && !isReadOnly,
        );
      buttonView.on('execute', () => {
        if (!sourceEditing.isSourceEditingMode && hasPendingUploads(editor)) {
          showToast('파일 업로드가 진행 중입니다. 업로드 완료 후 다시 시도해주세요.', 'warning');
          return;
        }
        sourceEditing.isSourceEditingMode = !sourceEditing.isSourceEditingMode;
      });
      return buttonView;
    });
  };

  // 마크다운 소스 편집 토글 플러그인. 내장 SourceEditing과 동일한 UX로 본문을 GFM 마크다운으로
  // 변환해 textarea에서 편집하고, 복귀 시 HTML로 되돌린다.
  // - 변환은 공개 API(MarkdownGfmHtmlToMd/MarkdownGfmMdToHtml) 사용.
  // - textarea 값이 진입 시점 스냅샷과 같으면 setData를 생략해 GFM 미지원 서식(글자색·표 속성 등) 손실을 방지.
  // - 모드 활성 중 editor.getData() 호출(Ctrl+S·미리보기·autosave) 시 편집분을 먼저 커밋(내장 SourceEditing 패턴).
  // - 내장 SourceEditing과 상호배제: 마크다운 모드 중 소스 편집 비활성화, 소스 편집 중 마크다운 버튼 비활성화.
  // biome-ignore lint/complexity/useArrowFunction: CKEditor 가 플러그인을 new 로 인스턴스화한다 — 화살표 함수는 생성자가 될 수 없다
  const markdownSourceEditingPlugin = function (editor: any) {
    const LOCK_ID = 'markdown-source-editing';
    // 마크다운 로고 SVG (패키지에 IconMarkdown이 없어 커스텀 아이콘 사용)
    const markdownIcon =
      '<svg viewBox="0 0 208 128" xmlns="http://www.w3.org/2000/svg"><path d="M15 10h178a5 5 0 0 1 5 5v98a5 5 0 0 1-5 5H15a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5zm0-10C6.7 0 0 6.7 0 15v98c0 8.3 6.7 15 15 15h178c8.3 0 15-6.7 15-15V15c0-8.3-6.7-15-15-15H15z"/><path d="M30 98V30h20l20 25 20-25h20v68H90V59L70 84 50 59v39zm125 0-30-33h20V30h20v35h20z"/></svg>';
    const htmlToMd = new MarkdownGfmHtmlToMd();
    const mdToHtml = new MarkdownGfmMdToHtml();
    let wrapper: HTMLElement | null = null;
    let textarea: HTMLTextAreaElement | null = null;
    let snapshot = '';
    let isActive = false;

    // textarea 편집분이 스냅샷과 다를 때만 HTML로 변환해 에디터 데이터에 반영
    const commitPendingChanges = () => {
      if (!textarea || textarea.value === snapshot) {
        return;
      }
      snapshot = textarea.value;
      editor.data.set(mdToHtml.parse(snapshot), { batchType: { isUndoable: true } });
    };

    // 마크다운 편집 모드 진입: 편집영역을 숨기고 같은 자리에 textarea를 표시
    const enterMarkdownMode = () => {
      const editingView = editor.editing.view;
      const domRoot = editingView.getDomRoot();
      if (!domRoot?.parentElement) {
        return;
      }
      if (hasPendingUploads(editor)) {
        showToast('파일 업로드가 진행 중입니다. 업로드 완료 후 다시 시도해주세요.', 'warning');
        return;
      }
      snapshot = htmlToMd.parse(editor.getData());
      textarea = document.createElement('textarea');
      textarea.rows = 1;
      textarea.setAttribute('aria-label', '마크다운 편집 영역');
      textarea.value = snapshot;
      wrapper = document.createElement('div');
      wrapper.className = 'ck-source-editing-area';
      wrapper.dataset.value = snapshot;
      wrapper.appendChild(textarea);
      // 내장 소스 편집과 동일한 autogrow 방식: data-value(::after)로 높이 확보
      textarea.addEventListener('input', () => {
        if (wrapper && textarea) {
          wrapper.dataset.value = textarea.value;
          editor.ui.update();
        }
      });
      editingView.change((writer: any) => {
        writer.addClass('ck-hidden', editingView.document.getRoot());
      });
      domRoot.parentElement.insertBefore(wrapper, domRoot.nextSibling);
      editor.ui.focusTracker.add(textarea);
      editor.enableReadOnlyMode(LOCK_ID);
      editor.plugins.get('SourceEditing').forceDisabled(LOCK_ID);
      isActive = true;
      textarea.focus();
    };

    // 마크다운 편집 모드 종료: 편집분 커밋 후 원래 편집영역 복원
    const exitMarkdownMode = () => {
      const editingView = editor.editing.view;
      commitPendingChanges();
      if (wrapper) {
        if (textarea) {
          editor.ui.focusTracker.remove(textarea);
        }
        wrapper.remove();
        wrapper = null;
        textarea = null;
      }
      editingView.change((writer: any) => {
        writer.removeClass('ck-hidden', editingView.document.getRoot());
      });
      editor.disableReadOnlyMode(LOCK_ID);
      editor.plugins.get('SourceEditing').clearForceDisabled(LOCK_ID);
      isActive = false;
      editor.editing.view.focus();
    };

    // 모드 활성 중 getData() 호출 시(저장·미리보기·autosave) 마크다운 편집분을 먼저 반영
    editor.data.on(
      'get',
      () => {
        if (isActive) {
          commitPendingChanges();
        }
      },
      { priority: 'high' },
    );

    editor.ui.componentFactory.add('markdownSourceEditing', (locale: any) => {
      const sourceEditing = editor.plugins.get('SourceEditing');
      const buttonView = new ButtonView(locale) as any;
      buttonView.set({
        label: '마크다운으로 편집',
        icon: markdownIcon,
        tooltip: true,
        isToggleable: true,
      });
      // 내장 소스 편집 모드 중에는 마크다운 버튼 비활성화 (상호배제)
      buttonView
        .bind('isEnabled')
        .to(
          sourceEditing,
          'isSourceEditingMode',
          (isSourceEditingMode: boolean) => !isSourceEditingMode,
        );
      buttonView.on('execute', () => {
        if (isActive) {
          exitMarkdownMode();
        } else {
          enterMarkdownMode();
        }
        buttonView.isOn = isActive;
      });
      return buttonView;
    });
  };

  // biome-ignore lint/complexity/useArrowFunction: CKEditor 가 플러그인을 new 로 인스턴스화한다 — 화살표 함수는 생성자가 될 수 없다
  const fileUploadPlugin = function (editor: any) {
    editor.editing.view.document.on(
      'drop',
      async (event: any, data: any) => {
        if (data.dataTransfer.files && !data.dataTransfer.files[0].type.includes('image')) {
          event.stop();
          data.preventDefault();
          await uploadServer(editor, data.dataTransfer.files[0]);
        }
      },
      { priority: 'high' },
    );

    editor.editing.view.document.on(
      'dragover',
      (event: any, data: any) => {
        event.stop();
        data.preventDefault();
      },
      { priority: 'high' },
    );
  };

  return {
    toolbar: {
      items: [
        'undo',
        'redo',
        '|',
        'htmlSourceEditing',
        'markdownSourceEditing',
        'showBlocks',
        'findAndReplace',
        '|',
        'heading',
        '|',
        'fontSize',
        'fontFamily',
        'fontColor',
        'fontBackgroundColor',
        '|',
        'bold',
        'italic',
        'underline',
        'strikethrough',
        'subscript',
        'superscript',
        'code',
        'codeBlock',
        'removeFormat',
        '-',
        'emoji',
        'specialCharacters',
        'horizontalLine',
        'link',
        'insertImage',
        'mediaEmbed',
        'insertTable',
        'insertTableLayout',
        'highlight',
        'blockQuote',
        'htmlEmbed',
        '|',
        'alignment',
        'bulletedList',
        'numberedList',
        'todoList',
        'outdent',
        'indent',
      ],
      shouldNotGroupWhenFull: true,
    },
    plugins: [
      Alignment,
      Autoformat,
      AutoImage,
      Autosave,
      BlockQuote,
      Bold,
      Code,
      CodeBlock,
      Emoji,
      Essentials,
      FindAndReplace,
      FontBackgroundColor,
      FontColor,
      FontFamily,
      FontSize,
      GeneralHtmlSupport,
      Heading,
      Highlight,
      HorizontalLine,
      HtmlComment,
      HtmlEmbed,
      ImageBlock,
      ImageCaption,
      ImageInline,
      ImageInsert,
      ImageInsertViaUrl,
      ImageResize,
      ImageStyle,
      ImageTextAlternative,
      ImageToolbar,
      ImageUpload,
      Indent,
      IndentBlock,
      Italic,
      Link,
      LinkImage,
      List,
      ListProperties,
      MediaEmbed,
      Mention,
      Paragraph,
      PasteFromOffice,
      RemoveFormat,
      ShowBlocks,
      SourceEditing,
      SpecialCharacters,
      SpecialCharactersArrows,
      SpecialCharactersCurrency,
      SpecialCharactersEssentials,
      SpecialCharactersLatin,
      SpecialCharactersMathematical,
      SpecialCharactersText,
      Strikethrough,
      Subscript,
      Superscript,
      Table,
      TableCaption,
      TableCellProperties,
      TableColumnResize,
      TableLayout,
      TableProperties,
      TableToolbar,
      TextTransformation,
      TodoList,
      Underline,
      WordCount,
      customImageUploadPlugin,
      fileUploadPlugin,
      markdownPastePlugin,
      pasteSanitizerPlugin,
      htmlSourceEditingButtonPlugin,
      markdownSourceEditingPlugin,
    ],
    fontFamily: { supportAllValues: true },
    fontSize: {
      options: [10, 12, 14, 'default', 18, 20, 22],
      supportAllValues: true,
    },
    heading: {
      options: [
        { model: 'paragraph' as const, title: 'Paragraph', class: 'ck-heading_paragraph' },
        {
          model: 'heading1' as const,
          view: 'h1',
          title: 'Heading 1',
          class: 'ck-heading_heading1',
        },
        {
          model: 'heading2' as const,
          view: 'h2',
          title: 'Heading 2',
          class: 'ck-heading_heading2',
        },
        {
          model: 'heading3' as const,
          view: 'h3',
          title: 'Heading 3',
          class: 'ck-heading_heading3',
        },
        {
          model: 'heading4' as const,
          view: 'h4',
          title: 'Heading 4',
          class: 'ck-heading_heading4',
        },
        {
          model: 'heading5' as const,
          view: 'h5',
          title: 'Heading 5',
          class: 'ck-heading_heading5',
        },
        {
          model: 'heading6' as const,
          view: 'h6',
          title: 'Heading 6',
          class: 'ck-heading_heading6',
        },
      ],
    },
    htmlSupport: {
      allow: [{ name: /^.*$/, styles: true, attributes: true, classes: true }],
    },
    image: {
      toolbar: [
        'toggleImageCaption',
        'imageTextAlternative',
        '|',
        'imageStyle:inline',
        'imageStyle:wrapText',
        'imageStyle:breakText',
        '|',
        'resizeImage',
      ],
    },
    // v48부터 initialData/placeholder는 config.root 하위로 이동 (최상위 형식은 deprecated)
    root: {
      initialData: toEditorData(defaultData),
      placeholder: '내용을 입력하세요...',
    },
    language: 'ko',
    licenseKey: 'GPL' as const,
    link: {
      addTargetToExternalLinks: true,
      defaultProtocol: 'https://',
      decorators: {
        toggleDownloadable: {
          mode: 'manual' as const,
          label: 'Downloadable',
          attributes: { download: 'file' },
        },
      },
    },
    list: { properties: { styles: true, startIndex: true, reversed: true } },
    mention: { feeds: [{ marker: '@', feed: [] }] },
    codeBlock: {
      languages: [...CODE_BLOCK_LANGUAGES],
    },
    autosave: {
      save(editor: any) {
        onChangeDataRef.current(editor.getData(), { shouldSave: true, trigger: 'autosave' });
      },
      waitingTime: 30000,
    },
    table: {
      contentToolbar: [
        'tableColumn',
        'tableRow',
        'mergeTableCells',
        'tableProperties',
        'tableCellProperties',
      ],
    },
    translations: [translations],
  };
}

interface CKEditorWrapperProps {
  postId: string | null;
  defaultData: string;
  onChangeData: (data: string, options?: { shouldSave?: boolean; trigger?: string }) => void;
  insertData: string;
  getDataTrigger: string;
  getDataPreviewTrigger?: string;
  onSaveShortcut?: () => void;
  imageUploadAdapter: (loader: unknown) => unknown;
  uploadServer: (editor: unknown, file: File) => Promise<void>;
}

export default function CKEditorWrapper({
  postId,
  defaultData,
  onChangeData,
  insertData,
  getDataTrigger,
  getDataPreviewTrigger,
  onSaveShortcut,
  imageUploadAdapter,
  uploadServer,
}: CKEditorWrapperProps) {
  const initialData = defaultData ?? '';
  const prevDefaultDataRef = useRef<string>(initialData);
  const prevPostIdRef = useRef<string | null>(postId);
  const lastGetDataTriggerRef = useRef<string>('');
  const lastGetDataPreviewTriggerRef = useRef<string>('');
  const onChangeDataRef = useRef(onChangeData);
  const [editorInstance, setEditorInstance] = useState<any>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const onSaveShortcutRef = useRef(onSaveShortcut);
  const runtimeErrorNotifiedRef = useRef(false);
  const [editorConfig] = useState(() =>
    createEditorConfig({
      defaultData: initialData,
      imageUploadAdapter,
      uploadServer,
      onChangeDataRef,
    }),
  );

  useEffect(() => {
    onSaveShortcutRef.current = onSaveShortcut;
  }, [onSaveShortcut]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        onSaveShortcutRef.current?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (insertData !== '' && editorInstance) {
      const viewFragment = editorInstance.data.processor.toView(insertData);
      const modelFragment = editorInstance.data.toModel(viewFragment);
      editorInstance.model.insertContent(modelFragment, editorInstance.model.document.selection);
    }
  }, [insertData, editorInstance]);

  useEffect(() => {
    onChangeDataRef.current = onChangeData;
  }, [onChangeData]);

  useEffect(() => {
    if (getDataTrigger === '' || !editorInstance) {
      return;
    }

    if (lastGetDataTriggerRef.current === getDataTrigger) {
      return;
    }

    lastGetDataTriggerRef.current = getDataTrigger;
    onChangeDataRef.current(editorInstance.getData(), {
      shouldSave: true,
      trigger: getDataTrigger,
    });
  }, [getDataTrigger, editorInstance]);

  useEffect(() => {
    if (!getDataPreviewTrigger || !editorInstance) {
      return;
    }

    if (lastGetDataPreviewTriggerRef.current === getDataPreviewTrigger) {
      return;
    }

    lastGetDataPreviewTriggerRef.current = getDataPreviewTrigger;
    onChangeDataRef.current(editorInstance.getData(), {
      shouldSave: false,
      trigger: 'preview',
    });
  }, [getDataPreviewTrigger, editorInstance]);

  useEffect(() => {
    if (!editorInstance) {
      return;
    }

    const nextData = defaultData ?? '';
    const postIdChanged = prevPostIdRef.current !== postId;
    const dataChanged = prevDefaultDataRef.current !== nextData;

    if (postIdChanged || dataChanged) {
      editorInstance.setData(toEditorData(nextData));
      prevDefaultDataRef.current = nextData;
      prevPostIdRef.current = postId;
    }
  }, [defaultData, editorInstance, postId]);

  if (initError) {
    return <EditorInitError message={initError} />;
  }

  return (
    <div className="editor-container">
      <CKEditor
        onReady={(editor: any) => {
          const nextData = defaultData ?? '';
          const editorData = toEditorData(nextData);
          setInitError(null);
          runtimeErrorNotifiedRef.current = false;
          setEditorInstance(editor);
          if (editorData !== editor.getData()) {
            editor.setData(editorData);
          }
          prevDefaultDataRef.current = nextData;
          prevPostIdRef.current = postId;

          editor.keystrokes.set('Ctrl+S', (_keyEvtData: unknown, cancel: () => void) => {
            cancel();
            onSaveShortcut?.();
          });
        }}
        onError={(error: Error, details?: { phase?: string }) => {
          console.error('CKEditor error:', details?.phase, error);
          if (details?.phase === 'initialization') {
            setInitError(
              '지원되지 않는 CKEditor 설정 충돌이 발생했습니다. 페이지를 새로고침한 뒤 다시 시도해주세요.',
            );
            return;
          }
          // v49 부터 오류가 난 에디터를 자동으로 다시 만들어 주지 않는다(Watchdog 제거). 상태가 어긋난 채
          // 계속 편집하지 않도록 알린다. 같은 원인으로 연달아 발생할 수 있어 한 번만 띄운다.
          if (!runtimeErrorNotifiedRef.current) {
            runtimeErrorNotifiedRef.current = true;
            showToast(
              '에디터에서 오류가 발생했습니다. 내용을 저장한 뒤 페이지를 새로고침해주세요.',
              'error',
            );
          }
        }}
        onAfterDestroy={() => {
          setEditorInstance(null);
        }}
        editor={ClassicEditor}
        config={editorConfig as any}
      />
    </div>
  );
}
