import { uploadFile, deleteFile, getFileUrl } from "./storage";
import { supabaseAdmin } from "./supabase";

// Mock supabaseAdmin
// Factory mock: an automock would still load the real module, whose Supabase
// client keeps the Jest process alive after the tests finish.
jest.mock("./supabase", () => ({
  supabaseAdmin: { storage: { from: jest.fn() } },
}));

const mockSupabaseAdmin = supabaseAdmin as jest.Mocked<typeof supabaseAdmin>;

describe("Storage utilities", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("uploadFile", () => {
    it("should upload a valid file and return the public URL", async () => {
      const mockFile = new File(["test content"], "document.pdf", {
        type: "application/pdf",
      });

      mockSupabaseAdmin.storage.from = jest.fn().mockReturnValue({
        upload: jest.fn().mockResolvedValue({
          data: { path: "expenses/123/2024/document.pdf" },
          error: null,
        }),
      });

      const url = await uploadFile(
        "condogest-files",
        "expenses/123/2024/document.pdf",
        mockFile,
      );

      expect(url).toContain("condogest-files");
      expect(url).toContain("document.pdf");
    });

    it("should reject files with invalid MIME type", async () => {
      const mockFile = new File(["test content"], "malware.exe", {
        type: "application/x-msdownload",
      });

      await expect(
        uploadFile(
          "condogest-files",
          "expenses/123/2024/malware.exe",
          mockFile,
        ),
      ).rejects.toThrow("Invalid file type");
    });

    it("should reject files exceeding 10MB size limit", async () => {
      const largeContent = new ArrayBuffer(11 * 1024 * 1024); // 11MB
      const mockFile = new File([largeContent], "large.pdf", {
        type: "application/pdf",
      });

      await expect(
        uploadFile("condogest-files", "expenses/123/2024/large.pdf", mockFile),
      ).rejects.toThrow("File size exceeds 10MB limit");
    });

    it("should reject files with invalid extension", async () => {
      // uploadFile checks the MIME type before the extension, so use an
      // allowed MIME type with a disallowed extension to actually exercise
      // the extension check (a disallowed MIME type would fail earlier).
      const mockFile = new File(["test content"], "malware.exe", {
        type: "application/pdf",
      });

      await expect(
        uploadFile(
          "condogest-files",
          "expenses/123/2024/malware.exe",
          mockFile,
        ),
      ).rejects.toThrow("Invalid file extension");
    });

    it("should handle upload errors gracefully", async () => {
      const mockFile = new File(["test content"], "document.pdf", {
        type: "application/pdf",
      });

      mockSupabaseAdmin.storage.from = jest.fn().mockReturnValue({
        upload: jest.fn().mockResolvedValue({
          data: null,
          error: { message: "Bucket does not exist" },
        }),
      });

      await expect(
        uploadFile(
          "condogest-files",
          "expenses/123/2024/document.pdf",
          mockFile,
        ),
      ).rejects.toThrow("Failed to upload file");
    });
  });

  describe("deleteFile", () => {
    it("should delete a file successfully", async () => {
      mockSupabaseAdmin.storage.from = jest.fn().mockReturnValue({
        remove: jest.fn().mockResolvedValue({
          data: null,
          error: null,
        }),
      });

      await expect(
        deleteFile("condogest-files", "expenses/123/2024/document.pdf"),
      ).resolves.not.toThrow();
    });

    it("should handle delete errors gracefully", async () => {
      mockSupabaseAdmin.storage.from = jest.fn().mockReturnValue({
        remove: jest.fn().mockResolvedValue({
          data: null,
          error: { message: "File not found" },
        }),
      });

      await expect(
        deleteFile("condogest-files", "expenses/123/2024/document.pdf"),
      ).rejects.toThrow("Failed to delete file");
    });
  });

  describe("getFileUrl", () => {
    it("should return the correct public URL for a file", () => {
      const url = getFileUrl(
        "condogest-files",
        "expenses/123/2024/document.pdf",
      );

      expect(url).toContain("storage/v1/object/public");
      expect(url).toContain("condogest-files");
      expect(url).toContain("expenses/123/2024/document.pdf");
    });

    it("should throw error if NEXT_PUBLIC_SUPABASE_URL is missing", () => {
      const originalEnv = process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;

      expect(() => {
        getFileUrl("condogest-files", "expenses/123/2024/document.pdf");
      }).toThrow("NEXT_PUBLIC_SUPABASE_URL environment variable is not set");

      process.env.NEXT_PUBLIC_SUPABASE_URL = originalEnv;
    });
  });
});
