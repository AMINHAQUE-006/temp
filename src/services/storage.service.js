import "server-only";
import { mongoStorage } from "@/lib/storage/server";
import { createStorageService } from "./storage.core.mjs";
export const {
  uploadFile,
  getFileMetadata,
  readFile,
  replaceFile,
  deleteFile,
  cleanupFiles,
} = createStorageService(mongoStorage);
