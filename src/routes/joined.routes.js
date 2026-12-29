import { Router } from "express";
import { listJoinedEvents } from "../controllers/joined.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../utils/http.js";

export const joinedRouter = Router();

joinedRouter.get("/", requireAuth, asyncHandler(listJoinedEvents));
