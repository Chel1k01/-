import { useLayoutEffect, useRef, type ReactNode } from "react";

export function JournalBookingDialog({ id, title, children, onClose }: {
  id: number; title?: string; children: ReactNode; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return <dialog className="journal-booking-modal" ref={dialog} aria-labelledby="journal-detail-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="journal-detail-heading">
      <div>
        {title && <p className="journal-secondary">Заявка №{id}</p>}
        <h2 id="journal-detail-title">{title ?? `Заявка №${id}`}</h2>
      </div>
      <button type="button" className="crm-button crm-button--plain" onClick={close} autoFocus>Закрыть</button>
    </header>
    <div className="journal-detail journal-booking-detail">{children}</div>
  </dialog>;
}
