// @ts-check
import { MongoClient, GridFSBucket } from "mongodb";
import { AppError } from "../domain.mjs";

const cacheKey = Symbol.for("teamly.gridfs.connection");
export function mongoConfig(env = process.env) {
  const uri = env.MONGODB_URI?.trim();
  const databaseName = env.MONGODB_DB_NAME?.trim() || "teamly";
  const bucketName = env.MONGODB_BUCKET_NAME?.trim() || "teamly_files";
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri))
    throw new AppError(
      503,
      "STORAGE_CONFIGURATION",
      "Configure MONGODB_URI for file storage.",
    );
  if (
    !/^[A-Za-z0-9_-]{1,63}$/.test(databaseName) ||
    !/^[A-Za-z0-9_-]{1,63}$/.test(bucketName)
  )
    throw new AppError(
      503,
      "STORAGE_CONFIGURATION",
      "Use letters, numbers, underscores or hyphens for MongoDB database and bucket names.",
    );
  return { uri, databaseName, bucketName };
}
export async function mongoStorage() {
  const config = mongoConfig();
  let cached = globalThis[cacheKey];
  if (!cached || cached.uri !== config.uri) {
    const previous = cached;
    const client = new MongoClient(config.uri, {
      maxPoolSize: 10,
      minPoolSize: 0,
      maxIdleTimeMS: 60000,
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
    cached = { uri: config.uri, client };
    globalThis[cacheKey] = cached;
    cached.promise = (async () => {
      if (previous) await previous.client.close().catch(() => {});
      return client.connect();
    })().catch(async () => {
      if (globalThis[cacheKey] === cached) delete globalThis[cacheKey];
      await client.close().catch(() => {});
      throw new AppError(
        503,
        "STORAGE_UNAVAILABLE",
        "Unable to connect to file storage. Check MongoDB configuration and network access.",
      );
    });
  }
  await cached.promise;
  const db = cached.client.db(config.databaseName);
  return {
    db,
    bucket: new GridFSBucket(db, { bucketName: config.bucketName }),
    bucketName: config.bucketName,
  };
}
export async function closeMongoStorage() {
  const cached = globalThis[cacheKey];
  delete globalThis[cacheKey];
  if (cached) await cached.client.close();
}
