import { describe, it, expect, afterEach } from "vitest";
import { startNow } from "./start-now";

const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

let unhandled: unknown[] = [];
const note = (reason: unknown) => void unhandled.push(reason);

afterEach(() => {
  process.off("unhandledRejection", note);
  unhandled = [];
});

describe("startNow", () => {
  it("hands back the same promise, so its answer is read where it is awaited", async () => {
    const reading = Promise.resolve("the rows");
    expect(startNow(reading)).toBe(reading);
    expect(await startNow(reading)).toBe("the rows");
  });

  it("still throws the read's own failure where it is awaited", async () => {
    const failure = new Error("profiles failed: boom");
    await expect(startNow(Promise.reject(failure))).rejects.toBe(failure);
  });

  it("leaves a failure nobody came back for unreported, instead of an unhandled rejection", async () => {
    process.on("unhandledRejection", note);
    startNow(Promise.reject(new Error("the request had already answered")));
    await turn();
    await turn();
    expect(unhandled).toEqual([]);
  });
});
