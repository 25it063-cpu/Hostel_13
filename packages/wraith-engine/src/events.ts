// Wraith Engine — EventBus
// A simple synchronous publish/subscribe bus for WraithEvent values.
// Zero DOM dependency — pure TypeScript, no browser APIs.
// Requirement 6.4: engine emits events for completed move, blocked move, room transition.

import { WraithEvent } from "./types.js";

export type EventListener = (event: WraithEvent) => void;

export class EventBus {
  private listeners: Set<EventListener> = new Set();

  /** Register a listener.  Returns an unsubscribe function for convenience. */
  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => this.unsubscribe(listener);
  }

  /** Remove a previously registered listener. */
  unsubscribe(listener: EventListener): void {
    this.listeners.delete(listener);
  }

  /** Emit an event to all currently registered listeners. */
  emit(event: WraithEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
