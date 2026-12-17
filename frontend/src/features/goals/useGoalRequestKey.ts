import { useRef } from 'react';
import type { GoalInput } from '../../shared/api/client';

function fingerprint(payload: GoalInput, user: string) {
  return JSON.stringify([user, payload]);
}

export function useGoalRequestKey() {
  const pending = useRef(new Map<string, string>());

  function keyForGoal(payload: GoalInput, user: string) {
    const input = fingerprint(payload, user);
    const existing = pending.current.get(input);
    if (existing) return existing;
    const key = crypto.randomUUID();
    pending.current.set(input, key);
    return key;
  }

  function finish(payload: GoalInput, user: string) {
    pending.current.delete(fingerprint(payload, user));
  }

  return { keyForGoal, finish };
}
