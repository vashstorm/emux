import type { DatabaseConnection } from "./db.js";
import { nowUtc, randomHex } from "./utils.js";

export interface OmniConversationMessage {
  id: string;
  conversation_id: string;
  role: string;
  kind: string;
  text: string;
  event_json: string | null;
  target_name: string | null;
  session_name: string | null;
  window_name: string | null;
  pane_index: number | null;
  created_at: string;
}

export class OmniHistoryRepository {
  constructor(private conn: DatabaseConnection) {}

  insert(msg: OmniConversationMessage): void {
    const id = msg.id && msg.id.trim() ? msg.id : randomHex(16);
    const createdAt = msg.created_at && msg.created_at.trim() ? msg.created_at : nowUtc();

    const stmt = this.conn.db.prepare(`
      INSERT INTO voice_conversation_messages (id, conversation_id, role, kind, text, event_json, target_name, session_name, window_name, pane_index, created_at) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      msg.conversation_id,
      msg.role,
      msg.kind,
      msg.text,
      msg.event_json || null,
      msg.target_name || null,
      msg.session_name || null,
      msg.window_name || null,
      msg.pane_index || null,
      createdAt
    );
  }

  updateLatestTranscript(conversationId: string, text: string): number {
    const stmt = this.conn.db.prepare(`
      UPDATE voice_conversation_messages
      SET text = ?
      WHERE id = (
        SELECT id
        FROM voice_conversation_messages
        WHERE conversation_id = ? AND role = 'user' AND kind = 'transcript'
        ORDER BY created_at DESC
        LIMIT 1
      )
    `);
    const result = stmt.run(text, conversationId);
    return result.changes;
  }

  list(conversationId: string, limit?: number, before?: string | null): OmniConversationMessage[] {
    const clampedLimit = Math.min(Math.max(limit ?? 50, 1), 200);
    let rows: OmniConversationMessage[];

    if (before) {
      const stmt = this.conn.db.prepare(`
        SELECT id, conversation_id, role, kind, text, event_json, target_name, session_name, window_name, pane_index, created_at 
        FROM voice_conversation_messages 
        WHERE conversation_id = ? AND created_at < ? 
        ORDER BY created_at DESC 
        LIMIT ?
      `);
      rows = stmt.all(conversationId, before, clampedLimit) as OmniConversationMessage[];
    } else {
      const stmt = this.conn.db.prepare(`
        SELECT id, conversation_id, role, kind, text, event_json, target_name, session_name, window_name, pane_index, created_at 
        FROM voice_conversation_messages 
        WHERE conversation_id = ? 
        ORDER BY created_at DESC 
        LIMIT ?
      `);
      rows = stmt.all(conversationId, clampedLimit) as OmniConversationMessage[];
    }

    return rows;
  }

  clear(): void {
    const stmt = this.conn.db.prepare("DELETE FROM voice_conversation_messages");
    stmt.run();
  }

  deleteExpired(cutoff: string): number {
    const stmt = this.conn.db.prepare("DELETE FROM voice_conversation_messages WHERE created_at < ?");
    const result = stmt.run(cutoff);
    return result.changes;
  }
}
