import {
  DEFAULT_BINARY_PATH,
  TmuxError,
  CommandRunner,
  RealCommandRunner,
  isNoSessionsError,
  isTargetNotFoundError,
} from "./errors.js";
import type { SessionInfoData, WindowInfo, PaneInfo } from "../../shared/types.js";
import * as args from "./args.js";
import * as parse from "./parse.js";

export class TmuxAdapter {
  private readonly path: string;
  private readonly runner: CommandRunner;

  constructor(runner?: CommandRunner, path?: string) {
    const binaryPath = path?.trim() || DEFAULT_BINARY_PATH;
    this.path = binaryPath.trim().length === 0 ? DEFAULT_BINARY_PATH : binaryPath;
    this.runner = runner || new RealCommandRunner();
  }

  getPath(): string {
    return this.path;
  }

  async detectBinary(): Promise<void> {
    await this.runRaw(["-V"]);
  }

  async listSessions(): Promise<SessionInfoData[]> {
    try {
      const output = await this.runRaw(args.buildListSessionsArgs());
      const sessions = parse.parseSessionsOutput(output);
      return sessions.filter(
        (session) => !session.name?.startsWith("emux-terminal-")
      );
    } catch (err) {
      if (err instanceof TmuxError && err.code === "not_found") {
        return [];
      }
      throw err;
    }
  }

  async hasSession(target: string): Promise<boolean> {
    try {
      await this.runRaw(args.buildHasSessionArgs(target));
      return true;
    } catch (err) {
      if (err instanceof TmuxError) {
        if (err.code === "not_found") {
          return false;
        }
      }
      throw err;
    }
  }

  async newSession(name: string): Promise<SessionInfoData> {
    const cmdArgs = args.buildNewSessionArgs(name);
    const output = await this.runArgs(cmdArgs);
    return parse.parseSessionRow(output);
  }

  async renameSession(oldName: string, newName: string): Promise<void> {
    const cmdArgs = args.buildRenameSessionArgs(oldName, newName);
    await this.runArgs(cmdArgs);
  }

  async killSession(name: string): Promise<void> {
    const cmdArgs = args.buildKillSessionArgs(name);
    await this.runArgs(cmdArgs);
  }

  async listWindows(session: string): Promise<WindowInfo[]> {
    const cmdArgs = args.buildListWindowsArgs(session);
    const output = await this.runArgs(cmdArgs);
    return parse.parseWindowsOutput(output);
  }

  async selectWindow(target: string): Promise<void> {
    const cmdArgs = args.buildSelectWindowArgs(target);
    await this.runArgs(cmdArgs);
  }

  async renameWindow(target: string, name: string): Promise<void> {
    const cmdArgs = args.buildRenameWindowArgs(target, name);
    await this.runArgs(cmdArgs);
  }

  async newWindow(session: string, name: string): Promise<WindowInfo> {
    const cmdArgs = args.buildNewWindowArgs(session, name);
    const output = await this.runArgs(cmdArgs);
    return parse.parseWindowRow(output);
  }

  async killWindow(target: string): Promise<void> {
    const cmdArgs = args.buildKillWindowArgs(target);
    await this.runArgs(cmdArgs);
  }

  async listPanes(session: string, window: string): Promise<PaneInfo[]> {
    const cmdArgs = args.buildListPanesArgs(session, window);
    const output = await this.runArgs(cmdArgs);
    return parse.parsePanesOutput(output);
  }

  async selectPane(target: string): Promise<void> {
    const cmdArgs = args.buildSelectPaneArgs(target);
    await this.runArgs(cmdArgs);
  }

  async splitWindow(target: string, horizontal: boolean): Promise<PaneInfo> {
    const cmdArgs = args.buildSplitWindowArgs(target, horizontal);
    const output = await this.runArgs(cmdArgs);
    return parse.parsePaneRow(output);
  }

  async killPane(target: string): Promise<void> {
    const cmdArgs = args.buildKillPaneArgs(target);
    await this.runArgs(cmdArgs);
  }

  async clearHistory(target: string): Promise<void> {
    const cmdArgs = args.buildClearHistoryArgs(target);
    await this.runArgs(cmdArgs);
  }

  async sendKeys(target: string, keys: string[]): Promise<void> {
    const cmdArgs = args.buildSendKeysArgs(target, keys);
    await this.runRaw(cmdArgs);
  }

  async displayFormatted(target: string, format: string): Promise<string> {
    const cmdArgs = args.buildDisplayFormattedArgs(target, format);
    return await this.runRaw(cmdArgs);
  }

  async capturePane(target: string, maxBytes?: number): Promise<string> {
    const cmdArgs = args.buildCapturePaneArgs(target, maxBytes);
    return await this.runRaw(cmdArgs);
  }

  async getWindowLayout(target: string): Promise<string> {
    return await this.displayFormatted(target, "#{window_layout}");
  }

  async runCommand(args: string[]): Promise<string> {
    return this.runRaw(args);
  }

  private async runArgs(args: string[]): Promise<string> {
    return this.runRaw(args);
  }

  private async runRaw(args: string[]): Promise<string> {
    const output = await this.runner.run(this.path, args);

    if (output.code === 0) {
      return output.stdout.trim();
    }

    const stderr = output.stderr.trim();

    if (isNoSessionsError(stderr)) {
      throw TmuxError.noSessions();
    }

    if (isTargetNotFoundError(stderr)) {
      throw TmuxError.targetNotFound(stderr);
    }

    const message = stderr || args.join(" ");
    throw TmuxError.commandFailed(message);
  }
}

export default TmuxAdapter;