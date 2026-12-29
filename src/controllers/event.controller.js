import { ObjectId } from "mongodb";
import { getCollections } from "../config/db.js";
import { HttpError } from "../utils/http.js";
import { validateEventPayload } from "../validators/event.validator.js";
import {
  serializeEvent,
  serializeParticipant,
} from "../services/event.serializer.js";

function parseId(id) {
  if (!ObjectId.isValid(id)) {
    throw new HttpError(400, "Invalid event id.");
  }
  return new ObjectId(id);
}

export async function createEvent(req, res) {
  const { errors, value, valid } = validateEventPayload(req.body);
  if (!valid) {
    throw new HttpError(400, "Please fix the highlighted fields.", errors);
  }

  const { events } = getCollections();
  const now = new Date();
  const doc = {
    ...value,
    creatorId: req.user.id,
    creatorName: req.user.name,
    creatorEmail: req.user.email,
    creatorImage: req.user.image,
    participantCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const result = await events.insertOne(doc);
  const created = await events.findOne({ _id: result.insertedId });
  res.status(201).json({
    message: "Event created successfully.",
    event: serializeEvent(created),
  });
}

export async function listEvents(req, res) {
  const { events } = getCollections();
  const mine = req.query.mine === "true" || req.query.mine === "1";

  if (mine) {
    if (!req.user) {
      throw new HttpError(401, "Authentication required to view your events.");
    }
    const cursor = events
      .find({ creatorId: req.user.id })
      .sort({ eventDate: 1 });
    const results = await cursor.toArray();
    return res.json(results.map((event) => serializeEvent(event)));
  }

  const filter = { eventDate: { $gte: new Date() } };

  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { title: { $regex: escaped, $options: "i" } },
      { location: { $regex: escaped, $options: "i" } },
      { description: { $regex: escaped, $options: "i" } },
    ];
  }

  const type = typeof req.query.type === "string" ? req.query.type.trim() : "";
  if (type) {
    filter.eventType = type;
  }

  const cursor = events.find(filter).sort({ eventDate: 1 });
  const results = await cursor.toArray();
  return res.json(results.map((event) => serializeEvent(event)));
}

export async function recentEvents(_req, res) {
  const { events } = getCollections();
  const cursor = events
    .find({ eventDate: { $gte: new Date() } })
    .sort({ eventDate: 1 })
    .limit(6);
  const results = await cursor.toArray();
  res.json(results.map((event) => serializeEvent(event)));
}

export async function getEventById(req, res) {
  const _id = parseId(req.params.id);
  const { events, joinedEvents } = getCollections();

  const event = await events.findOne({ _id });
  if (!event) {
    throw new HttpError(404, "Event not found.");
  }

  const participants = await joinedEvents
    .find({ eventId: _id })
    .sort({ joinedAt: 1 })
    .toArray();

  res.json({
    event: serializeEvent(event),
    participants: participants.map(serializeParticipant),
    isJoined: req.user
      ? participants.some((participant) => participant.userId === req.user.id)
      : false,
  });
}

export async function updateEvent(req, res) {
  const _id = parseId(req.params.id);
  const { events } = getCollections();

  const existing = await events.findOne({ _id });
  if (!existing) {
    throw new HttpError(404, "Event not found.");
  }
  if (existing.creatorId !== req.user.id) {
    throw new HttpError(403, "You can only update events that you created.");
  }

  const { errors, value, valid } = validateEventPayload(req.body, { partial: true });
  if (!valid) {
    throw new HttpError(400, "Please fix the highlighted fields.", errors);
  }

  const update = { ...value, updatedAt: new Date() };
  await events.updateOne({ _id }, { $set: update });
  const updated = await events.findOne({ _id });

  res.json({
    message: "Event updated successfully.",
    event: serializeEvent(updated),
  });
}

export async function deleteEvent(req, res) {
  const _id = parseId(req.params.id);
  const { events, joinedEvents } = getCollections();

  const existing = await events.findOne({ _id });
  if (!existing) {
    throw new HttpError(404, "Event not found.");
  }
  if (existing.creatorId !== req.user.id) {
    throw new HttpError(403, "You can only delete events that you created.");
  }

  await events.deleteOne({ _id });
  await joinedEvents.deleteMany({ eventId: _id });

  res.json({ message: "Event deleted successfully." });
}
