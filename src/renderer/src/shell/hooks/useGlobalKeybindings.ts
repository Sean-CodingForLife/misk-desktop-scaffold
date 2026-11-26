import { keybindingMatches, parseKeybinding } from '@shared/keybindings'
import { useEffect } from 'react'
import { getAppInfo } from '../../core/app-info'
import { bindingFor } from '../../core/commands/bindings'
import { executeCommand } from '../../core/commands/execute'
import { commandRegistry } from '../../core/commands/registry'
import type { Command } from '../../core/commands/types'
import { useDialogStore } from '../../core/dialog/store'
import { useSettingsStore } from '../../core/settings/store'
import { useUiStore } from '../../core/ui/store'

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  if (target.isContentEditable) {
    return true
  }
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function useGlobalKeybindings(): void {
  const keybindings = useSettingsStore((state) => state.settings.keybindings)
  const paletteOpen = useUiStore((state) => state.paletteOpen)
  const quickSwitcherOpen = useUiStore((state) => state.quickSwitcherOpen)
  const shortcutsOpen = useUiStore((state) => state.shortcutsOpen)
  const keybindingRecording = useUiStore((state) => state.keybindingRecording)
  const dialogOpen = useDialogStore((state) => state.request !== null)
  const platform = getAppInfo().platform

  useEffect(() => {
    const entries = commandRegistry
      .list()
      .map((command) => {
        const binding = bindingFor(command, keybindings)
        if (!binding) {
          return null
        }
        return { command, binding, parsed: parseKeybinding(binding) }
      })
      .filter(
        (
          entry
        ): entry is {
          command: Command<unknown>
          binding: string
          parsed: ReturnType<typeof parseKeybinding>
        } => Boolean(entry)
      )

    const handler = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        paletteOpen ||
        quickSwitcherOpen ||
        shortcutsOpen ||
        keybindingRecording ||
        dialogOpen
      ) {
        return
      }
      const editable = isEditableTarget(event.target)
      for (const { command, binding, parsed } of entries) {
        if (!keybindingMatches(event, binding, platform)) {
          continue
        }
        if (editable && parsed && !parsed.ctrl && !parsed.meta && !parsed.alt && !parsed.usesMod) {
          continue
        }
        event.preventDefault()
        void executeCommand(command.id)
        return
      }
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [
    dialogOpen,
    keybindingRecording,
    keybindings,
    paletteOpen,
    platform,
    quickSwitcherOpen,
    shortcutsOpen
  ])
}
