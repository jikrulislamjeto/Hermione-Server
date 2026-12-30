import express from "express";
import cors from "cors";
import { config } from "./config/env.js";
import { connectToMongoDB } from "./config/db.js";
import { eventRouter } from "./routes/event.routes.js";
import { joinedRouter } from "./routes/joined.routes.js";
import { userRouter } from "./routes/user.routes.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, "");
        if (config.corsOrigins.includes(normalized)) return callback(null, true);
        return callback(new Error(`Origin ${origin} is not allowed by CORS.`));
      },
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: true,
    })
  );

  app.get("/", (_req, res) => {
    res.json({ status: "ok", service: "Kindora API" });
  });
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "Kindora API" });
  });

  // Vercel runs this app as a serverless function, so a connection must be
  // established lazily for API requests instead of relying on index.js startup.
  app.use(async (_req, _res, next) => {
    try {
      await connectToMongoDB();
      next();
    } catch (error) {
      next(error);
    }
  });

  app.use("/api/events", eventRouter);
  app.use("/api/joined-events", joinedRouter);
  app.use("/api/users", userRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
