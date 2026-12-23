import { randomBytes } from 'crypto'

/**
 * Runs hardware probe commands through the interactive SSH shell channel.
 *
 * Jump hosts / nested `ssh` sessions live inside the terminal's foreground shell,
 * so an independent SSH exec channel would still query the jump host. Sending a
 * wrapped command through this channel evaluates it on whichever machine the
 * terminal is currently logged into.
 *
 * Protocol safety:
 * - Every probe uses a fresh random nonce in its begin/end marker lines, so a
 *   user command that happens to be identical can never match our envelope.
 * - Only our echoed command line and the lines between our marker lines are
 *   removed. Every other byte is forwarded to the terminal untouched.
 * - User input typed while a probe is in flight is queued (never dropped) and
 *   flushed as soon as the probe envelope completes or times out.
 */
export interface ITerminalProbeChannelOptions {
  onTerminalData: (text: string) => void
}

interface IProbeCapture {
  begin: string
  end: string
  wrapped: string
  buffer: string
  timer: NodeJS.Timeout
  resolve: (output: string) => void
  reject: (err: Error) => void
}

export interface IProbeWritable {
  write(data: string): unknown
}

function busyError(message: string): Error {
  const err = new Error(message)
  ;(err as any).code = 'BUSY'
  return err
}

function stripAnsi(text: string): string {
  return text
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[()][A-Za-z0-9]/g, '')
    .replace(/\x1b[=>]/g, '')
}

function splitLinesWithEndings(input: string): string[] {
  const lines: string[] = []
  let start = 0
  for (let index = 0; index < input.length; index++) {
    if (input[index] === '\n') {
      lines.push(input.slice(start, index + 1))
      start = index + 1
    }
  }
  if (start < input.length) {
    lines.push(input.slice(start))
  }
  return lines
}

export class TerminalProbeChannel {
  private stream: IProbeWritable
  private onTerminalData: (text: string) => void

  private lastOutputTime = 0
  private lastInputTime = 0
  private pendingInputLine = ''
  private plainTail = ''
  private escapeCarry = ''
  private altScreen = false

  private capture: IProbeCapture | null = null
  private queuedInput: string[] = []
  private pendingClearLine = false
  private awaitingCommandOutput = false
  private disposed = false
  constructor(stream: IProbeWritable, options: ITerminalProbeChannelOptions) {
    this.stream = stream
    this.onTerminalData = options.onTerminalData
  }

  public handleTerminalData(text: string): void {
    if (this.disposed || !text) return
    this.lastOutputTime = Date.now()
    if (!this.capture) {
      this.awaitingCommandOutput = false
    }
    this.updateTerminalState(text)

    if (this.capture) {
      this.capture.buffer += text
      this.tryFinishCapture()
      return
    }

    this.forwardToTerminal(text)
  }

  public handleUserInput(data: string): void {
    if (this.disposed || !data) return
    this.lastInputTime = Date.now()
    if (/[\r\n]/.test(data)) {
      this.awaitingCommandOutput = true
    }
    this.trackPendingInput(data)

    if (this.capture) {
      if (data.includes('\x03')) {
        // User explicitly interrupted the probe.
        const capture = this.capture
        this.capture = null
        clearTimeout(capture.timer)
        capture.reject(busyError('Probe interrupted by user'))
        this.pendingClearLine = false
        this.awaitingCommandOutput = false
        this.flushQueuedInput()
        this.stream.write(data)
        return
      }
      // Keep user input in order without sending it in the middle of the probe
      // envelope; it is flushed as soon as the envelope finishes or times out.
      this.queuedInput.push(data)
      return
    }

    this.stream.write(data)
  }

  public runCommand(command: string, timeoutMs = 5000): Promise<string> {
    if (this.disposed) return Promise.reject(busyError('Terminal channel disposed'))
    if (this.capture) return Promise.reject(busyError('Probe already running'))
    if (!this.isIdleAtPrompt()) return Promise.reject(busyError('Terminal is busy'))

    return new Promise<string>((resolve, reject) => {
      const token = `MT${Date.now().toString(36)}${randomBytes(6).toString('hex')}`.toUpperCase()
      const begin = `__${token}_BEGIN__`
      const end = `__${token}_END__`
      const wrapped = `printf '%s\\n' ${begin}; ${command}; printf '%s\\n' ${end}`

      const timer = setTimeout(() => {
        if (!this.capture || this.capture.begin !== begin) return
        const capture = this.capture
        this.capture = null
        // Fail open: never silently swallow terminal output.
        if (capture.buffer) {
          this.forwardToTerminal(capture.buffer)
        }
        this.flushQueuedInput()
        reject(new Error('Terminal probe command timed out'))
      }, timeoutMs)

      this.capture = {
        begin,
        end,
        wrapped,
        buffer: '',
        timer,
        resolve,
        reject
      }

      // Leading space lets shells with ignorespace/ignoreboth keep this hidden
      // probe out of the user's interactive history.
      this.stream.write(' ' + wrapped + '\r')
    })
  }

  private isExcludedPromptLine(last: string): boolean {
    const lower = last.toLowerCase()
    if (/^[A-Za-z]:\\/.test(last) || /^PS\s+/i.test(last)) return true
    // Prompts ending in colon/question marks are input dialogs, not shell prompts.
    if (/[:：?？]\s*$/.test(last)) return true
    if (/^(?:\.{2,}|…+)\s*$/.test(last)) return true
    if (/(?:password|passphrase|passcode|verification|one[- ]time|otp|2fa|mfa|totp|token|pin|secret|密码|口令|验证码|动态码|二次验证|请输入).*[:：?？]\s*$/i.test(last)) {
      return true
    }
    if (/--more--|\(end\)|press\s+(?:any\s+key|enter)|hit\s+enter|\[\s*y\s*\/\s*n\s*\]|\(\s*yes\s*\/\s*no\s*\)|do you want|are you sure|continue\?/i.test(last)) {
      return true
    }
    // JumpServer / bastion menus and REPL / database / transfer prompts.
    if (/^(?:opt|search|host|select|choice|menu|option|input|query|filter|username|login|account|target|asset|command|cmd)\b[^]*[:：>＞?？]\s*$/i.test(last)) {
      return true
    }
    if (/^\[(?:host|opt|search|select|menu|choice|asset|target)[^\]]*\]\s*[:：>＞?？#$%]?\s*$/i.test(last)) {
      return true
    }
    if (/^(?:>>>|>+\s*|mysql|mariadb|sqlite|psql|postgres|ftp|sftp|telnet|gdb|lldb|node|redis(?:-cli)?|irb|pry|lua|php|tclsh|python|ipython|ruby|perl|js|deno|bun)\b[^]*[>＞]\s*$/i.test(last)) {
      return true
    }
    // Common generic continuation/choice prompts.
    if (lower.endsWith('>') && !/^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+(?:\s+[^>]*)?[>＞]\s*$/.test(last)) {
      return true
    }
    return false
  }

  public isIdleAtPrompt(now = Date.now()): boolean {
    if (this.disposed || this.capture || this.altScreen) return false
    if (now - this.lastOutputTime < 700) return false
    if (now - this.lastInputTime < 500) return false
    if (this.pendingInputLine.length > 0) return false
    if (this.awaitingCommandOutput) return false

    const lines = this.plainTail
      .split(/\r?\n|\r/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (lines.length === 0) return false

    const last = lines[lines.length - 1]
    if (last.length > 200) return false
    if (this.isExcludedPromptLine(last)) return false

    const promptGlyphs = /[❯➜»›▸▶➤λ→]/
    const simplePrompt = /[❯➜»›▸▶➤λ→]|[$#%]/
    const endsWithSimplePrompt = /(?:[$#%]|[❯➜»›▸▶➤λ→])\s*$/.test(last)

    // Standard bash/zsh/root prompts: `[user@host ~]$`, `root@host:~#`, `user@host ❯`.
    if (/@/.test(last) && endsWithSimplePrompt) return true
    // Powerline prompts may include a right-side segment after the prompt glyph.
    if (/@/.test(last) && promptGlyphs.test(last)) return true
    // `host:~#`, `container:/$` style prompts without user@host.
    if (/^[A-Za-z0-9._-]+:[^$#%❯➜»›▸▶➤λ→]*[❯➜»›▸▶➤λ→]?\s*[$#%❯➜»›▸▶➤λ→]\s*$/.test(last)) {
      return true
    }
    // Bare `$ ` / `# ` / `❯ ` styles.
    if (simplePrompt.test(last) && /^[$#%❯➜»›▸▶➤λ→]\s*$/.test(last)) return true
    // zsh themes such as robbyrussell render the glyph at the start of the line:
    // `➜  project git:(main)`.
    if (/^[❯➜»›▸▶➤λ→]\s+/.test(last)) return true
    // Fish: `user@host ~>`.
    return /^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+(?:\s+[^>]*)?[>＞]\s*$/.test(last)
  }

  public cancelActiveProbe(): void {
    if (!this.capture) return
    const capture = this.capture
    this.capture = null
    clearTimeout(capture.timer)
    this.pendingClearLine = false
    capture.reject(busyError('Probe cancelled because a ZMODEM transfer started'))
  }

  public resumeAfterTransfer(): void {
    if (this.disposed || this.capture) return
    this.flushQueuedInput()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.queuedInput = []
    if (this.capture) {
      clearTimeout(this.capture.timer)
      const reject = this.capture.reject
      this.capture = null
      reject(busyError('Terminal channel closed'))
    }
  }

  private forwardToTerminal(text: string): void {
    if (!text) return
    if (this.pendingClearLine) {
      this.pendingClearLine = false
      // Replace the old prompt line with the new prompt/output produced after
      // our hidden probe, instead of leaving two prompts on screen.
      this.onTerminalData('\r\x1b[K' + text)
      return
    }
    this.onTerminalData(text)
  }

  private flushQueuedInput(): void {
    if (this.disposed || this.queuedInput.length === 0) return
    const chunks = this.queuedInput.splice(0)
    for (const chunk of chunks) {
      this.stream.write(chunk)
    }
  }

  private updateTerminalState(text: string): void {
    // Track alternate screen usage (vim/less/top) using a tiny carry buffer so
    // an escape sequence split across chunks is still recognized.
    const scan = this.escapeCarry + text
    scan.replace(/\x1b\[\?(?:1049|1047|47)([hl])/g, (_match, mode: string) => {
      this.altScreen = mode === 'h'
      return ''
    })
    this.escapeCarry = scan.slice(-24)

    this.plainTail = (this.plainTail + stripAnsi(text)).slice(-2048)
  }

  private trackPendingInput(data: string): void {
    for (const ch of data) {
      if (ch === '\r' || ch === '\n' || ch === '\x03' || ch === '\x15' || ch === '\x04') {
        this.pendingInputLine = ''
      } else if (ch === '\x7f' || ch === '\b') {
        this.pendingInputLine = this.pendingInputLine.slice(0, -1)
      } else if (ch === '\x1b') {
        // Arrow keys/history editing: conservatively treat as pending input.
        this.pendingInputLine += 'x'
      } else if (ch >= ' ') {
        this.pendingInputLine += ch
      }
    }
  }

  private lineContent(line: string): string {
    return stripAnsi(line).replace(/\r?\n$/, '').trim()
  }

  private tryFinishCapture(): void {
    if (!this.capture) return
    const capture = this.capture
    const lines = splitLinesWithEndings(capture.buffer)
    let beginIndex = -1
    let endIndex = -1

    for (let index = 0; index < lines.length; index++) {
      const content = this.lineContent(lines[index])
      if (beginIndex === -1) {
        if (content === capture.begin) {
          beginIndex = index
        }
      } else if (content === capture.end) {
        endIndex = index
        break
      }
    }

    if (beginIndex === -1 || endIndex === -1) return

    const payload: string[] = []
    const visible: string[] = []

    // The echoed wrapped command may wrap across visual lines depending on the
    // shell/terminal width; remove the whole span that carries our nonce.
    let echoStart = -1
    let echoEnd = -1
    for (let index = 0; index < beginIndex; index++) {
      const line = lines[index]
      if (
        line.includes(capture.begin) ||
        line.includes(capture.end) ||
        line.includes(capture.wrapped)
      ) {
        if (echoStart === -1) echoStart = index
        echoEnd = index
      }
    }

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]
      if (index > beginIndex && index < endIndex) {
        payload.push(line)
        continue
      }
      if (index === beginIndex || index === endIndex) continue
      if (echoStart !== -1 && index >= echoStart && index <= echoEnd) continue
      // Also drop any stray echo fragment containing our unique nonce.
      if (line.includes(capture.begin) || line.includes(capture.end) || line.includes(capture.wrapped)) {
        continue
      }
      visible.push(line)
    }

    const output = payload.join('')
    this.capture = null
    clearTimeout(capture.timer)

    if (visible.length > 0) {
      this.pendingClearLine = false
      this.onTerminalData('\r\x1b[K' + visible.join(''))
    } else {
      this.pendingClearLine = true
    }
    this.flushQueuedInput()
    capture.resolve(output)
  }
}
