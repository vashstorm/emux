import type { DatabaseConnection } from "./db.js";

export type SyncHandle = {
  stop: () => void;
};

export function startPeriodicSync(_conn: DatabaseConnection): SyncHandle {
  // Stub: sync functionality not implemented in V1
  return {
    stop: () => {
      // No-op
    },
  };
}

export function runSyncOnce(_conn: DatabaseConnection): void {
  // Stub: sync functionality not implemented in V1
}