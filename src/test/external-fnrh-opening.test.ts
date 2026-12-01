import { describe, expect, it } from "vitest";
import { externalFnrhPath, newExternalFnrhOpening } from "@/lib/external-fnrh";

describe("shared FNRH form openings", () => {
  const token = "a".repeat(64);

  it("loads a blank form without a prior submission receipt", () => {
    const opening = newExternalFnrhOpening(token);
    expect(opening.request).toEqual({ token });
    expect(opening.request).not.toHaveProperty("receipt");
  });

  it("isolates each new opening while retaining its receipt for submission retries", () => {
    const first = newExternalFnrhOpening(token);
    const second = newExternalFnrhOpening(token);
    expect(first.receipt).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(second.receipt).not.toBe(first.receipt);
  });

  it("shares only the public form path without completion parameters", () => {
    const url = new URL(externalFnrhPath(token), "https://admin.pousadavaledosol2024.com.br");
    expect(url.pathname).toBe(`/fnrh-externos/${token}`);
    expect(url.search).toBe("");
    expect(url.hash).toBe("");
  });
});