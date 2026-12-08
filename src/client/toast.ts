export interface TacticalToast {
  id: number;
  message: string;
  type: "warning" | "error";
}

/**
 * Normalizes user-facing error messages for the tactical HUD banner.
 */
export function formatTacticalFeedback(error: string): { message: string; isBudgetExhausted: boolean } {
  const isBudgetExhausted = error.toLowerCase().includes("action budget");
  if (isBudgetExhausted) {
    return {
      message: "Action budget reached for this round.",
      isBudgetExhausted: true,
    };
  }
  return {
    message: error,
    isBudgetExhausted: false,
  };
}
