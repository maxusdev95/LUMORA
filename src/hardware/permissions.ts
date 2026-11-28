import { isInsideIframe, torchController } from './torchController';

export type BrowserPermissionState =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unsupported';

export interface AppPermissionsSnapshot {
  microphone: BrowserPermissionState;
  camera: BrowserPermissionState;
  wakeLock: 'supported' | 'unsupported';
  secureContext: boolean;
  insideIframe: boolean;
}

async function queryPermission(
  name: 'microphone' | 'camera'
): Promise<BrowserPermissionState> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return 'unsupported';
  }

  if (
    typeof navigator.permissions !== 'undefined' &&
    typeof navigator.permissions.query === 'function'
  ) {
    try {
      const status = await navigator.permissions.query({
        name: name as PermissionName,
      });
      if (
        status.state === 'granted' ||
        status.state === 'prompt' ||
        status.state === 'denied'
      ) {
        return status.state;
      }
    } catch {
      // Safari / older browsers may not support querying 'camera' or 'microphone'
    }
  }

  return 'prompt';
}

export async function checkAppPermissions(): Promise<AppPermissionsSnapshot> {
  const [microphone, camera] = await Promise.all([
    queryPermission('microphone'),
    queryPermission('camera'),
  ]);

  const wakeLock =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator
      ? 'supported'
      : 'unsupported';

  const secureContext =
    typeof window !== 'undefined' ? window.isSecureContext : false;

  return {
    microphone,
    camera,
    wakeLock,
    secureContext,
    insideIframe: isInsideIframe(),
  };
}

export async function requestMicrophonePermission(): Promise<{
  state: BrowserPermissionState;
  message: string;
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return {
      state: 'unsupported',
      message: 'Microphone API unavailable in this browser or non-HTTPS URL.',
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    stream.getTracks().forEach((t) => t.stop());
    return {
      state: 'granted',
      message: 'Microphone access granted for beat sync.',
    };
  } catch (err) {
    const domErr = err as DOMException | undefined;
    if (
      domErr?.name === 'NotAllowedError' ||
      domErr?.name === 'PermissionDeniedError'
    ) {
      return {
        state: 'denied',
        message: isInsideIframe()
          ? 'Blocked inside embedded frame. Open standalone tab or enable Microphone in site settings.'
          : 'Microphone denied. Enable it in browser Site Settings and retry.',
      };
    }
    return {
      state: 'unsupported',
      message: domErr?.message || 'No usable microphone detected.',
    };
  }
}

export async function requestCameraTorchPermission(): Promise<{
  state: BrowserPermissionState;
  torchSupported: boolean;
  message: string;
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return {
      state: 'unsupported',
      torchSupported: false,
      message: 'Camera API unavailable in this browser or non-HTTPS URL.',
    };
  }

  const res = await torchController.enable();
  await torchController.disable();

  if (res.status === 'ready') {
    return {
      state: 'granted',
      torchSupported: true,
      message: 'Camera & rear LED flash ready.',
    };
  }
  if (res.status === 'denied') {
    return {
      state: 'denied',
      torchSupported: false,
      message: res.message,
    };
  }
  if (res.status === 'unsupported') {
    // Camera permission may still be granted even if iOS/desktop lacks web torch capability
    const cameraState = await queryPermission('camera');
    return {
      state: cameraState,
      torchSupported: false,
      message: res.message,
    };
  }

  return {
    state: 'prompt',
    torchSupported: false,
    message: res.message,
  };
}
