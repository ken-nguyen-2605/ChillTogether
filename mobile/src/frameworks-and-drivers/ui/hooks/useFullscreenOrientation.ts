import { useCallback, useEffect, useRef } from "react";
import * as ScreenOrientation from "expo-screen-orientation";
import { Accelerometer } from "expo-sensors";

/**
 * Layer 4 (Frameworks & Drivers): orientation control for the YouTube fullscreen toggle that
 * respects the phone's own rotation lock.
 *
 * - System rotation lock ON  → no auto-rotation; only the zoom in / zoom out buttons rotate.
 * - System rotation lock OFF → normal auto-rotation keeps working, also after using the buttons.
 *
 * Neither iOS nor Expo Go exposes the rotation-lock setting, so it is *learned* passively: while
 * our app lock is released, if the phone is held sideways for ~1s and the UI stays portrait the
 * system lock is on; if the UI rotates it is off. The app itself never rotates the screen from a
 * sensor reading (that raced with the OS and caused flicker) — it only decides *when to release*
 * a button-initiated lock so the OS agrees with what's on screen.
 */

type Held = "PORTRAIT" | "LANDSCAPE";
type Mode = "AUTO" | "LOCKED_LANDSCAPE" | "LOCKED_PORTRAIT";

const SAMPLE_INTERVAL_MS = 200;
const DOMINANT_AXIS_G = 0.75;
const MINOR_AXIS_G = 0.45;
/** ~0.6s holding still before releasing a lock; ~1s before learning the system setting. */
const RELEASE_SAMPLES = 3;
const LEARN_SAMPLES = 5;

/** null = unknown. Kept for the app session (the user can toggle it in Control Center anytime). */
let learnedSystemRotationLock: boolean | null = null;

function heldAs(x: number, y: number): Held | null {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ay > DOMINANT_AXIS_G && ax < MINOR_AXIS_G) {
    return "PORTRAIT";
  }
  if (ax > DOMINANT_AXIS_G && ay < MINOR_AXIS_G) {
    return "LANDSCAPE";
  }
  return null; // flat on a table / mid-turn
}

function unlock(): void {
  void ScreenOrientation.unlockAsync().catch(() => {});
}

export interface FullscreenOrientationControls {
  enterLandscape: () => void;
  exitLandscape: () => void;
}

export function useFullscreenOrientation(
  enabled: boolean,
  isUiLandscape: boolean,
): FullscreenOrientationControls {
  const modeRef = useRef<Mode>("AUTO");
  const isUiLandscapeRef = useRef(isUiLandscape);

  useEffect(() => {
    isUiLandscapeRef.current = isUiLandscape;
  }, [isUiLandscape]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let active = true;
    let subscription: { remove: () => void } | null = null;
    let lastHeld: Held | null = null;
    let stableCount = 0;

    void Accelerometer.isAvailableAsync()
      .catch(() => false)
      .then((available) => {
        if (!active || !available) {
          return;
        }
        Accelerometer.setUpdateInterval(SAMPLE_INTERVAL_MS);
        subscription = Accelerometer.addListener(({ x, y }) => {
          const held = heldAs(x, y);
          stableCount = held !== null && held === lastHeld ? stableCount + 1 : 1;
          lastHeld = held;
          if (held === null) {
            return;
          }

          const mode = modeRef.current;
          if (mode === "AUTO") {
            if (stableCount === LEARN_SAMPLES) {
              const uiLandscape = isUiLandscapeRef.current;
              if (held === "LANDSCAPE") {
                learnedSystemRotationLock = !uiLandscape;
              } else if (uiLandscape) {
                // Held upright but UI still landscape can't happen under a portrait lock.
                learnedSystemRotationLock = false;
              }
            }
            return;
          }

          if (stableCount < RELEASE_SAMPLES) {
            return;
          }
          if (mode === "LOCKED_PORTRAIT" && held === "PORTRAIT") {
            // Phone is upright now, so releasing can't snap back to landscape.
            modeRef.current = "AUTO";
            unlock();
          } else if (
            mode === "LOCKED_LANDSCAPE" &&
            held === "LANDSCAPE" &&
            learnedSystemRotationLock === false
          ) {
            // Auto-rotate is on and the phone is sideways: hand rotation back to the OS, so
            // turning upright later exits fullscreen naturally.
            modeRef.current = "AUTO";
            unlock();
          }
        });
      });

    return () => {
      active = false;
      subscription?.remove();
      modeRef.current = "AUTO";
      unlock();
    };
  }, [enabled]);

  const enterLandscape = useCallback((): void => {
    modeRef.current = "LOCKED_LANDSCAPE";
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
  }, []);

  const exitLandscape = useCallback((): void => {
    modeRef.current = "LOCKED_PORTRAIT";
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
      .catch(() => {})
      .then(() => {
        // With the system lock on, the OS keeps portrait anyway, so release right away.
        if (learnedSystemRotationLock === true && modeRef.current === "LOCKED_PORTRAIT") {
          modeRef.current = "AUTO";
          unlock();
        }
      });
  }, []);

  return { enterLandscape, exitLandscape };
}
