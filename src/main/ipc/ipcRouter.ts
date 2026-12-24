import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import { ZodError, type z } from 'zod'
import type { AppSettings, IpcResult, RestartReason } from '@shared/schemas'

export type IpcRegistrar = Pick<IpcMain, 'handle'>

export class IpcAppError extends Error {
  public readonly code: string
  public readonly details?: unknown

  constructor(code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'IpcAppError'
    this.code = code
    this.details = details
  }
}

export function registerIpcHandler<TInput, TOutput>(
  ipcMain: IpcRegistrar,
  channel: string,
  inputSchema: z.ZodType<TInput, z.ZodTypeDef, unknown> | null,
  handler: (input: TInput, event: IpcMainInvokeEvent) => TOutput | Promise<TOutput>
): void {
  ipcMain.handle(channel, async (event: IpcMainInvokeEvent, rawInput: unknown): Promise<IpcResult<TOutput>> => {
    let parsedInput: TInput

    if (inputSchema) {
      const result = inputSchema.safeParse(rawInput)
      if (!result.success) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: formatZodError(result.error),
            details: result.error.flatten()
          }
        }
      }
      parsedInput = result.data
    } else {
      parsedInput = undefined as TInput
    }

    try {
      const data = await handler(parsedInput, event)
      return { ok: true, data }
    } catch (error) {
      if (error instanceof IpcAppError) {
        return {
          ok: false,
          error: {
            code: error.code,
            message: error.message,
            details: error.details
          }
        }
      }

      if (error instanceof ZodError) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: formatZodError(error),
            details: error.flatten()
          }
        }
      }

      const message = error instanceof Error ? error.message : 'Unexpected IPC error'
      return {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message
        }
      }
    }
  })
}

export function computeRestartRequirements(
  previous: AppSettings,
  next: AppSettings
): { requiresRestart: boolean; restartReasons: RestartReason[] } {
  const restartReasons: RestartReason[] = []

  if (previous.kioskMode !== next.kioskMode) {
    restartReasons.push('kioskMode')
  }
  if (previous.enableGpuAcceleration !== next.enableGpuAcceleration) {
    restartReasons.push('enableGpuAcceleration')
  }

  return {
    requiresRestart: restartReasons.length > 0,
    restartReasons
  }
}

function formatZodError(error: ZodError): string {
  const issue = error.issues[0]
  if (!issue) return 'Invalid input'
  const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''
  return `${path}${issue.message}`
}
