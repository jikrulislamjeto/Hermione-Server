import { ObjectId } from "mongodb";
import { getCollections } from "../config/db.js";
import { HttpError } from "../utils/http.js";
import { serializeEvent } from "../services/event.serializer.js";

export async function joinEvent(req, res) {
  if (!ObjectId.isValid(req.params.id)) {
    throw new HttpError(400, "Invalid event id.");
  }
  const eventId = new ObjectId(req.params.id);
  const { events, joinedEvents } = getCollections();

  const event = await events.findOne({ _id: eventId });
  if (!event) {
    throw new HttpError(404, "Event not found.");
  }

  if (new Date(event.eventDate).getTime() <= Date.now()) {
    throw new HttpError(400, "This event has already taken place and can no longer be joined.");
  }

  const existing = await joinedEvents.findOne({
    eventId,
    userId: req.user.id,
  });
  if (existing) {
    throw new HttpError(409, "You have already joined this event.");
  }

  try {
    await joinedEvents.insertOne({
      eventId,
      userId: req.user.id,
      userEmail: req.user.email,
      userName: req.user.name,
      userImage: req.user.image,
      eventTitle: event.title,
      eventDate: event.eventDate,
      eventLocation: event.location,
      eventType: event.eventType,
      eventThumbnail: event.thumbnail,
      joinedAt: new Date(),
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new HttpError(409, "You have already joined this event.");
    }
    throw error;
  }

  await events.updateOne({ _id: eventId }, { $inc: { participantCount: 1 } });

  res.status(201).json({
    message: "You have joined this event successfully.",
    participantCount: (event.participantCount || 0) + 1,
  });
}

export async function listJoinedEvents(req, res) {
  const { joinedEvents, events } = getCollections();

  const joins = await joinedEvents.find({ userId: req.user.id }).toArray();
  if (joins.length === 0) return res.json([]);

  const eventIds = joins.map((join) => join.eventId);
  const eventDocs = await events.find({ _id: { $in: eventIds } }).toArray();
  const joinedAtByEvent = new Map(
    joins.map((join) => [join.eventId.toString(), join.joinedAt])
  );

  const results = eventDocs
    .map((event) =>
      serializeEvent(event, {
        joinedAt: joinedAtByEvent.get(event._id.toString()) || null,
      })
    )
    .sort((a, b) => new Date(a.eventDate) - new Date(b.eventDate));

  res.json(results);
}
