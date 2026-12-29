import { Router } from "express";
import {
  createEvent,
  deleteEvent,
  getEventById,
  listEvents,
  recentEvents,
  updateEvent,
} from "../controllers/event.controller.js";
import { joinEvent } from "../controllers/joined.controller.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../utils/http.js";

export const eventRouter = Router();

eventRouter.post("/", requireAuth, asyncHandler(createEvent));
eventRouter.get("/", optionalAuth, asyncHandler(listEvents));
eventRouter.get("/recent", asyncHandler(recentEvents));
eventRouter.get("/:id", optionalAuth, asyncHandler(getEventById));
eventRouter.patch("/:id", requireAuth, asyncHandler(updateEvent));
eventRouter.delete("/:id", requireAuth, asyncHandler(deleteEvent));
eventRouter.post("/:id/join", requireAuth, asyncHandler(joinEvent));
