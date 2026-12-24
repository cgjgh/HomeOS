import { z } from 'zod'

export const KeyboardInputTypeSchema = z.enum(['text', 'numeric'])
export type KeyboardInputType = z.infer<typeof KeyboardInputTypeSchema>

export const KeyboardLayoutSchema = z.enum(['default', 'shift', 'symbols', 'numeric'])
export type KeyboardLayout = z.infer<typeof KeyboardLayoutSchema>

export const SendKeyToViewInputSchema = z.object({
  serviceId: z.string().trim().min(1),
  key: z.string().min(1).max(32)
})
export type SendKeyToViewInput = z.infer<typeof SendKeyToViewInputSchema>

export interface ViewFocusEvent {
  serviceId: string
  inputType: KeyboardInputType
}

export interface ViewBlurEvent {
  serviceId: string
}
