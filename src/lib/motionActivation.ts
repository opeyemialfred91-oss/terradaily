export interface MotionPermissionStateInput {
  dmSupported: boolean;
  requiresPermissionCall: boolean;
  grantedInSession: boolean;
}

/**
 * Resolves the honest current-session browser motion permission state.
 * On iOS Safari/PWA (where DeviceMotionEvent.requestPermission exists), a
 * remembered localStorage flag from a previous session MUST NOT masquerade as
 * an active in-session OS grant.
 */
export function resolveBrowserMotionPermissionState({
  dmSupported,
  requiresPermissionCall,
  grantedInSession,
}: MotionPermissionStateInput): 'granted' | 'prompt' | 'unsupported' {
  if (!dmSupported) return 'unsupported';
  if (!requiresPermissionCall) return 'granted';
  return grantedInSession ? 'granted' : 'prompt';
}

export interface AutoStartWebMotionInput {
  effectiveAutoStart: boolean;
  userPaused: boolean;
  accelerometerActive: boolean;
  permissionState: 'idle' | 'granted' | 'denied' | 'unsupported';
  dmSupported: boolean;
  requiresPermissionCall: boolean;
  grantedInSession: boolean;
}

export function shouldAutoStartWebMotion({
  effectiveAutoStart,
  userPaused,
  accelerometerActive,
  permissionState,
  dmSupported,
  requiresPermissionCall,
  grantedInSession,
}: AutoStartWebMotionInput): boolean {
  if (!effectiveAutoStart || userPaused || accelerometerActive) return false;
  if (permissionState === 'denied' || permissionState === 'unsupported') return false;
  if (!dmSupported) return false;
  if (requiresPermissionCall && !grantedInSession) return false;
  return true;
}

export function shouldPromptBrowserMotionTap(params: {
  isNative: boolean;
  requiresPermissionCall: boolean;
  accelerometerActive: boolean;
  grantedInSession: boolean;
}): boolean {
  return (
    !params.isNative &&
    params.requiresPermissionCall &&
    !params.accelerometerActive &&
    !params.grantedInSession
  );
}

export function shouldReactivateWebMotionOnResume(params: {
  accelerometerActive: boolean;
  isNative: boolean;
  userPaused: boolean;
  wasHidden: boolean;
  lastValidSampleMs: number;
  nowMs: number;
  stallThresholdMs?: number;
}): boolean {
  if (!params.accelerometerActive || params.isNative || params.userPaused) {
    return false;
  }
  if (params.wasHidden) return true;
  const threshold = params.stallThresholdMs ?? 3500;
  if (params.lastValidSampleMs <= 0) return true;
  return params.nowMs - params.lastValidSampleMs >= threshold;
}

export interface MotionEventTargetLike {
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

/**
 * Registers a single `devicemotion` listener and returns an idempotent cleanup
 * function so duplicate listeners and duplicate step events cannot accumulate.
 */
export function attachSingleDeviceMotionListener<T extends Event = DeviceMotionEvent>(
  target: MotionEventTargetLike,
  handler: (event: T) => void
): () => void {
  let attached = true;
  const wrapped: EventListener = (ev) => {
    if (!attached) return;
    handler(ev as T);
  };
  target.addEventListener('devicemotion', wrapped);
  return () => {
    if (!attached) return;
    attached = false;
    target.removeEventListener('devicemotion', wrapped);
  };
}
