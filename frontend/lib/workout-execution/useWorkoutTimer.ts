import { useEffect } from 'react';
import { Vibration } from 'react-native';
import { audioCoach } from '../audioCoach';
import type { ExerciseData } from './types';

/**
 * Drives the 1Hz tick that powers two concurrent timers per exercise:
 *  - Rest-timer countdown (between strength sets).
 *  - Cardio block count-up (seconds elapsed on a running cardio set).
 *
 * Side effects (haptics + audio cues) fire deterministically at:
 *   - 10s left  → audioCoach.rest10()
 *   - 3s left   → audioCoach.rest3()
 *   - 0s left   → vibrate + audioCoach.restDone()
 *
 * The hook owns no state of its own; it mutates the exercise array via the
 * setter passed in from the screen.
 */
export function useWorkoutTimer(
  setExercises: React.Dispatch<React.SetStateAction<ExerciseData[]>>,
) {
  useEffect(() => {
    const interval = setInterval(() => {
      setExercises((prev) => {
        let changed = false;
        const updated = prev.map((ex) => {
          let newEx = ex;
          if (ex.timerActive && ex.timerSeconds > 0) {
            changed = true;
            newEx = { ...newEx, timerSeconds: newEx.timerSeconds - 1 };
          } else if (ex.timerActive && ex.timerSeconds <= 0) {
            changed = true;
            Vibration.vibrate([0, 400, 200, 400]);
            audioCoach.restDone();
            newEx = { ...newEx, timerActive: false, timerSeconds: 0 };
          }
          // Audio coach: warn at 10s and 3s of rest timer
          if (newEx.timerActive && newEx.timerSeconds === 10) {
            audioCoach.rest10();
          }
          if (newEx.timerActive && newEx.timerSeconds === 3) {
            audioCoach.rest3();
          }
          // Cardio count-up: increment seconds in set.reps for any running block
          if (newEx.isCardio) {
            const runningIdx = newEx.sets.findIndex((s) => s.cardioRunning);
            if (runningIdx >= 0) {
              changed = true;
              const newSets = newEx.sets.map((s, i) =>
                i === runningIdx ? { ...s, reps: s.reps + 1 } : s,
              );
              newEx = { ...newEx, sets: newSets };
            }
          }
          return newEx;
        });
        return changed ? updated : prev;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [setExercises]);
}
