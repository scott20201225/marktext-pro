import type { IFileState } from '@shared/types/files'
import { getUniqueId, deepClone } from '../util'

// Helper module (NOT a Pinia store): defaults and factories for the editor
// document state objects.

/**
 * Canonical document state shape used by the editor store. Re-exported as a
 * structural alias of `IFileState` from `@shared/types/files` so consumers
 * that historically imported `IDocumentState` keep compiling.
 */
export type IDocumentState = IFileState

// Re-export the cross-process shape for convenience so renderer code can
// continue to import these from `./help`.
export type { IFileState }

const defaultFileStateWithoutId = {
  isSaved: true,
  pathname: '',
  filename: 'Untitled-1',
  markdown: '',
  encoding: {
    encoding: 'utf8',
    isBom: false
  },
  lineEnding: 'lf',
  trimTrailingNewline: 3,
  adjustLineEndingOnSave: false,
  history: {
    stack: [],
    index: -1
  },
  cursor: null,
  wordCount: {
    paragraph: 0,
    word: 0,
    character: 0,
    all: 0
  },
  searchMatches: {
    index: -1,
    matches: [],
    value: ''
  },
  scrollTop: 0,
  muyaIndexCursor: null,
  notifications: [],
  showHeadingNumbers: false,
  headingNumberingIncludesTopLevel: false,
  isCodeFile: false,
  codeLanguage: '',
  codeMirrorState: undefined,
  isPdf: false,
  pdfState: undefined
} satisfies Omit<IFileState, 'id'>

/**
 * Default internal markdown document with editor options. Acts as the
 * template for cloning into per-tab state. Note: `id` is intentionally
 * omitted — every actual file state must allocate a unique id via
 * `getBlankFileState` / `createDocumentState`.
 */
export const defaultFileState: Omit<IFileState, 'id'> = defaultFileStateWithoutId

export const getOptionsFromState = (
  file: IFileState
): {
  encoding: IFileState['encoding']
  lineEnding: IFileState['lineEnding']
  adjustLineEndingOnSave: boolean
  trimTrailingNewline: number
} => {
  const { encoding, lineEnding, adjustLineEndingOnSave, trimTrailingNewline } = file
  return { encoding, lineEnding, adjustLineEndingOnSave, trimTrailingNewline }
}

const documentStateKeys = [
  'isSaved',
  'isDrawing',
  'isMindMap',
  'isKdbx',
  'isTerminal',
  'terminalSessionId',
  'pathname',
  'filename',
  'markdown',
  'encoding',
  'lineEnding',
  'trimTrailingNewline',
  'adjustLineEndingOnSave',
  'history',
  'cursor',
  'wordCount',
  'searchMatches',
  'scrollTop',
  'muyaIndexCursor',
  'notifications',
  'showHeadingNumbers',
  'headingNumberingIncludesTopLevel',
  'isCodeFile',
  'codeLanguage',
  'codeMirrorState',
  'isPdf',
  'pdfState'
] as const satisfies ReadonlyArray<keyof IFileState>

export const getBlankFileState = (
  tabs: Array<{ pathname: string; filename: string }>,
  defaultEncoding: string = defaultFileStateWithoutId.encoding.encoding,
  lineEnding: string = defaultFileStateWithoutId.lineEnding,
  markdown: string | null = defaultFileStateWithoutId.markdown
): IFileState => {
  const fileState = deepClone(defaultFileStateWithoutId) as Omit<IFileState, 'id'>
  const defaultFilenamePrefix = defaultFileStateWithoutId.filename.split('-')[0]
  let untitleId = Math.max(
    ...tabs.map((f) => {
      if (f.pathname === '') {
        return +f.filename.split('-')[1]
      } else {
        return 0
      }
    }),
    0
  )

  const id = getUniqueId()

  // We may pass markdown=null as a parameter.
  if (markdown == null) {
    markdown = defaultFileStateWithoutId.markdown
  }

  fileState.encoding.encoding = defaultEncoding
  return Object.assign(fileState, {
    lineEnding,
    adjustLineEndingOnSave: lineEnding.toLowerCase() === 'crlf',
    id,
    filename: `${defaultFilenamePrefix}-${++untitleId}`,
    markdown,
    // The freshly-loaded document IS its on-disk/clean baseline. The engine
    // clears its undo history on `setContent`, so the baseline undo-stack depth
    // (the synthetic save-tracking id) is 0. Seeding `lastSavedHistoryId` to 0
    // (not -1) lets the dirty indicator clear again when an edit is undone back
    // to this baseline, even before the document has ever been saved.
    lastSavedHistoryId: 0
  }) as IFileState
}

/**
 * Creates an internal document from the given document. Accepts loosely
 * typed input (IPC payloads, partial states) and copies through the keys
 * documented by `documentStateKeys`.
 */
export const createDocumentState = (
  markdownDocument: Partial<IFileState> | Record<string, unknown> | null | undefined = {},
  id: string = getUniqueId()
): IFileState => {
  const src = (markdownDocument || {}) as Record<string, unknown>
  const docState = deepClone(defaultFileStateWithoutId) as Omit<IFileState, 'id'>

  for (const key of documentStateKeys) {
    if (src[key] !== undefined) {
      ;(docState as Record<string, unknown>)[key] = src[key]
    }
  }

  const pathname = typeof src.pathname === 'string' ? src.pathname : (typeof docState.pathname === 'string' ? docState.pathname : '')
  const isCode =
    src.isCodeFile === true ||
    docState.isCodeFile === true ||
    (Boolean(pathname) && Boolean(window.fileUtils?.isCodeOrTextFilePath?.(pathname)))

  if (isCode) {
    ;(docState as Record<string, unknown>).isCodeFile = true
    if (!docState.codeLanguage && pathname) {
      ;(docState as Record<string, unknown>).codeLanguage =
        window.fileUtils?.getCodeLanguageFromPath?.(pathname) || 'plaintext'
    }
    if (!(docState as Record<string, unknown>).codeMirrorState) {
      ;(docState as Record<string, unknown>).codeMirrorState = {
        id,
        filename: (docState.filename as string) || '',
        pathname,
        text: (docState.markdown as string) || '',
        isSaved: docState.isSaved !== false,
        encoding: docState.encoding,
        lineEnding: docState.lineEnding,
        trimTrailingNewline: docState.trimTrailingNewline,
        codeLanguage: (docState.codeLanguage as string) || 'plaintext',
        cleanGeneration: undefined,
        history: null,
        cursor: null,
        scrollTop: 0
      }
    }
  }

  const isPdf =
    src.isPdf === true ||
    docState.isPdf === true ||
    (Boolean(pathname) && /\.pdf$/i.test(pathname))

  if (isPdf) {
    ;(docState as Record<string, unknown>).isPdf = true
    if (!(docState as Record<string, unknown>).pdfState) {
      ;(docState as Record<string, unknown>).pdfState = {
        id,
        filename: (docState.filename as string) || '',
        pathname,
        modified: false,
        isSaved: docState.isSaved !== false,
        isSaving: false,
        page: 1,
        scale: 'auto',
        rotation: 0
      }
    }
  }

  return Object.assign(docState, {
    id,
    // See `getBlankFileState`: the loaded document is its own clean baseline and
    // the engine's baseline undo-stack depth (the synthetic id) is 0.
    lastSavedHistoryId: 0
  }) as IFileState
}

export const getFileStateFromData = (
  data: Partial<IFileState> | Record<string, unknown> | null | undefined
): IFileState => createDocumentState(data)
