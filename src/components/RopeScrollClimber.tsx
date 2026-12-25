import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type RopeScrollDirection = 'idle' | 'down' | 'up';

export interface RopeTrackRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
}

export interface RopeViewportSize {
  width: number;
  height: number;
}

export interface RopeTrackBounds {
  top: number;
  height: number;
  trackX: number;
  climberWidth: number;
  climberHeight: number;
  ropeOffsetX: number;
  travel: number;
}

export const ROPE_CLIMBER_IMAGE_SRC = '/assets/rope_scroll_climber.png';
export const ROPE_CLIMBER_ASPECT_RATIO = 320 / 111;
export const ROPE_MIN_SCROLLABLE_RANGE = 24;
export const ROPE_IDLE_HIDE_MS = 1400;

/**
 * Clamp scroll progress safely into [0, 1].
 */
export function clampRopeProgress(scrollTop: number, maxScroll: number): number {
  if (!Number.isFinite(scrollTop) || !Number.isFinite(maxScroll) || maxScroll <= 0) {
    return 0;
  }
  const raw = scrollTop / maxScroll;
  if (raw <= 0) return 0;
  if (raw >= 1) return 1;
  return raw;
}

/**
 * Detect vertical scroll direction, ignoring sub-pixel bounce jitter.
 */
export function detectRopeScrollDirection(
  prevScrollTop: number,
  nextScrollTop: number,
  prevDirection: RopeScrollDirection = 'idle'
): RopeScrollDirection {
  const delta = nextScrollTop - prevScrollTop;
  if (delta > 0.5) return 'down';
  if (delta < -0.5) return 'up';
  return prevDirection;
}

/**
 * Determine whether a DOM element represents a meaningful vertical scroll container.
 */
export function isScrollableVerticalTarget(
  scrollHeight: number,
  clientHeight: number,
  overflowY: string
): boolean {
  if (!Number.isFinite(scrollHeight) || !Number.isFinite(clientHeight)) return false;
  if (scrollHeight - clientHeight <= ROPE_MIN_SCROLLABLE_RANGE) return false;
  return overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
}

/**
 * Determine whether the Rope Scroll Climber overlay should be active.
 */
export function shouldShowRopeClimber(params: {
  enabled: boolean;
  isMapTab: boolean;
  prefersReducedMotion: boolean;
  forceEnabled?: boolean;
}): boolean {
  if (params.prefersReducedMotion) return false;
  if (params.forceEnabled) return true;
  return Boolean(params.enabled && !params.isMapTab);
}

/**
 * Compute clamped overlay track & climber geometry for either main document scroll
 * or any nested scrollable container (e.g. Sage chat, drawer, advisor panel).
 */
export function computeRopeTrackBounds(
  targetRect: RopeTrackRect | null,
  viewport: RopeViewportSize,
  isDocumentScroll: boolean
): RopeTrackBounds {
  const safeVw = Math.max(240, viewport.width || 1024);
  const safeVh = Math.max(240, viewport.height || 768);
  const isMobile = safeVw < 640;

  if (isDocumentScroll || !targetRect) {
    const climberWidth = isMobile ? 36 : 44;
    const climberHeight = Math.round(climberWidth * ROPE_CLIMBER_ASPECT_RATIO);
    const top = isMobile ? 64 : 72;
    const height = Math.max(climberHeight + 12, safeVh - top - 16);
    const rightMargin = isMobile ? 4 : 10;
    const trackX = Math.max(4, safeVw - climberWidth - rightMargin);
    // Horizontal center of the rope inside the 111x320 cutout (~47% across)
    const ropeOffsetX = Math.round(climberWidth * 0.47);
    return {
      top,
      height,
      trackX,
      climberWidth,
      climberHeight,
      ropeOffsetX,
      travel: Math.max(0, height - climberHeight),
    };
  }

  const climberWidth = isMobile ? 32 : 40;
  const climberHeight = Math.round(climberWidth * ROPE_CLIMBER_ASPECT_RATIO);
  const minTrackHeight = Math.min(climberHeight + 16, Math.max(88, safeVh - 24));
  const rawTop = Math.max(12, Math.min(targetRect.top + 8, safeVh - minTrackHeight - 12));
  const rawBottom = Math.min(
    safeVh - 12,
    Math.max(rawTop + minTrackHeight, targetRect.bottom - 8)
  );
  const height = Math.max(minTrackHeight, rawBottom - rawTop);
  const insetRight = isMobile ? 2 : 6;
  const trackX = Math.max(
    4,
    Math.min(safeVw - climberWidth - 4, targetRect.right - climberWidth - insetRight)
  );
  const ropeOffsetX = Math.round(climberWidth * 0.47);

  return {
    top: Math.round(rawTop),
    height: Math.round(height),
    trackX: Math.round(trackX),
    climberWidth,
    climberHeight,
    ropeOffsetX,
    travel: Math.max(0, Math.round(height) - climberHeight),
  };
}

interface RopeScrollClimberProps {
  enabled: boolean;
  isMapTab?: boolean;
  forceEnabled?: boolean;
}

interface ActiveTrackState {
  bounds: RopeTrackBounds;
  progress: number;
  direction: RopeScrollDirection;
  visible: boolean;
  hopping: boolean;
}

const DEFAULT_BOUNDS: RopeTrackBounds = {
  top: 72,
  height: 520,
  trackX: 960,
  climberWidth: 44,
  climberHeight: 127,
  ropeOffsetX: 21,
  travel: 393,
};

function getDocumentScrollingElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const el = document.scrollingElement || document.documentElement || document.body;
  return el instanceof HTMLElement ? el : null;
}

function measureActiveScrollTarget(
  target: EventTarget | null
): { key: HTMLElement | 'document'; isDocument: boolean; scrollTop: number; maxScroll: number; rect: RopeTrackRect | null } | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  const isDocTarget =
    target === null ||
    target === document ||
    target === window ||
    target === document.documentElement ||
    target === document.body ||
    target === document.scrollingElement;

  if (isDocTarget) {
    const docEl = getDocumentScrollingElement();
    if (!docEl) return null;
    const maxScroll = Math.max(0, docEl.scrollHeight - window.innerHeight);
    if (maxScroll <= ROPE_MIN_SCROLLABLE_RANGE) return null;
    return {
      key: 'document',
      isDocument: true,
      scrollTop: window.scrollY || docEl.scrollTop || 0,
      maxScroll,
      rect: null,
    };
  }

  if (!(target instanceof HTMLElement)) return null;
  if (!target.isConnected) return null;

  const computed = window.getComputedStyle(target);
  if (computed.display === 'none' || computed.visibility === 'hidden') return null;
  if (!isScrollableVerticalTarget(target.scrollHeight, target.clientHeight, computed.overflowY)) {
    return null;
  }

  const domRect = target.getBoundingClientRect();
  if (domRect.width < 120 || domRect.height < 80) return null;
  if (domRect.bottom <= 0 || domRect.top >= window.innerHeight) return null;

  return {
    key: target,
    isDocument: false,
    scrollTop: target.scrollTop,
    maxScroll: Math.max(0, target.scrollHeight - target.clientHeight),
    rect: {
      top: domRect.top,
      bottom: domRect.bottom,
      left: domRect.left,
      right: domRect.right,
      height: domRect.height,
    },
  };
}

export function RopeScrollClimber({
  enabled,
  isMapTab = false,
  forceEnabled = false,
}: RopeScrollClimberProps) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [trackState, setTrackState] = useState<ActiveTrackState>({
    bounds: DEFAULT_BOUNDS,
    progress: 0,
    direction: 'idle',
    visible: false,
    hopping: false,
  });

  const activeTargetRef = useRef<HTMLElement | 'document' | null>(null);
  const prevScrollTopRef = useRef(0);
  const directionRef = useRef<RopeScrollDirection>('idle');
  const hideTimerRef = useRef<number | null>(null);
  const hopTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const peekRafRef = useRef<number | null>(null);
  const pendingEventTargetRef = useRef<EventTarget | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  const active = shouldShowRopeClimber({
    enabled,
    isMapTab,
    prefersReducedMotion,
    forceEnabled,
  });

  useEffect(() => {
    if (!active) {
      activeTargetRef.current = null;
      directionRef.current = 'idle';
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      if (hopTimerRef.current !== null) {
        window.clearTimeout(hopTimerRef.current);
        hopTimerRef.current = null;
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (peekRafRef.current !== null) {
        window.cancelAnimationFrame(peekRafRef.current);
        peekRafRef.current = null;
      }
      setTrackState((prev) => (prev.visible ? { ...prev, visible: false, hopping: false } : prev));
      return;
    }

    const scheduleIdleHide = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        setTrackState((prev) =>
          prev.visible ? { ...prev, visible: false, direction: 'idle' } : prev
        );
      }, ROPE_IDLE_HIDE_MS);
    };

    const flushUpdate = () => {
      rafRef.current = null;
      const measured = measureActiveScrollTarget(pendingEventTargetRef.current);
      if (!measured) return;

      const isContainerSwitch =
        activeTargetRef.current !== null && activeTargetRef.current !== measured.key;

      const nextDirection = isContainerSwitch
        ? 'down'
        : detectRopeScrollDirection(
            prevScrollTopRef.current,
            measured.scrollTop,
            directionRef.current
          );

      activeTargetRef.current = measured.key;
      prevScrollTopRef.current = measured.scrollTop;
      directionRef.current = nextDirection;

      const bounds = computeRopeTrackBounds(
        measured.rect,
        { width: window.innerWidth, height: window.innerHeight },
        measured.isDocument
      );
      const progress = clampRopeProgress(measured.scrollTop, measured.maxScroll);

      if (isContainerSwitch) {
        if (hopTimerRef.current !== null) {
          window.clearTimeout(hopTimerRef.current);
        }
        hopTimerRef.current = window.setTimeout(() => {
          setTrackState((prev) => (prev.hopping ? { ...prev, hopping: false } : prev));
        }, 440);
      }

      setTrackState({
        bounds,
        progress,
        direction: nextDirection,
        visible: true,
        hopping: isContainerSwitch,
      });

      scheduleIdleHide();
    };

    const handleScroll = (event: Event) => {
      pendingEventTargetRef.current = event.target;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(flushUpdate);
      }
    };

    const handleResize = () => {
      const currentKey = activeTargetRef.current;
      if (!currentKey) return;
      const measured = measureActiveScrollTarget(currentKey === 'document' ? document : currentKey);
      if (!measured) {
        setTrackState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const bounds = computeRopeTrackBounds(
        measured.rect,
        { width: window.innerWidth, height: window.innerHeight },
        measured.isDocument
      );
      const progress = clampRopeProgress(measured.scrollTop, measured.maxScroll);
      setTrackState((prev) => ({
        ...prev,
        bounds,
        progress,
      }));
    };

    document.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    window.addEventListener('resize', handleResize, { passive: true });

    if (forceEnabled) {
      peekRafRef.current = window.requestAnimationFrame(() => {
        peekRafRef.current = null;
        const onboardingEl = document.querySelector('[data-onboarding-scroll="true"]');
        const measured =
          (onboardingEl ? measureActiveScrollTarget(onboardingEl) : null) ??
          measureActiveScrollTarget(document);
        if (!measured) return;

        activeTargetRef.current = measured.key;
        prevScrollTopRef.current = measured.scrollTop;
        directionRef.current = 'down';

        const bounds = computeRopeTrackBounds(
          measured.rect,
          { width: window.innerWidth, height: window.innerHeight },
          measured.isDocument
        );
        const progress = clampRopeProgress(measured.scrollTop, measured.maxScroll);

        setTrackState({
          bounds,
          progress,
          direction: 'down',
          visible: true,
          hopping: false,
        });
        scheduleIdleHide();
      });
    }

    return () => {
      document.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('resize', handleResize);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      if (hopTimerRef.current !== null) {
        window.clearTimeout(hopTimerRef.current);
        hopTimerRef.current = null;
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (peekRafRef.current !== null) {
        window.cancelAnimationFrame(peekRafRef.current);
        peekRafRef.current = null;
      }
    };
  }, [active, forceEnabled]);

  if (!active || typeof document === 'undefined') {
    return null;
  }

  const { bounds, progress, direction, visible, hopping } = trackState;
  const climberY = Math.round(bounds.travel * progress);
  const tiltDeg = direction === 'down' ? 1.1 : direction === 'up' ? -1.4 : 0;
  const stretchY = direction === 'down' ? 1.015 : direction === 'up' ? 0.985 : 1;

  const trackTransition = hopping
    ? 'transform 420ms cubic-bezier(0.22, 1.22, 0.36, 1), height 340ms ease-out, opacity 260ms ease-out'
    : 'opacity 320ms ease-out';

  const climberTransition = hopping
    ? 'transform 420ms cubic-bezier(0.22, 1.22, 0.36, 1)'
    : 'transform 110ms linear';

  const ropeWidth = bounds.climberWidth >= 40 ? 3 : 2.5;
  const upperRopeX = Math.round(bounds.climberWidth * 0.45) - ropeWidth / 2;
  const lowerRopeX = Math.round(bounds.climberWidth * 0.49) - ropeWidth / 2;
  const upperRopeHeight = Math.max(0, climberY + 6);
  const lowerRopeTop = Math.max(0, climberY + bounds.climberHeight - 6);
  const lowerRopeHeight = Math.max(0, bounds.height - lowerRopeTop);

  return createPortal(
    <div
      data-testid="rope-scroll-climber"
      data-visible={visible ? 'true' : 'false'}
      data-direction={direction}
      aria-hidden="true"
      className="fixed inset-0 z-[135] pointer-events-none select-none overflow-hidden"
    >
      <div
        data-testid="rope-scroll-track"
        className="absolute top-0 left-0 will-change-transform"
        style={{
          width: `${bounds.climberWidth}px`,
          height: `${bounds.height}px`,
          transform: `translate3d(${bounds.trackX}px, ${bounds.top}px, 0)`,
          opacity: visible ? 1 : 0,
          transition: trackTransition,
        }}
      >
        {/* Top rope segment anchored to the top of the active scroll container */}
        {upperRopeHeight > 0 && (
          <div
            data-testid="rope-scroll-line-top"
            className="absolute top-0 rounded-full"
            style={{
              left: `${upperRopeX}px`,
              width: `${ropeWidth}px`,
              height: `${upperRopeHeight}px`,
              backgroundImage:
                'repeating-linear-gradient(155deg, #c7954d 0px, #c7954d 4px, #855a27 4px, #855a27 7px, #dfb873 7px, #dfb873 9px)',
              boxShadow: '0 0 0 0.5px rgba(40, 26, 10, 0.35)',
              opacity: 0.9,
            }}
          />
        )}

        {/* Bottom rope segment extending cleanly down to the bottom of the active scroll container */}
        {lowerRopeHeight > 0 && (
          <div
            data-testid="rope-scroll-line-bottom"
            className="absolute rounded-full"
            style={{
              top: `${lowerRopeTop}px`,
              left: `${lowerRopeX}px`,
              width: `${ropeWidth}px`,
              height: `${lowerRopeHeight}px`,
              backgroundImage:
                'repeating-linear-gradient(155deg, #c7954d 0px, #c7954d 4px, #855a27 4px, #855a27 7px, #dfb873 7px, #dfb873 9px)',
              boxShadow: '0 0 0 0.5px rgba(40, 26, 10, 0.35)',
              opacity: 0.65,
            }}
          />
        )}

        {/* Subtle knot anchor at the top edge of the rope */}
        <div
          className="absolute -top-0.5 rounded-full"
          style={{
            left: `${upperRopeX - 2}px`,
            width: `${ropeWidth + 4}px`,
            height: `${ropeWidth + 3}px`,
            backgroundColor: '#8d5f29',
            border: '1px solid rgba(40, 26, 10, 0.45)',
          }}
        />

        {/* Cutout climber moving along the rope */}
        <div
          data-testid="rope-scroll-character"
          className="absolute top-0 left-0 will-change-transform"
          style={{
            width: `${bounds.climberWidth}px`,
            height: `${bounds.climberHeight}px`,
            transform: `translate3d(0, ${climberY}px, 0) rotate(${tiltDeg}deg) scaleY(${stretchY})`,
            transformOrigin: '45% 2%',
            transition: climberTransition,
          }}
        >
          <img
            src={ROPE_CLIMBER_IMAGE_SRC}
            alt=""
            width={bounds.climberWidth}
            height={bounds.climberHeight}
            draggable={false}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain pointer-events-none select-none"
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
