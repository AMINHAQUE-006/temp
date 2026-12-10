import nextEnv from "@next/env";
import {
  mongoStorage,
  closeMongoStorage,
} from "../src/lib/storage/mongodb.mjs";
nextEnv.loadEnvConfig(process.cwd());
try {
  const { db } = await mongoStorage();
  await db.command({ ping: 1 });
  console.log(
    "MongoDB connectivity verified. No file or application records were changed.",
  );
} catch (error) {
  console.error(
    error.code === "STORAGE_CONFIGURATION"
      ? error.message
      : "MongoDB connection failed. Check URI, credentials, database permissions and network access.",
  );
  process.exitCode = 1;
} finally {
  await closeMongoStorage();
}
