'use client'

import { forwardRef, useImperativeHandle, useRef } from 'react'

const SNAPS = ['peek', 'half', 'full']
const NEXT_SNAP = { peek: 'half', half: 'full', full: 'peek' }
const NEXT_LABEL = { peek: 'Show list', half: 'Expand list', full: 'Collapse list' }
const TAP_SLOP_PX = 6

const restingTransform = snap => `translateY(calc(var(--sheet-full) - var(--sheet-${snap})))`

// The sheet is always full height and slides down to its snap point.
// --sheet-hidden tells scroll areas inside how much of them is off screen.
// Any element with data-sheet-drag can be used to drag the sheet.
// Imperative handle: getSnapHeight(snap), in pixels including the safe area.
const BottomSheet = forwardRef(function BottomSheet(
  { snap, onSnapChange, header, peekContent, floatingAction, children },
  ref
) {
  const sheetRef = useRef(null)
  const peekProbeRef = useRef(null)
  const dragRef = useRef(null)
  const wasDraggedRef = useRef(false)

  const snapHeights = () => ({
    peek: peekProbeRef.current.offsetHeight,
    half: window.innerHeight / 2,
    full: sheetRef.current.offsetHeight
  })

  useImperativeHandle(ref, () => ({ getSnapHeight: name => snapHeights()[name] }))

  const handlePointerDown = event => {
    wasDraggedRef.current = false
    if (event.button || !event.target.closest('[data-sheet-drag]')) return
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: window.innerHeight - sheetRef.current.getBoundingClientRect().top,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0
    }
  }

  const handlePointerMove = event => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const moved = drag.startY - event.clientY
    if (!wasDraggedRef.current) {
      if (Math.abs(moved) < TAP_SLOP_PX) return
      wasDraggedRef.current = true
      sheetRef.current.setPointerCapture(event.pointerId)
    }

    const elapsed = event.timeStamp - drag.lastTime
    if (elapsed > 0) drag.velocity = (drag.lastY - event.clientY) / elapsed
    drag.lastY = event.clientY
    drag.lastTime = event.timeStamp

    const { peek, full } = snapHeights()
    drag.height = Math.min(full, Math.max(peek * 0.8, drag.startHeight + moved))
    sheetRef.current.style.transition = 'none'
    sheetRef.current.style.transform = `translateY(${full - drag.height}px)`
  }

  const handlePointerEnd = event => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (!wasDraggedRef.current) return

    // Where the sheet would coast to, so a flick reaches the next snap
    const heights = snapHeights()
    const isFlick = event.timeStamp - drag.lastTime < 80
    const coasted = drag.height + (isFlick ? drag.velocity * 180 : 0)
    const distance = name => Math.abs(heights[name] - coasted)
    const target = SNAPS.reduce((best, name) => (distance(name) < distance(best) ? name : best))

    // Set here too: React skips the style when the snap did not change
    sheetRef.current.style.transition = ''
    sheetRef.current.style.transform = restingTransform(target)
    onSnapChange(target)
  }

  const handleGrabberClick = () => {
    if (wasDraggedRef.current) return
    onSnapChange(NEXT_SNAP[snap])
  }

  return (
    <section
      ref={sheetRef}
      aria-label="Tour details"
      data-snap={snap}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      style={{
        '--sheet-hidden': `calc(var(--sheet-full) - var(--sheet-${snap}))`,
        transform: restingTransform(snap)
      }}
      className="sheet-motion fixed inset-x-0 bottom-0 z-30 mx-auto h-[var(--sheet-full)] max-w-2xl"
    >
      <div ref={peekProbeRef} aria-hidden="true" className="invisible absolute h-[var(--sheet-peek)] w-0" />

      <div className="relative flex h-full flex-col rounded-t-sheet border border-b-0 border-coast bg-paper shadow-[0_-4px_24px_rgba(22,24,29,0.12)]">
        <button
          type="button"
          data-sheet-drag=""
          onClick={handleGrabberClick}
          aria-label={NEXT_LABEL[snap]}
          className={`relative w-full shrink-0 rounded-t-sheet px-4 text-left ${
            header
              ? 'pb-2 pt-5'
              // Reaches 16px above the sheet to stay a 44px target
              : "h-7 before:absolute before:inset-x-0 before:-top-4 before:h-11 before:content-['']"
          }`}
        >
          <span aria-hidden="true" className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-coast" />
          {header}
        </button>

        {peekContent && snap === 'peek' && (
          <div data-sheet-drag="" className="fade-in shrink-0 px-4">{peekContent}</div>
        )}

        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>

      {floatingAction && (
        <div
          key={snap === 'full' ? 'inside' : 'above'}
          className={`fade-in absolute right-4 ${
            snap === 'full' ? 'bottom-[calc(16px+env(safe-area-inset-bottom))]' : '-top-[72px]'
          }`}
        >
          {floatingAction}
        </div>
      )}
    </section>
  )
})

export default BottomSheet
