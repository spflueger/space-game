/**
 * DEV viewer indicator (T99): on a DEV_MODE server every player sees who currently uses the DEV
 * view and so sees hidden data. The server marks those seats with `devViewing` in the seat list.
 */
export interface DevViewerSeat {
  id: string;
  name: string;
  devViewing?: boolean;
}

/** Names of the seats with the DEV view on, "you" for the own seat, in seat order. */
export function devViewerLabels(seats: Record<string, DevViewerSeat> | null | undefined, ownSeatId: string | null): string[] {
  if (!seats) return [];
  return Object.values(seats)
    .filter((s) => s.devViewing === true)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((s) => (s.id === ownSeatId ? "you" : s.name));
}
