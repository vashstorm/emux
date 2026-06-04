import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { SkillService } from "./skills.js"
import * as fs from "fs"
import * as path from "path"

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: vi.fn(),
    getAppPath: vi.fn(),
  },
}))

describe("SkillService", () => {
  let service: SkillService
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync("/tmp/skills-test-")
    service = new SkillService(path.join(tempDir, "config.jsonc"))
  })

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })

  describe("list", () => {
    it("should return empty array when no skills", () => {
      const skills = service.list()
      expect(skills).toEqual([])
    })
  })

  describe("create", () => {
    it("should create a new skill", () => {
      const skill = service.create({
        name: "Test Skill",
        description: "A test skill",
        prompt: "Test prompt",
        script: "test script",
      })

      expect(skill.id).toBeDefined()
      expect(skill.name).toBe("Test Skill")
      expect(skill.description).toBe("A test skill")
      expect(skill.prompt).toBe("Test prompt")
      expect(skill.script).toBe("test script")
      expect(skill.createdAt).toBeDefined()
      expect(skill.updatedAt).toBeDefined()
    })

    it("should save skill to file", () => {
      const skill = service.create({
        name: "Save Test Skill",
        description: "Testing file save",
      })

      const skillsDir = path.join(tempDir, "skills")
      const skillFile = path.join(skillsDir, `${skill.id}.json`)
      expect(fs.existsSync(skillFile)).toBe(true)

      const content = JSON.parse(fs.readFileSync(skillFile, { encoding: "utf-8" }))
      expect(content.name).toBe("Save Test Skill")
    })
  })

  describe("getById", () => {
    it("should return undefined for nonexistent skill", () => {
      const skill = service.getById("nonexistent")
      expect(skill).toBeUndefined()
    })

    it("should return skill when found", () => {
      const created = service.create({ name: "Find Me" })
      const found = service.getById(created.id)

      expect(found).toBeDefined()
      expect(found?.name).toBe("Find Me")
    })
  })

  describe("update", () => {
    it("should throw when skill not found", () => {
      expect(() => service.update("nonexistent", { name: "New Name" })).toThrow("skill not found: nonexistent")
    })

    it("should update skill", () => {
      const created = service.create({ name: "Original Name", description: "Original" })
      const updated = service.update(created.id, { name: "New Name", description: "Updated" })

      expect(updated.name).toBe("New Name")
      expect(updated.description).toBe("Updated")
      expect(updated.id).toBe(created.id)
    })
  })

  describe("delete", () => {
    it("should throw when skill not found", () => {
      expect(() => service.delete("nonexistent")).toThrow("skill not found: nonexistent")
    })

    it("should delete skill", () => {
      const created = service.create({ name: "To Delete" })
      service.delete(created.id)

      const found = service.getById(created.id)
      expect(found).toBeUndefined()
    })

    it("should remove skill file", () => {
      const created = service.create({ name: "File Delete" })
      const skillFile = path.join(tempDir, "skills", `${created.id}.json`)

      service.delete(created.id)
      expect(fs.existsSync(skillFile)).toBe(false)
    })
  })

  describe("loadSkills from file", () => {
    it("should load skills from skills directory", () => {
      const skillsDir = path.join(tempDir, "skills")
      fs.mkdirSync(skillsDir, { recursive: true })

      const skillFile = path.join(skillsDir, "external_skill.json")
      fs.writeFileSync(
        skillFile,
        JSON.stringify({
          id: "external_skill",
          name: "External Skill",
          description: "Loaded from file",
          prompt: "External prompt",
        }),
        { encoding: "utf-8" }
      )

      const newService = new SkillService(path.join(tempDir, "config.jsonc"))
      const skills = newService.list()

      const external = skills.find((s) => s.id === "external_skill")
      expect(external).toBeDefined()
      expect(external?.name).toBe("External Skill")
    })
  })
})