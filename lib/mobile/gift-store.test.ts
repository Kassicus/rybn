import { describe, it, expect } from "vitest";
import { claimsReadOnce } from "./gift-store";
import { memoryGiftStore } from "./test-gift-store";
import { oven } from "./test-shopping-mocks";
import { SAM } from "./test-shopping";

/** The store with every read of the claims and the gifts counted. */
function counted(store: ReturnType<typeof memoryGiftStore>) {
  const asked = { claims: 0, gifts: 0 };
  const activeClaims = store.activeClaims;
  const gifts = store.gifts;
  store.activeClaims = () => {
    asked.claims++;
    return activeClaims();
  };
  store.gifts = () => {
    asked.gifts++;
    return gifts();
  };
  return asked;
}

describe("claimsReadOnce", () => {
  it("asks the store for the claims once, however many times it is asked, and answers the same claims", async () => {
    const inner = memoryGiftStore(SAM, { claims: [oven()] });
    const asked = counted(inner);
    const store = claimsReadOnce(inner);

    const [first, second] = await Promise.all([store.activeClaims(), store.activeClaims()]);
    const third = await store.activeClaims();

    expect(asked.claims).toBe(1);
    expect(first).toEqual([oven()]);
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it("asks nothing until the claims are wanted", () => {
    const inner = memoryGiftStore(SAM, { claims: [oven()] });
    const asked = counted(inner);
    claimsReadOnce(inner);
    expect(asked.claims).toBe(0);
  });

  it("reads the gifts afresh every time, and writes through the same store", async () => {
    const inner = memoryGiftStore(SAM);
    const asked = counted(inner);
    const store = claimsReadOnce(inner);

    expect(await store.gifts()).toEqual([]);
    const made = await store.insertRecipient({ name: "Mom", person_id: null });
    expect(made.ok).toBe(true);
    expect(await store.gifts()).toEqual([]);

    expect(asked.gifts).toBe(2);
    expect(inner.writes).toEqual(["insertRecipient:Mom"]);
    expect(await store.recipients()).toEqual(await inner.recipients());
  });

  it("answers a failed read's failure to everyone who asked", async () => {
    const inner = memoryGiftStore(SAM);
    inner.activeClaims = async () => {
      throw new Error("activeClaims failed: boom");
    };
    const store = claimsReadOnce(inner);
    await expect(store.activeClaims()).rejects.toThrow("activeClaims failed: boom");
    await expect(store.activeClaims()).rejects.toThrow("activeClaims failed: boom");
  });
});
