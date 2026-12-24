import type { WebContents } from 'electron'
import type { AppSettings } from '@shared/schemas'

export type CssWebContents = Pick<WebContents, 'insertCSS' | 'removeInsertedCSS'>

export function buildCursorCss(showCursor: boolean): string {
  return showCursor
    ? ''
    : '*, *::before, *::after { cursor: none !important; } html, body { cursor: none !important; }'
}

export function buildReducedMotionCss(reducedMotion: boolean): string {
  return reducedMotion
    ? '*, *::before, *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; scroll-behavior: auto !important; }'
    : ''
}

export class WindowEffectsController {
  private cursorCssKey: string | null = null
  private motionCssKey: string | null = null

  public async applyCursor(webContents: CssWebContents, showCursor: boolean): Promise<void> {
    if (this.cursorCssKey) {
      await webContents.removeInsertedCSS(this.cursorCssKey)
      this.cursorCssKey = null
    }

    const css = buildCursorCss(showCursor)
    if (css) {
      this.cursorCssKey = await webContents.insertCSS(css, { cssOrigin: 'user' })
    }
  }

  public async applyReducedMotion(webContents: CssWebContents, reducedMotion: boolean): Promise<void> {
    if (this.motionCssKey) {
      await webContents.removeInsertedCSS(this.motionCssKey)
      this.motionCssKey = null
    }

    const css = buildReducedMotionCss(reducedMotion)
    if (css) {
      this.motionCssKey = await webContents.insertCSS(css, { cssOrigin: 'user' })
    }
  }

  public async applyAll(
    webContents: CssWebContents,
    settings: Pick<AppSettings, 'showCursor' | 'reducedMotion'>
  ): Promise<void> {
    await this.applyCursor(webContents, settings.showCursor)
    await this.applyReducedMotion(webContents, settings.reducedMotion)
  }

  public resetKeys(): void {
    this.cursorCssKey = null
    this.motionCssKey = null
  }
}
