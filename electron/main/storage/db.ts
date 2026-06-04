import Database from "better-sqlite3";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const DB_FOLDER_NAME = "emux";
const DB_FILE_NAME = "emux.db";

export interface DatabaseConnection {
  db: Database.Database;
  close: () => void;
  transaction: <T>(fn: () => T) => T;
}

function getDefaultDbPath(): string {
  const appSupport = path.join(os.homedir(), "Library", "Application Support", DB_FOLDER_NAME);
  return path.join(appSupport, DB_FILE_NAME);
}

export function openDatabase(dbPath?: string): DatabaseConnection {
  const resolvedPath = dbPath || getDefaultDbPath();

  const dir = path.dirname(resolvedPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(resolvedPath);

  db.pragma("journal_mode=WAL");
  db.pragma("synchronous=NORMAL");
  db.pragma("busy_timeout=5000");
  db.pragma("foreign_keys=ON");

  return {
    db,
    close: () => {
      db.close();
    },
    transaction: <T>(fn: () => T): T => {
      return db.transaction(fn)();
    },
  };
}

export function closeDatabase(conn: DatabaseConnection): void {
  conn.close();
}