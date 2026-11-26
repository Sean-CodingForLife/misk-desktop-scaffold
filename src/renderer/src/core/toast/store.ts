import { create } from 'zustand'
import type { ToastKind } from '../types'

export interface Toast {
  id: string
  message: string
  kind: ToastKind
}

interface ToastState {
  toasts: Toast[]
  notify: (message: string, kind?: ToastKind) => void
  dismiss: (id: string) => void
}

let sequence = 0
const timers = new Map<string, number>()

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  notify: (message, kind = 'info') => {
    sequence += 1
    const id = `toast-${Date.now()}-${sequence}`
    set((state) => ({ toasts: [...state.toasts.slice(-4), { id, message, kind }] }))
    const timer = window.setTimeout(() => {
      timers.delete(id)
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
    }, 4200)
    timers.set(id, timer)
  },
  dismiss: (id) => {
    const timer = timers.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timers.delete(id)
    }
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
  }
}))

export function notify(message: string, kind: ToastKind = 'info'): void {
  useToastStore.getState().notify(message, kind)
}
