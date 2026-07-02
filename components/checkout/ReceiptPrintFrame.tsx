'use client';

type ReceiptPrintFrameProps = {
  saleId: string;
  printNonce: number;
};

export function ReceiptPrintFrame({ saleId, printNonce }: ReceiptPrintFrameProps) {
  return (
    <iframe
      key={`${saleId}-${printNonce}`}
      src={`/print/receipt/${saleId}?autoprint=1`}
      title="Receipt print frame"
      aria-hidden
      tabIndex={-1}
      style={{ position: 'fixed', right: 0, bottom: 0, width: 0, height: 0, border: 0, visibility: 'hidden' }}
    />
  );
}
