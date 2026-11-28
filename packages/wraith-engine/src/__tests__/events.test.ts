/**
 * Unit tests for the EventBus.
 *
 * Covers (task 5):
 *  - Event emission: completed move, blocked move, room change emit correctly
 *  - Subscribe/unsubscribe lifecycle: unsubscribed listener receives no further events
 */

import { describe, expect, it, vi } from "vitest";
import { EventBus } from "../events.js";
import { WraithEvent, Tile } from "../types.js";

// ---------------------------------------------------------------------------
// Event emission
// ---------------------------------------------------------------------------

describe("EventBus — event emission", () => {
  it("delivers move_completed events to the subscriber", () => {
    const bus = new EventBus();
    const listener = vi.fn();
    bus.subscribe(listener);

    const from: Tile = { col: 2, row: 2 };
    const to: Tile = { col: 3, row: 2 };
    bus.emit({ type: "move_completed", from, to });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({
      type: "move_completed",
      from,
      to,
    });
  });

  it("delivers move_blocked events with attempted tile and facing", () => {
    const bus = new EventBus();
    const listener = vi.fn();
    bus.subscribe(listener);

    const attempted: Tile = { col: 0, row: -1 };
    bus.emit({ type: "move_blocked", attempted, facing: "north" });

    expect(listener).toHaveBeenCalledWith({
      type: "move_blocked",
      attempted,
      facing: "north",
    });
  });

  it("delivers room_changed events with roomId, entryPoint and firstVisit", () => {
    const bus = new EventBus();
    const listener = vi.fn();
    bus.subscribe(listener);

    const event: WraithEvent = {
      type: "room_changed",
      roomId: "east_wing",
      entryPoint: "from_lobby",
      firstVisit: true,
    };
    bus.emit(event);

    expect(listener).toHaveBeenCalledWith(event);
  });

  it("delivers state_changed events", () => {
    const bus = new EventBus();
    const listener = vi.fn();
    bus.subscribe(listener);

    bus.emit({ type: "state_changed" });

    expect(listener).toHaveBeenCalledWith({ type: "state_changed" });
  });

  it("delivers events to multiple subscribers in order", () => {
    const bus = new EventBus();
    const order: string[] = [];
    bus.subscribe(() => order.push("first"));
    bus.subscribe(() => order.push("second"));

    bus.emit({ type: "state_changed" });

    expect(order).toEqual(["first", "second"]);
  });
});

// ---------------------------------------------------------------------------
// Subscribe / unsubscribe lifecycle
// ---------------------------------------------------------------------------

describe("EventBus — subscribe/unsubscribe lifecycle", () => {
  it("unsubscribed listener receives no further events", () => {
    const bus = new EventBus();
    const listener = vi.fn();
    const unsubscribe = bus.subscribe(listener);

    bus.emit({ type: "state_changed" });
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();

    bus.emit({ type: "state_changed" });
    bus.emit({ type: "state_changed" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("unsubscribe(listener) is equivalent to the returned disposer", () => {
    const bus = new EventBus();
    const listener = vi.fn();
    bus.subscribe(listener);

    bus.emit({ type: "state_changed" });
    expect(listener).toHaveBeenCalledTimes(1);

    bus.unsubscribe(listener);

    bus.emit({ type: "state_changed" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("other listeners still receive events after one unsubscribes", () => {
    const bus = new EventBus();
    const gone = vi.fn();
    const stays = vi.fn();
    bus.subscribe(gone);
    bus.subscribe(stays);

    bus.unsubscribe(gone);

    bus.emit({ type: "state_changed" });
    expect(gone).not.toHaveBeenCalled();
    expect(stays).toHaveBeenCalledTimes(1);
  });

  it("unsubscribing twice is a safe no-op", () => {
    const bus = new EventBus();
    const listener = vi.fn();
    const unsubscribe = bus.subscribe(listener);
    unsubscribe();
    unsubscribe();

    bus.emit({ type: "state_changed" });
    expect(listener).not.toHaveBeenCalled();
  });

  it("emitting with no subscribers is a no-op", () => {
    const bus = new EventBus();
    expect(() => bus.emit({ type: "state_changed" })).not.toThrow();
  });

  it("the same listener is only registered once (Set semantics)", () => {
    const bus = new EventBus();
    const listener = vi.fn();
    bus.subscribe(listener);
    bus.subscribe(listener);

    bus.emit({ type: "state_changed" });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
