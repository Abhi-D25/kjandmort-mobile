'use client'

import { useRef, useState } from 'react'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { formatVisitDate } from '@/lib/dates'
import { ErrorNote, secondaryButton, Spinner } from './shared'

export default function DeleteConfirmModal({ visit, onDelete, onClose }) {
  const contentRef = useRef(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState(null)

  const handleDelete = async () => {
    setIsDeleting(true)
    setError(null)
    try {
      await onDelete(visit.id)
    } catch (deleteError) {
      setError(deleteError.message)
    } finally {
      setIsDeleting(false)
    }
  }

  // Focusing a button on open can draw its focus ring after a tap. The dialog
  // takes focus instead, so the ring only appears once someone tabs.
  const focusDialog = event => {
    event.preventDefault()
    contentRef.current.focus()
  }

  return (
    <AlertDialog.Root open onOpenChange={open => { if (!open) onClose() }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fade-in fixed inset-0 z-50 bg-ink/40" />
        <AlertDialog.Content ref={contentRef} onOpenAutoFocus={focusDialog} className="fade-in fixed inset-x-4 top-1/2 z-50 mx-auto max-h-[calc(100dvh-32px)] max-w-sm -translate-y-1/2 space-y-4 overflow-y-auto rounded-sheet bg-paper p-4 focus:outline-none">
          <AlertDialog.Title className="font-display text-xl font-semibold">Delete this visit?</AlertDialog.Title>
          <AlertDialog.Description className="break-words">
            <strong className="font-semibold">{visit.restaurant_name}</strong>
            {visit.visit_date && `, ${formatVisitDate(visit.visit_date)}`}. This can't be undone.
          </AlertDialog.Description>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex gap-2">
            <AlertDialog.Cancel disabled={isDeleting} className={`${secondaryButton} flex-1`}>Keep it</AlertDialog.Cancel>
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-card bg-danger px-4 text-action text-white disabled:opacity-50"
            >
              {isDeleting && <Spinner />}
              {isDeleting ? 'Deleting' : 'Delete visit'}
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
