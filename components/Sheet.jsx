'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, X } from 'lucide-react'
import { iconButton } from './shared'

const keepOpen = event => event.preventDefault()

// Full-height modal sheet. Mount it to open it. Tapping outside does not close
// it, so a half-written visit is not lost by accident.
export default function Sheet({ title, onClose, onBack, initialFocusRef, children }) {
  const handleOpenAutoFocus = event => {
    if (!initialFocusRef?.current) return
    event.preventDefault()
    initialFocusRef.current.focus()
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-50 bg-ink/40" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={handleOpenAutoFocus}
          onInteractOutside={keepOpen}
          className="sheet-enter fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[calc(100dvh-env(safe-area-inset-top)-8px)] max-w-2xl flex-col rounded-t-sheet bg-paper focus:outline-none"
        >
          <div className="flex shrink-0 items-center gap-1 px-1 py-2">
            {onBack && (
              <button type="button" onClick={onBack} aria-label="Back" className={iconButton}>
                <ArrowLeft aria-hidden="true" className="h-5 w-5" />
              </button>
            )}
            <Dialog.Title className={`min-w-0 flex-1 truncate font-display text-xl font-semibold ${onBack ? '' : 'pl-3'}`}>
              {title}
            </Dialog.Title>
            <Dialog.Close aria-label="Close" className={iconButton}>
              <X aria-hidden="true" className="h-5 w-5" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
