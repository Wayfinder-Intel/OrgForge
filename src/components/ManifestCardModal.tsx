import { useEffect, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { copyPngBlobToClipboard, downloadPngBlob } from '../utils/manifestCard';

export interface ManifestCardModalData {
  title: string;
  filename: string;
  blob: Blob;
}

interface ManifestCardModalProps {
  card: ManifestCardModalData;
  onClose: () => void;
}

export function ManifestCardModal({ card, onClose }: ManifestCardModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(card.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [card.blob]);

  async function handleCopy() {
    setCopyFailed(false);
    const ok = await copyPngBlobToClipboard(card.blob);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } else {
      setCopyFailed(true);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D0F13]/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={card.title}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl border border-[#9AA2AF]/70 bg-[#15171C] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="pointer-events-none absolute -top-px -left-px h-3 w-3 border-t-2 border-l-2 border-white" />
        <span className="pointer-events-none absolute -top-px -right-px h-3 w-3 border-t-2 border-r-2 border-white" />
        <span className="pointer-events-none absolute -bottom-px -left-px h-3 w-3 border-b-2 border-l-2 border-white" />
        <span className="pointer-events-none absolute -right-px -bottom-px h-3 w-3 border-r-2 border-b-2 border-white" />

        <div className="ref-strip">
          <span>// {card.title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ref-btn-steel p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {previewUrl && (
            <div className="overflow-hidden border border-[#2B323E] bg-[#0E1014] p-1">
              <img
                src={previewUrl}
                alt={card.title}
                className="block h-auto w-full"
              />
            </div>
          )}

          {copyFailed && (
            <p className="font-mono-tech text-[11px] text-[#F2A679]">
              Browser blocked clipboard image write — use DOWNLOAD PNG instead.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
              READY TO PASTE IN DISCORD (CTRL+V) OR PRINT
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadPngBlob(card.blob, card.filename)}
                className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 px-3 py-2 text-[10px] tracking-wider uppercase"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-4 py-2 text-[10px] tracking-wider uppercase"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Copied! Ctrl+V in Discord</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Image</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
