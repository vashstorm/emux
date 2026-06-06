/**
 * Voice History Service
 * High-level service for managing voice conversation history via IPC
 */

import type { OmniHistoryRepository, OmniConversationMessage } from "../storage/voice-history.js";
import { nowUtc, randomHex } from "../storage/utils.js";

export interface VoiceHistoryQuery {
  conversationId?: string;
  limit?: number;
  before?: string | null;
}

export interface VoiceHistoryResult {
  data: OmniConversationMessage[];
  nextCursor: string | null;
}

export class VoiceHistoryService {
  private repository: OmniHistoryRepository | null = null;

  setRepository(repository: OmniHistoryRepository): void {
    this.repository = repository;
  }

  getHistory(query: VoiceHistoryQuery): VoiceHistoryResult {
    if (!this.repository) {
      return { data: [], nextCursor: null };
    }

    const conversationId = query.conversationId || randomHex(16);
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);

    const messages = this.repository.list(conversationId, limit, query.before ?? null);

    const nextCursor =
      messages.length === limit
        ? messages[messages.length - 1]?.created_at ?? null
        : null;

    return {
      data: messages,
      nextCursor,
    };
  }

  addMessage(
    conversationId: string,
    role: string,
    kind: string,
    text: string,
    options?: {
      eventJson?: string | null;
      targetName?: string | null;
      sessionName?: string | null;
      windowName?: string | null;
      paneIndex?: number | null;
    }
  ): OmniConversationMessage {
    if (!this.repository) {
      throw new Error("Voice history repository not initialized");
    }

    const message: OmniConversationMessage = {
      id: randomHex(16),
      conversation_id: conversationId,
      role,
      kind,
      text,
      event_json: options?.eventJson ?? null,
      target_name: options?.targetName ?? null,
      session_name: options?.sessionName ?? null,
      window_name: options?.windowName ?? null,
      pane_index: options?.paneIndex ?? null,
      created_at: nowUtc(),
    };

    this.repository.insert(message);
    return message;
  }

  correctLatestTranscript(conversationId: string, text: string): number {
    if (!this.repository) {
      return 0;
    }

    const correctedText = text.trim();
    if (!correctedText) {
      return 0;
    }

    return this.repository.updateLatestTranscript(conversationId, correctedText);
  }

  clearHistory(): void {
    if (!this.repository) {
      return;
    }
    this.repository.clear();
  }

  cleanupExpired(maxAgeDays: number = 30): number {
    if (!this.repository) {
      return 0;
    }

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - maxAgeDays);
    const cutoff = cutoffDate.toISOString();

    return this.repository.deleteExpired(cutoff);
  }
}

export const voiceHistoryService = new VoiceHistoryService();
