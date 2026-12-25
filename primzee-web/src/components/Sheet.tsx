"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

import { Icon } from "./ui";

/** A panel over the page: from the side on wide screens, from the bottom on phones. Filters, and the forms that add or
 *  edit something saved. The browser's own dialog: focus stays inside, Escape closes it, focus goes back after. */
export function Sheet({
  title,
  close,
  open,
  onClose,
  children,
}: {
  title: string;
  close: string; // the close button's label
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open) dialog?.showModal();
    // Also when its page goes away: Next keeps it mounted, hidden, and an open dialog would leave the next one inert.
    return () => dialog?.close();
  }, [open]);
  return (
    <dialog
      className="fsheet"
      data-lenis-prevent=""
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onMouseDown={(e) => e.target === ref.current && ref.current?.close()}
    >
      <div className="fsheet__head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="iconbtn" aria-label={close} onClick={() => ref.current?.close()}>
          <Icon name="close" size={20} />
        </button>
      </div>
      {open && children}
    </dialog>
  );
}
