interface StatusBarProps {
  seatName: string;
  seatId: string;
  round: number;
  isGameOver: boolean;
  winnerId: string | null;
  timeRemainingMs: number;
  remainingBudget: number;
  totalBudget: number;
}

export function StatusBar({
  seatName,
  seatId,
  round,
  isGameOver,
  winnerId,
  timeRemainingMs,
  remainingBudget,
  totalBudget,
}: StatusBarProps) {
  const seconds = Math.ceil(timeRemainingMs / 1000);
  const roundText = isGameOver
    ? `Game Over: ${winnerId ? `Winner ${winnerId}` : "Draw"}`
    : `Round ${round}`;

  return (
    <header>
      <h2>Space Game</h2>
      <div class="status-bar">
        <div class="badge" id="seat-info">
          {seatName ? `${seatName} (${seatId})` : "Player: -"}
        </div>
        <div class="badge" id="round-info">
          {roundText}
        </div>
        <div class="badge" id="timer-info">
          Time: {seconds}s
        </div>
        <div class="badge" id="budget-info">
          Actions: {remainingBudget}/{totalBudget}
        </div>
      </div>
    </header>
  );
}
