import { describe, it, expect } from "vitest";
import { formatTacticalFeedback } from "./toast.js";

describe("formatTacticalFeedback", () => {
  it("detects and normalizes action budget exhausted errors", () => {
    const res = formatTacticalFeedback("Action budget reached");
    expect(res.isBudgetExhausted).toBe(true);
    expect(res.message).toBe("Action budget reached for this round.");

    const res2 = formatTacticalFeedback("Action budget limit reached");
    expect(res2.isBudgetExhausted).toBe(true);
  });

  it("passes through other error messages cleanly", () => {
    const res = formatTacticalFeedback("No forces available to move from this planet.");
    expect(res.isBudgetExhausted).toBe(false);
    expect(res.message).toBe("No forces available to move from this planet.");
  });
});
