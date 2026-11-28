export type TorchStatus =
  | 'idle'
  | 'requesting'
  | 'ready'
  | 'unsupported'
  | 'denied'
  | 'error';

type TorchConstraint = MediaTrackConstraintSet & { torch?: boolean };
type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchSettings = MediaTrackSettings & { torch?: boolean };

function isIosWebKit(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  );
}

export function isInsideIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export class TorchController {
  private stream: MediaStream | null = null;
  private track: MediaStreamTrack | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private status: TorchStatus = 'idle';
  private message = '';
  private currentOn = false;
  private desiredOn = false;
  private applying = false;
  private lastApplyAt = 0;
  private pendingTimer: number | null = null;

  public getStatus(): { status: TorchStatus; message: string; isOn: boolean } {
    return {
      status: this.status,
      message: this.message,
      isOn: this.currentOn,
    };
  }

  private async attachHiddenVideo(stream: MediaStream): Promise<void> {
    if (typeof document === 'undefined') return;
    this.detachHiddenVideo();

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.style.position = 'fixed';
    video.style.width = '1px';
    video.style.height = '1px';
    video.style.bottom = '0';
    video.style.right = '0';
    video.style.opacity = '0';
    video.style.pointerEvents = 'none';
    video.style.zIndex = '-1';
    video.srcObject = stream;
    document.body.appendChild(video);
    this.videoEl = video;

    try {
      await video.play();
    } catch {
      // Ignore autoplay errors when page already had user gesture
    }
  }

  private detachHiddenVideo(): void {
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.srcObject = null;
        this.videoEl.remove();
      } catch {
        // Ignore cleanup errors
      }
      this.videoEl = null;
    }
  }

  private async verifyTorchSupport(track: MediaStreamTrack): Promise<boolean> {
    const caps =
      typeof track.getCapabilities === 'function'
        ? (track.getCapabilities() as TorchCapabilities)
        : {};
    if (caps.torch === true) {
      return true;
    }

    // Some Chromium builds only populate torch state after applying the constraint.
    // Never treat a silent no-op as supported: verify capabilities or settings actually report torch === true.
    try {
      await track.applyConstraints({
        advanced: [{ torch: true } as TorchConstraint],
      });
      const afterCaps =
        typeof track.getCapabilities === 'function'
          ? (track.getCapabilities() as TorchCapabilities)
          : {};
      const afterSettings =
        typeof track.getSettings === 'function'
          ? (track.getSettings() as TorchSettings)
          : {};
      const supported =
        afterCaps.torch === true || afterSettings.torch === true;
      await track
        .applyConstraints({
          advanced: [{ torch: false } as TorchConstraint],
        })
        .catch(() => {});
      return supported;
    } catch {
      return false;
    }
  }

  private async findTorchCapableStream(): Promise<{
    stream: MediaStream;
    track: MediaStreamTrack;
  } | null> {
    const initialStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
      },
      audio: false,
    });

    const initialTrack = initialStream.getVideoTracks()[0];
    if (initialTrack) {
      await this.attachHiddenVideo(initialStream);
      if (await this.verifyTorchSupport(initialTrack)) {
        return { stream: initialStream, track: initialTrack };
      }
    }

    // On multi-camera Android phones, the default rear lens (e.g. wide-angle) may lack torch.
    // Stop the initial stream first, then check other rear videoinput devices.
    this.detachHiddenVideo();
    initialStream.getTracks().forEach((t) => t.stop());

    if (typeof navigator.mediaDevices.enumerateDevices !== 'function') {
      return null;
    }

    const devices = await navigator.mediaDevices.enumerateDevices();
    const initialId = initialTrack?.getSettings?.().deviceId;
    const rearCandidates = devices
      .filter(
        (d) =>
          d.kind === 'videoinput' &&
          d.deviceId &&
          d.deviceId !== initialId &&
          !/front|user|selfie|facetime/i.test(d.label)
      )
      .sort((a, b) => {
        const aBack = /back|rear|environment/i.test(a.label) ? 0 : 1;
        const bBack = /back|rear|environment/i.test(b.label) ? 0 : 1;
        return aBack - bBack;
      });

    for (const candidate of rearCandidates) {
      try {
        const altStream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: candidate.deviceId } },
          audio: false,
        });
        const altTrack = altStream.getVideoTracks()[0];
        if (altTrack) {
          await this.attachHiddenVideo(altStream);
          if (await this.verifyTorchSupport(altTrack)) {
            return { stream: altStream, track: altTrack };
          }
        }
        this.detachHiddenVideo();
        altStream.getTracks().forEach((t) => t.stop());
      } catch {
        // Try next rear camera candidate
      }
    }

    return null;
  }

  public async enable(): Promise<{ status: TorchStatus; message: string }> {
    if (this.track && this.status === 'ready') {
      return { status: this.status, message: this.message };
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.status = 'unsupported';
      this.message = 'Camera torch requires HTTPS on a supported mobile browser.';
      return { status: this.status, message: this.message };
    }

    this.status = 'requesting';
    this.message = 'Requesting camera access...';

    try {
      const found = await this.findTorchCapableStream();
      if (!found) {
        this.status = 'unsupported';
        this.message = isIosWebKit()
          ? 'iPhone/iPad Safari blocks camera flash LEDs from web apps. Use Android Chrome for LED, or full-screen display.'
          : 'No controllable camera LED flash found on this device.';
        return { status: this.status, message: this.message };
      }

      const { stream, track } = found;
      this.stream = stream;
      this.track = track;
      this.currentOn = false;
      this.desiredOn = false;
      this.status = 'ready';
      this.message = 'Camera LED ready';

      track.onended = () => {
        this.detachHiddenVideo();
        this.track = null;
        this.stream = null;
        this.currentOn = false;
        this.status = 'idle';
        this.message = 'Camera track stopped.';
      };

      return { status: this.status, message: this.message };
    } catch (err) {
      this.detachHiddenVideo();
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.status = 'denied';
        this.message = isInsideIframe()
          ? 'Camera permission blocked in preview frame — open direct tab or allow Camera in site settings.'
          : 'Camera permission denied — allow Camera in your browser site settings and tap again.';
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        this.status = 'unsupported';
        this.message = isIosWebKit()
          ? 'iPhone/iPad Safari does not allow web camera LED flash control.'
          : 'No rear camera flash found on this device.';
      } else {
        this.status = 'error';
        this.message =
          err instanceof Error ? err.message : 'Unable to start camera LED.';
      }
      return { status: this.status, message: this.message };
    }
  }

  public setTorch(on: boolean): void {
    this.desiredOn = on;
    if (!this.track || this.status !== 'ready') return;
    if (this.applying) return;
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.pendingTimer !== null) {
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }

    const elapsed = performance.now() - this.lastApplyAt;
    const minIntervalMs = 36;
    if (elapsed >= minIntervalMs) {
      void this.flush();
    } else {
      this.pendingTimer = window.setTimeout(() => {
        this.pendingTimer = null;
        void this.flush();
      }, minIntervalMs - elapsed);
    }
  }

  private async flush(): Promise<void> {
    if (this.applying || !this.track || this.status !== 'ready') return;
    if (this.desiredOn === this.currentOn) return;

    const target = this.desiredOn;
    this.applying = true;
    try {
      await this.track.applyConstraints({
        advanced: [{ torch: target } as TorchConstraint],
      });
      this.currentOn = target;
      this.lastApplyAt = performance.now();
    } catch {
      // Ignore transient hardware constraint errors during rapid strobing
    } finally {
      this.applying = false;
      if (this.track && this.status === 'ready' && this.desiredOn !== this.currentOn) {
        this.scheduleFlush();
      }
    }
  }

  public async disable(): Promise<void> {
    this.desiredOn = false;
    if (this.pendingTimer !== null) {
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }

    if (this.track) {
      try {
        await this.track.applyConstraints({
          advanced: [{ torch: false } as TorchConstraint],
        });
      } catch {
        // Ignore shutdown constraint errors
      }
      this.track.onended = null;
    }

    this.detachHiddenVideo();

    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
    }

    this.track = null;
    this.stream = null;
    this.currentOn = false;
    this.applying = false;
    this.status = 'idle';
    this.message = '';
  }
}

export const torchController = new TorchController();
