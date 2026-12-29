import { createApp } from "./src/app.js";
import { config } from "./src/config/env.js";
import { connectToMongoDB } from "./src/config/db.js";

const app = createApp();

async function start() {
  await connectToMongoDB();
  app.listen(config.port, () => {
    console.log(`Kindora API running on port ${config.port}`);
  });
}

start().catch((error) => {
  console.error("Failed to start Kindora API:", error);
  process.exit(1);
});

export default app;
