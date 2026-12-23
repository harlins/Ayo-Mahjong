import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** A popup over everything. It is attached to the page itself: inside the banner, the hand or the side panel it would
 * share their layer, and anything on a higher one would show through it. */
export function Modal({ className = '', onClose, children }: { className?: string; onClose?: () => void; children: ReactNode }) {
  return createPortal(
    <div className={`modal-backdrop ${className}`} onClick={onClose}>
      {children}
    </div>,
    document.body,
  )
}
