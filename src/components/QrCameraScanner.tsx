import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { CameraOff, Loader2, ScanLine, X } from 'lucide-react';

interface QrCameraScannerProps {
  onScan: (rawValue: string) => void;
  onClose: () => void;
}

export function QrCameraScanner({ onScan, onClose }: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [status, setStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let lastScanAt = 0;

    const stopCamera = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (stream) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore cleanup errors
          }
        });
        stream = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const startScanner = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setStatus('error');
        setErrorMsg(
          typeof window !== 'undefined' && !window.isSecureContext
            ? 'Camera requires HTTPS.'
            : 'Camera not supported in this browser.'
        );
        return;
      }

      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (cancelled) {
          stopCamera();
          return;
        }

        const video = videoRef.current;
        if (!video) {
          stopCamera();
          return;
        }

        video.srcObject = stream;
        await video.play();

        if (cancelled) {
          stopCamera();
          return;
        }

        setStatus('active');

        const scanFrame = (timestamp: number) => {
          if (cancelled) return;

          const activeVideo = videoRef.current;
          const canvas = canvasRef.current;
          if (
            activeVideo &&
            canvas &&
            activeVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            activeVideo.videoWidth > 0 &&
            activeVideo.videoHeight > 0 &&
            timestamp - lastScanAt >= 120
          ) {
            lastScanAt = timestamp;
            const scale = Math.min(1, 640 / activeVideo.videoWidth);
            const targetW = Math.max(160, Math.round(activeVideo.videoWidth * scale));
            const targetH = Math.max(120, Math.round(activeVideo.videoHeight * scale));

            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }

            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(activeVideo, 0, 0, targetW, targetH);
              const imageData = ctx.getImageData(0, 0, targetW, targetH);
              const decoded = jsQR(imageData.data, targetW, targetH, {
                inversionAttempts: 'attemptBoth',
              });
              if (decoded && decoded.data && decoded.data.trim().length >= 4) {
                const payload = decoded.data.trim();
                stopCamera();
                onScanRef.current(payload);
                return;
              }
            }
          }

          rafId = requestAnimationFrame(scanFrame);
        };

        rafId = requestAnimationFrame(scanFrame);
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera permission denied. Enable camera access or enter the room code.'
            : 'Unable to open camera. Enter the room code below.';
        setErrorMsg(msg);
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, []);

  return (
    <div className="rounded-2xl border border-cyan-400/35 bg-[#07080F] overflow-hidden">
      <div className="relative aspect-[4/3] max-h-[220px] w-full bg-black flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover ${
            status === 'active' ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

        {status === 'active' && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="w-40 h-40 relative">
              <span className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-cyan-400 rounded-tl-md" />
              <span className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-cyan-400 rounded-tr-md" />
              <span className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-fuchsia-400 rounded-bl-md" />
              <span className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-fuchsia-400 rounded-br-md" />
            </div>
          </div>
        )}

        {status === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
            <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
            <span>Opening camera...</span>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-5 text-center">
            <CameraOff className="w-6 h-6 text-rose-400" />
            <p className="text-xs text-rose-300 leading-snug">{errorMsg}</p>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Camera Scanner"
          className="absolute top-2.5 right-2.5 min-h-[36px] min-w-[36px] rounded-xl bg-black/70 hover:bg-black/90 border border-white/15 text-white flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3 py-2 bg-[#0A0C16] border-t border-white/10 flex items-center justify-between gap-2 text-[11px] text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <ScanLine className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>Point camera at host QR code</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-cyan-400 hover:text-cyan-300 font-semibold shrink-0"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
