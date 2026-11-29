import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeMatrixProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeMatrix({
  value,
  size = 148,
  label = 'Session join QR code',
}: QrCodeMatrixProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setDataUrl('');
      return;
    }

    QRCode.toDataURL(value, {
      width: Math.max(360, size * 2),
      margin: 1,
      errorCorrectionLevel: value.length > 350 ? 'L' : 'M',
      color: {
        dark: '#090A0E',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setDataUrl(url);
          setError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <div
      className="inline-flex items-center justify-center p-2.5 rounded-xl bg-white shrink-0"
      style={{ width: size, height: size }}
    >
      {error ? (
        <span className="text-[11px] font-mono text-slate-800 text-center px-2">
          QR Unavailable
        </span>
      ) : dataUrl ? (
        <img
          src={dataUrl}
          alt={label}
          className="w-full h-full object-contain"
          style={{ imageRendering: 'pixelated' }}
        />
      ) : (
        <div
          className="w-full h-full rounded bg-slate-200 animate-pulse"
          aria-label="Generating QR code"
        />
      )}
    </div>
  );
}
