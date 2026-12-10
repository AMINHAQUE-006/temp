import { context, run } from "./environment.mjs";
import { createStorageService } from "../src/services/storage.core.mjs";
import {
  mongoStorage,
  closeMongoStorage,
} from "../src/lib/storage/mongodb.mjs";
await run(async () => {
  try {
    const actor = context();
    const position = process.argv.indexOf("--organization");
    if (position < 0 || process.argv[position + 1] !== actor.orgId)
      throw new Error("Configure an explicit matching --organization ID.");
    if ((await actor.org.get()).data()?.product !== "Teamly")
      throw new Error("Organization ownership conflict.");
    const summary = await createStorageService(mongoStorage).cleanupFiles(
      { ...actor, organizationId: actor.orgId },
      process.argv.includes("--apply"),
    );
    console.log(JSON.stringify(summary));
  } finally {
    await closeMongoStorage();
  }
});
