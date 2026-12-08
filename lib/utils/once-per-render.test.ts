import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * oncePerRender is React's `cache` where React has one, and the function
 * itself where it has none. Next.js draws pages with its own copy of React,
 * which has `cache`; the React this repository installs, and so the one
 * these tests load, is 18 and has none.
 */

/** What React's cache does for a function of no arguments within one render: the first call's answer, every time. */
const cacheOfOneRender = <T>(fn: () => T) => {
  let asked = false;
  let answer: T;
  return () => {
    if (!asked) {
      asked = true;
      answer = fn();
    }
    return answer;
  };
};

beforeEach(() => {
  vi.resetModules();
  vi.doUnmock("react");
});

describe("oncePerRender", () => {
  it("hands the function to React's cache, so a second call gets the first call's answer", async () => {
    vi.doMock("react", () => ({ cache: cacheOfOneRender }));
    const { oncePerRender } = await import("./once-per-render");
    let runs = 0;
    const read = oncePerRender(async () => {
      runs++;
      return { row: runs };
    });

    const first = await read();
    const second = await read();

    expect(runs).toBe(1);
    expect(second).toBe(first);
  });

  it("runs the function every time under a React with no cache", async () => {
    const { oncePerRender } = await import("./once-per-render");
    let runs = 0;
    const read = oncePerRender(async () => {
      runs++;
      return runs;
    });

    expect(await read()).toBe(1);
    expect(await read()).toBe(2);
  });
});
