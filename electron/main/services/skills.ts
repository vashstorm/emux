import * as fs from "fs";
import * as path from "path";
import { app } from "electron";
import log from "electron-log/main";
import type { Skill } from "../../shared/types.js";

interface SkillFile {
  id: string;
  name: string;
  enabled?: boolean;
  description?: string;
  prompt?: string;
  fullPrompt?: string;
  script?: string;
  sourceFile?: string;
  sourceOrder?: number;
}

type SkillInput = {
  id?: string;
  name: string;
  enabled?: boolean;
  description?: string;
  fullPrompt?: string;
  sourceFile?: string;
  sourceOrder?: number;
  script?: string;
};

export class SkillService {
  private readonly skillsDir: string;
  private readonly skills: Map<string, Skill> = new Map();

  constructor(configPath?: string) {
    if (configPath) {
      const configDir = path.dirname(configPath);
      this.skillsDir = path.join(configDir, "skills");
    } else {
      this.skillsDir = path.join(process.cwd(), "skills");
    }

    this.loadSkills();
  }

  private loadSkills(): void {
    this.skills.clear();

    const builtInSkillsDir = this.getBuiltInSkillsDir();
    const searchDirs = this.uniqueExistingDirs([builtInSkillsDir, this.skillsDir]);

    for (const dir of searchDirs) {
      try {
        const files = this.listSkillFiles(dir);
        for (const file of files) {
          const filePath = path.join(dir, file);
          try {
            const loaded = file.endsWith(".md")
              ? this.loadMarkdownSkillFile(filePath, file)
              : this.loadJsonSkillFile(filePath, file);
            for (const skill of loaded) {
              this.skills.set(skill.id, skill);
              log.debug(`Loaded skill from ${filePath}: ${skill.id}`);
            }
          } catch (err) {
            log.warn(`Failed to parse skill file ${filePath}:`, err);
          }
        }
      } catch (err) {
        log.warn(`Failed to read skills directory ${dir}:`, err);
      }
    }

    log.info(`Loaded ${this.skills.size} skills`);
  }

  private getBuiltInSkillsDir(): string | null {
    try {
      if (app.isPackaged) {
        const resourcesPath = process.resourcesPath;
        if (resourcesPath) {
          return path.join(resourcesPath, "skills");
        }
      }

      const appPath = typeof app.getAppPath === "function" ? app.getAppPath() : undefined;
      const candidates = [appPath ? path.join(appPath, "skills") : null];
      return candidates.find((candidate): candidate is string => Boolean(candidate && fs.existsSync(candidate))) ?? null;
    } catch {
      // app might not be ready
    }
    return null;
  }

  private uniqueExistingDirs(dirs: Array<string | null>): string[] {
    const seen = new Set<string>();
    const existing: string[] = [];
    for (const dir of dirs) {
      if (!dir || !fs.existsSync(dir)) {
        continue;
      }
      const resolved = path.resolve(dir);
      if (!seen.has(resolved)) {
        seen.add(resolved);
        existing.push(resolved);
      }
    }
    return existing;
  }

  private listSkillFiles(rootDir: string): string[] {
    const files: string[] = [];
    const visit = (relativeDir: string): void => {
      const absoluteDir = path.join(rootDir, relativeDir);
      const entries = fs.readdirSync(absoluteDir, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of entries) {
        const relativePath = path.join(relativeDir, entry.name);
        if (entry.isDirectory()) {
          visit(relativePath);
        } else if (entry.isFile() && (entry.name.endsWith(".md") || entry.name.endsWith(".json"))) {
          files.push(relativePath);
        }
      }
    };

    visit("");
    return files;
  }

  private loadJsonSkillFile(filePath: string, relativePath: string): Skill[] {
    const content = fs.readFileSync(filePath, { encoding: "utf-8" });
    const skillData = JSON.parse(content) as SkillFile;
    if (!skillData.id) {
      return [];
    }

    return [
      this.createSkillRecord({
        id: skillData.id,
        name: skillData.name,
        enabled: skillData.enabled,
        description: skillData.description,
        fullPrompt: skillData.fullPrompt ?? skillData.prompt ?? skillData.description,
        sourceFile: skillData.sourceFile ?? relativePath,
        sourceOrder: skillData.sourceOrder ?? 0,
        script: skillData.script,
      }),
    ];
  }

  private loadMarkdownSkillFile(filePath: string, relativePath: string): Skill[] {
    const content = fs.readFileSync(filePath, { encoding: "utf-8" });
    const documents = this.parseMarkdownSkillDocuments(content);

    return documents
      .map((document, index) => {
        const id = document.frontmatter.id;
        if (!id) {
          return null;
        }

        const fullPrompt = document.body.trim();
        return this.createSkillRecord({
          id,
          name: document.frontmatter.name ?? this.extractHeading(fullPrompt) ?? this.humanizeSkillId(id),
          enabled: this.parseEnabled(document.frontmatter.enabled),
          description: document.frontmatter.description ?? fullPrompt,
          fullPrompt,
          sourceFile: relativePath,
          sourceOrder: index,
        });
      })
      .filter((skill): skill is Skill => skill !== null);
  }

  private parseMarkdownSkillDocuments(content: string): Array<{ frontmatter: Record<string, string>; body: string }> {
    const lines = content.replace(/\r\n/g, "\n").split("\n");
    const documents: Array<{ frontmatter: Record<string, string>; body: string }> = [];
    let index = 0;

    while (index < lines.length) {
      while (index < lines.length && lines[index]?.trim() !== "---") {
        index++;
      }
      if (index >= lines.length) {
        break;
      }
      index++;

      const frontmatterLines: string[] = [];
      while (index < lines.length && lines[index]?.trim() !== "---") {
        frontmatterLines.push(lines[index] ?? "");
        index++;
      }
      if (index >= lines.length) {
        break;
      }
      index++;

      const bodyLines: string[] = [];
      while (index < lines.length && lines[index]?.trim() !== "---") {
        bodyLines.push(lines[index] ?? "");
        index++;
      }

      documents.push({
        frontmatter: this.parseFrontmatter(frontmatterLines),
        body: bodyLines.join("\n"),
      });
    }

    return documents;
  }

  private parseFrontmatter(lines: string[]): Record<string, string> {
    const frontmatter: Record<string, string> = {};
    for (const line of lines) {
      const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!match) {
        continue;
      }
      const key = match[1];
      if (!key) {
        continue;
      }
      const rawValue = match[2] ?? "";
      frontmatter[key] = rawValue.replace(/^["']|["']$/g, "");
    }
    return frontmatter;
  }

  private parseEnabled(value: string | boolean | undefined): boolean {
    if (typeof value === "boolean") {
      return value;
    }
    if (typeof value === "string") {
      return value.trim().toLowerCase() !== "false";
    }
    return true;
  }

  private extractHeading(markdown: string): string | undefined {
    const heading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim();
    return heading && heading.length > 0 ? heading : undefined;
  }

  private humanizeSkillId(id: string): string {
    return id
      .split("_")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }

  private createSkillRecord(data: SkillInput): Skill {
    const now = new Date().toISOString();
    const fullPrompt = data.fullPrompt ?? data.description ?? "";
    return {
      id: data.id ?? this.generateSkillId(data.name),
      name: data.name,
      enabled: data.enabled ?? true,
      description: data.description ?? fullPrompt,
      fullPrompt,
      sourceFile: data.sourceFile,
      sourceOrder: data.sourceOrder,
      script: data.script,
      createdAt: now,
      updatedAt: now,
    };
  }

  list(): Skill[] {
    return Array.from(this.skills.values());
  }

  getById(id: string): Skill | undefined {
    return this.skills.get(id);
  }

  create(data: SkillInput): Skill {
    const id = data.id?.trim() || this.generateSkillId(data.name);
    const now = new Date().toISOString();
    const fullPrompt = data.fullPrompt ?? data.description ?? "";

    const skill: Skill = {
      id,
      name: data.name,
      enabled: data.enabled ?? true,
      description: data.description ?? fullPrompt,
      fullPrompt,
      sourceFile: data.sourceFile ?? `${id}.md`,
      sourceOrder: data.sourceOrder,
      script: data.script,
      createdAt: now,
      updatedAt: now,
    };

    this.skills.set(id, skill);
    this.saveSkillToFile(skill);

    return skill;
  }

  update(id: string, data: Partial<SkillInput>): Skill {
    const existing = this.skills.get(id);
    if (!existing) {
      throw new Error(`skill not found: ${id}`);
    }

    const fullPrompt = data.fullPrompt ?? data.description ?? existing.fullPrompt ?? existing.description;
    const updated: Skill = {
      ...existing,
      name: data.name ?? existing.name,
      enabled: data.enabled ?? existing.enabled,
      description: data.description ?? existing.description,
      fullPrompt,
      sourceFile: data.sourceFile ?? existing.sourceFile,
      sourceOrder: data.sourceOrder ?? existing.sourceOrder,
      script: data.script ?? existing.script,
      updatedAt: new Date().toISOString(),
    };

    this.skills.set(id, updated);
    this.saveSkillToFile(updated);

    return updated;
  }

  delete(id: string): void {
    const skill = this.skills.get(id);
    if (!skill) {
      throw new Error(`skill not found: ${id}`);
    }

    this.deleteSkillFile(skill.id);
    this.skills.delete(id);
  }

  private generateSkillId(name: string): string {
    const baseId = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    const existing = Array.from(this.skills.keys()).filter((k) => k.startsWith(baseId));
    if (existing.length === 0) {
      return baseId;
    }
    return `${baseId}_${existing.length + 1}`;
  }

  private saveSkillToFile(skill: Skill): void {
    try {
      if (!fs.existsSync(this.skillsDir)) {
        fs.mkdirSync(this.skillsDir, { recursive: true });
      }

      const sourceFile = skill.sourceFile ?? `${skill.id}.md`;
      const filePath = path.join(this.skillsDir, sourceFile);
      const fileDir = path.dirname(filePath);
      if (!fs.existsSync(fileDir)) {
        fs.mkdirSync(fileDir, { recursive: true });
      }

      const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, { encoding: "utf-8" }) : "";
      const nextContent = this.upsertMarkdownSkillDocument(existing, skill);

      fs.writeFileSync(filePath, nextContent, { encoding: "utf-8" });
      log.debug(`Saved skill to ${filePath}`);
    } catch (err) {
      log.error(`Failed to save skill ${skill.id}:`, err);
    }
  }

  private upsertMarkdownSkillDocument(content: string, skill: Skill): string {
    const documents = this.parseMarkdownSkillDocuments(content);
    const block = this.formatMarkdownSkillDocument(skill);
    const blocks = documents.flatMap((document) => {
      const id = document.frontmatter.id;
      if (!id) {
        return [];
      }
      if (id === skill.id) {
        return block;
      }
      return this.formatMarkdownSkillDocument({
        id,
        name: document.frontmatter.name ?? this.extractHeading(document.body) ?? this.humanizeSkillId(id),
        enabled: this.parseEnabled(document.frontmatter.enabled),
        description: document.frontmatter.description ?? document.body.trim(),
        fullPrompt: document.body.trim(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    });

    if (!documents.some((document) => document.frontmatter.id === skill.id)) {
      blocks.push(block);
    }

    return `${blocks.join("\n")}\n`;
  }

  private formatMarkdownSkillDocument(skill: Skill): string {
    const body = (skill.fullPrompt ?? skill.description ?? "").trim();
    const frontmatter = [
      "---",
      `id: ${skill.id}`,
      `name: ${skill.name}`,
      `enabled: ${skill.enabled ? "true" : "false"}`,
      "---",
    ];
    return `${frontmatter.join("\n")}\n\n${body}\n`;
  }

  private deleteSkillFile(id: string): void {
    try {
      const skill = this.skills.get(id);
      const sourceFile = skill?.sourceFile ?? `${id}.md`;
      const filePath = path.join(this.skillsDir, sourceFile);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, { encoding: "utf-8" });
        const documents = this.parseMarkdownSkillDocuments(content);
        if (documents.length > 1) {
          const remaining = documents
            .filter((document) => document.frontmatter.id !== id)
            .flatMap((document) => {
              const docId = document.frontmatter.id;
              if (!docId) {
                return [];
              }
              return this.formatMarkdownSkillDocument({
                id: docId,
                name: document.frontmatter.name ?? this.extractHeading(document.body) ?? this.humanizeSkillId(docId),
                enabled: this.parseEnabled(document.frontmatter.enabled),
                description: document.frontmatter.description ?? document.body.trim(),
                fullPrompt: document.body.trim(),
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              });
            });
          fs.writeFileSync(filePath, `${remaining.join("\n")}\n`, { encoding: "utf-8" });
        } else {
          fs.unlinkSync(filePath);
        }
        log.debug(`Deleted skill file ${filePath}`);
      }
    } catch (err) {
      log.error(`Failed to delete skill file for ${id}:`, err);
    }
  }
}
