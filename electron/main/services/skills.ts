import * as fs from "fs";
import * as path from "path";
import { app } from "electron";
import log from "electron-log/main";
import type { Skill } from "../../shared/types.js";

interface SkillFile {
  id: string;
  name: string;
  description?: string;
  prompt?: string;
  script?: string;
}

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

    const packagedSkillsDir = this.getPackagedSkillsDir();
    const searchDirs = [this.skillsDir, packagedSkillsDir].filter((d): d is string => d !== null && fs.existsSync(d));

    for (const dir of searchDirs) {
      try {
        const files = fs.readdirSync(dir);
        for (const file of files) {
          if (file.endsWith(".json")) {
            const filePath = path.join(dir, file);
            try {
              const content = fs.readFileSync(filePath, { encoding: "utf-8" });
              const skillData = JSON.parse(content) as SkillFile;

              if (skillData.id) {
                const skill: Skill = {
                  id: skillData.id,
                  name: skillData.name,
                  description: skillData.description,
                  prompt: skillData.prompt,
                  script: skillData.script,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                };
                this.skills.set(skill.id, skill);
                log.debug(`Loaded skill from ${filePath}: ${skill.id}`);
              }
            } catch (err) {
              log.warn(`Failed to parse skill file ${filePath}:`, err);
            }
          }
        }
      } catch (err) {
        log.warn(`Failed to read skills directory ${dir}:`, err);
      }
    }

    log.info(`Loaded ${this.skills.size} skills`);
  }

  private getPackagedSkillsDir(): string | null {
    try {
      if (app.isPackaged) {
        const resourcesPath = process.resourcesPath;
        if (resourcesPath) {
          return path.join(resourcesPath, "skills");
        }
      }
    } catch {
      // app might not be ready
    }
    return null;
  }

  list(): Skill[] {
    return Array.from(this.skills.values());
  }

  getById(id: string): Skill | undefined {
    return this.skills.get(id);
  }

  create(data: { name: string; description?: string; prompt?: string; script?: string }): Skill {
    const id = this.generateSkillId(data.name);
    const now = new Date().toISOString();

    const skill: Skill = {
      id,
      name: data.name,
      description: data.description,
      prompt: data.prompt,
      script: data.script,
      createdAt: now,
      updatedAt: now,
    };

    this.skills.set(id, skill);
    this.saveSkillToFile(skill);

    return skill;
  }

  update(id: string, data: { name?: string; description?: string; prompt?: string; script?: string }): Skill {
    const existing = this.skills.get(id);
    if (!existing) {
      throw new Error(`skill not found: ${id}`);
    }

    const updated: Skill = {
      ...existing,
      name: data.name ?? existing.name,
      description: data.description ?? existing.description,
      prompt: data.prompt ?? existing.prompt,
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

    this.skills.delete(id);
    this.deleteSkillFile(skill.id);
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

      const filePath = path.join(this.skillsDir, `${skill.id}.json`);
      const skillFile: SkillFile = {
        id: skill.id,
        name: skill.name,
        description: skill.description,
        prompt: skill.prompt,
        script: skill.script,
      };

      fs.writeFileSync(filePath, JSON.stringify(skillFile, null, 2), { encoding: "utf-8" });
      log.debug(`Saved skill to ${filePath}`);
    } catch (err) {
      log.error(`Failed to save skill ${skill.id}:`, err);
    }
  }

  private deleteSkillFile(id: string): void {
    try {
      const filePath = path.join(this.skillsDir, `${id}.json`);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        log.debug(`Deleted skill file ${filePath}`);
      }
    } catch (err) {
      log.error(`Failed to delete skill file for ${id}:`, err);
    }
  }
}