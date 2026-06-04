import type { DatabaseConnection } from "./db.js";
import { AiUsageRepository } from "./ai-usage.js";
import { AiLogRepository } from "./ai-logs.js";
import { OmniHistoryRepository } from "./voice-history.js";

const RETENTION_DAYS = 31;

export function cutoff31DaysAgo(): string {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  return cutoff.toISOString();
}

export function runCleanupOnce(conn: DatabaseConnection): {
  aiUsageDeleted: number;
  aiLogsDeleted: number;
  voiceHistoryDeleted: number;
} {
  const cutoff = cutoff31DaysAgo();

  const aiUsageRepo = new AiUsageRepository(conn);
  const aiLogsRepo = new AiLogRepository(conn);
  const voiceHistoryRepo = new OmniHistoryRepository(conn);

  let aiUsageDeleted = 0;
  let aiLogsDeleted = 0;
  let voiceHistoryDeleted = 0;

  try {
    aiUsageDeleted = aiUsageRepo.deleteExpired(cutoff);
  } catch {
    // Log but continue
  }

  try {
    aiLogsDeleted = aiLogsRepo.deleteExpired(cutoff);
  } catch {
    // Log but continue
  }

  try {
    voiceHistoryDeleted = voiceHistoryRepo.deleteExpired(cutoff);
  } catch {
    // Log but continue
  }

  return {
    aiUsageDeleted,
    aiLogsDeleted,
    voiceHistoryDeleted,
  };
}

export type CleanupHandle = {
  stop: () => void;
};

let cleanupIntervalId: ReturnType<typeof setInterval> | null = null;

export function startPeriodicCleanup(conn: DatabaseConnection): CleanupHandle {
  // Run once after 5 seconds (startup delay)
  const startupTimeoutId = setTimeout(() => {
    runCleanupOnce(conn);
    
    // Then run every 24 hours
    cleanupIntervalId = setInterval(() => {
      runCleanupOnce(conn);
    }, 24 * 60 * 60 * 1000);
  }, 5000);

  return {
    stop: () => {
      clearTimeout(startupTimeoutId);
      if (cleanupIntervalId) {
        clearInterval(cleanupIntervalId);
        cleanupIntervalId = null;
      }
    },
  };
}