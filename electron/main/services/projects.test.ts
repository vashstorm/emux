import { describe, it, expect, beforeEach, vi } from "vitest"
import { ProjectService } from "./projects.js"
import type { ProjectRepository } from "../storage/projects.js"
import type { TmuxAdapter } from "../tmux/adapter.js"

describe("ProjectService", () => {
  let mockProjectRepo: ProjectRepository
  let mockTmux: TmuxAdapter
  let service: ProjectService

  beforeEach(() => {
    mockProjectRepo = {
      list: vi.fn(),
      getById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      updateSnapshot: vi.fn(),
      updateAiResult: vi.fn(),
    } as unknown as ProjectRepository

    mockTmux = {
      hasSession: vi.fn(),
      newSession: vi.fn(),
      listSessions: vi.fn(),
      listWindows: vi.fn(),
    } as unknown as TmuxAdapter

    service = new ProjectService(mockProjectRepo, mockTmux)
  })

  describe("list", () => {
    it("should return empty array when no projects", () => {
      vi.mocked(mockProjectRepo.list).mockReturnValue([])
      const result = service.list()
      expect(result).toEqual([])
    })

    it("should map project data to response format", () => {
      const mockProject = {
        id: "123",
        name: "Test Project",
        path: "/path/to/project",
        description: "A test project",
        session_name: "test-project",
        status: "stopped",
        workdir: "",
        layout_json: "{}",
        details_json: "{}",
        progress_json: "{}",
        ai_html: "",
        ai_status: "idle",
        ai_error: "",
        last_synced_at: null,
        schema_version: 1,
        created_at: "2024-01-01T00:00:00.000Z",
        updated_at: "2024-01-01T00:00:00.000Z",
      }

      vi.mocked(mockProjectRepo.list).mockReturnValue([mockProject])
      const result = service.list()

      expect(result).toHaveLength(1)
      expect(result[0]).toMatchObject({
        id: "123",
        name: "Test Project",
        path: "/path/to/project",
        description: "A test project",
        createdAt: "2024-01-01T00:00:00.000Z",
        updatedAt: "2024-01-01T00:00:00.000Z",
      })
    })
  })

  describe("getById", () => {
    it("should return undefined when project not found", () => {
      vi.mocked(mockProjectRepo.getById).mockReturnValue(undefined)
      const result = service.getById("nonexistent")
      expect(result).toBeUndefined()
    })

    it("should return project when found", () => {
      const mockProject = {
        id: "123",
        name: "Test Project",
        path: "/path/to/project",
        description: "A test project",
        session_name: "test-project",
        status: "stopped",
        workdir: "",
        layout_json: "{}",
        details_json: "{}",
        progress_json: "{}",
        ai_html: "",
        ai_status: "idle",
        ai_error: "",
        last_synced_at: null,
        schema_version: 1,
        created_at: "2024-01-01T00:00:00.000Z",
        updated_at: "2024-01-01T00:00:00.000Z",
      }

      vi.mocked(mockProjectRepo.getById).mockReturnValue(mockProject)
      const result = service.getById("123")

      expect(result).toBeDefined()
      expect(result?.id).toBe("123")
      expect(result?.name).toBe("Test Project")
    })
  })

  describe("create", () => {
    it("should create a new project", () => {
      const mockProject = {
        id: "456",
        name: "New Project",
        path: "/path/to/new",
        description: "Description",
        session_name: "new-project",
        status: "stopped",
        workdir: "",
        layout_json: "{}",
        details_json: "{}",
        progress_json: "{}",
        ai_html: "",
        ai_status: "idle",
        ai_error: "",
        last_synced_at: null,
        schema_version: 1,
        created_at: "2024-01-01T00:00:00.000Z",
        updated_at: "2024-01-01T00:00:00.000Z",
      }

      vi.mocked(mockProjectRepo.create).mockReturnValue(mockProject)
      const result = service.create({
        name: "New Project",
        path: "/path/to/new",
        description: "Description",
      })

      expect(result).toMatchObject({
        id: "456",
        name: "New Project",
        path: "/path/to/new",
        description: "Description",
        createdAt: "2024-01-01T00:00:00.000Z",
        updatedAt: "2024-01-01T00:00:00.000Z",
      })
      expect(mockProjectRepo.create).toHaveBeenCalledWith({
        name: "New Project",
        path: "/path/to/new",
        description: "Description",
      })
    })
  })

  describe("update", () => {
    it("should throw when project not found", () => {
      vi.mocked(mockProjectRepo.update).mockReturnValue(undefined)
      expect(() => service.update("nonexistent", { name: "New Name" })).toThrow("project not found: nonexistent")
    })

    it("should update and return project", () => {
      const mockProject = {
        id: "123",
        name: "Updated Project",
        path: "/new/path",
        description: "Updated desc",
        session_name: "updated-project",
        status: "stopped",
        workdir: "",
        layout_json: "{}",
        details_json: "{}",
        progress_json: "{}",
        ai_html: "",
        ai_status: "idle",
        ai_error: "",
        last_synced_at: null,
        schema_version: 1,
        created_at: "2024-01-01T00:00:00.000Z",
        updated_at: "2024-01-02T00:00:00.000Z",
      }

      vi.mocked(mockProjectRepo.update).mockReturnValue(mockProject)
      const result = service.update("123", { name: "Updated Project" })

      expect(result.name).toBe("Updated Project")
    })
  })

  describe("delete", () => {
    it("should call delete on repository", () => {
      service.delete("123")
      expect(mockProjectRepo.delete).toHaveBeenCalledWith("123")
    })
  })

  describe("launch", () => {
    it("should create new tmux session if not exists", async () => {
      vi.mocked(mockProjectRepo.getById).mockReturnValue({
        id: "123",
        name: "Test Project",
        path: "/path",
        description: "",
        session_name: "test-project",
        status: "stopped",
        workdir: "",
        layout_json: "{}",
        details_json: "{}",
        progress_json: "{}",
        ai_html: "",
        ai_status: "idle",
        ai_error: "",
        last_synced_at: null,
        schema_version: 1,
        created_at: "2024-01-01T00:00:00.000Z",
        updated_at: "2024-01-01T00:00:00.000Z",
      })

      vi.mocked(mockTmux.hasSession).mockResolvedValue(false)
      vi.mocked(mockTmux.newSession).mockResolvedValue({ name: "test-project" } as never)

      const result = await service.launch("123")

      expect(result.operation).toBe("launch")
      expect(result.status).toBe("success")
      expect(mockTmux.newSession).toHaveBeenCalledWith("test-project")
    })

    it("should not create session if already exists", async () => {
      vi.mocked(mockProjectRepo.getById).mockReturnValue({
        id: "123",
        name: "Test Project",
        path: "/path",
        description: "",
        session_name: "test-project",
        status: "stopped",
        workdir: "",
        layout_json: "{}",
        details_json: "{}",
        progress_json: "{}",
        ai_html: "",
        ai_status: "idle",
        ai_error: "",
        last_synced_at: null,
        schema_version: 1,
        created_at: "2024-01-01T00:00:00.000Z",
        updated_at: "2024-01-01T00:00:00.000Z",
      })

      vi.mocked(mockTmux.hasSession).mockResolvedValue(true)

      const result = await service.launch("123")

      expect(result.operation).toBe("launch")
      expect(mockTmux.newSession).not.toHaveBeenCalled()
    })

    it("should throw when project not found", async () => {
      vi.mocked(mockProjectRepo.getById).mockReturnValue(undefined)

      await expect(service.launch("nonexistent")).rejects.toThrow("project not found: nonexistent")
    })
  })

  describe("syncFromTmux", () => {
    it("should sync sessions from tmux", async () => {
      vi.mocked(mockProjectRepo.getById).mockReturnValue({
        id: "123",
        name: "Test Project",
        path: "/path",
        description: "",
        session_name: "test-project",
        status: "stopped",
        workdir: "",
        layout_json: "{}",
        details_json: "{}",
        progress_json: "{}",
        ai_html: "",
        ai_status: "idle",
        ai_error: "",
        last_synced_at: null,
        schema_version: 1,
        created_at: "2024-01-01T00:00:00.000Z",
        updated_at: "2024-01-01T00:00:00.000Z",
      })

      vi.mocked(mockTmux.listSessions).mockResolvedValue([
        { name: "test-project", id: "1" },
        { name: "test-project-dev", id: "2" },
      ] as never)

      vi.mocked(mockTmux.listWindows).mockResolvedValue([
        { name: "main", number: 1 },
        { name: "test", number: 2 },
      ] as never)

      vi.mocked(mockProjectRepo.updateSnapshot).mockReturnValue({
        id: "123",
        name: "Test Project",
        path: "/path",
        description: "",
        session_name: "test-project",
        status: "running",
        workdir: "",
        layout_json: '{"schemaVersion":1,"windows":[]}',
        details_json: "{}",
        progress_json: "{}",
        ai_html: "",
        ai_status: "idle",
        ai_error: "",
        last_synced_at: "2024-01-01T00:00:00.000Z",
        schema_version: 1,
        created_at: "2024-01-01T00:00:00.000Z",
        updated_at: "2024-01-01T00:00:00.000Z",
      })

      const result = await service.syncFromTmux("123")

      expect(result.operation).toBe("sync")
      expect(result.status).toBe("success")
    })
  })

  describe("generateAiHtml", () => {
    it("should return pending stub", () => {
      const result = service.generateAiHtml("123")

      expect(result.operation).toBe("generateAiHtml")
      expect(result.status).toBe("pending")
    })
  })
})
