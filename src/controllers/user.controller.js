import { ObjectId } from "mongodb";
import { getCollections } from "../config/db.js";
import { HttpError } from "../utils/http.js";
import { serializeUser } from "../services/event.serializer.js";
import { validateProfilePayload } from "../validators/event.validator.js";

function buildUserFilter(userId) {
  const clauses = [];
  if (ObjectId.isValid(userId)) clauses.push({ _id: new ObjectId(userId) });
  clauses.push({ id: userId });
  return { $or: clauses };
}

export async function getMe(req, res) {
  const { users } = getCollections();
  const user = await users.findOne(buildUserFilter(req.user.id));
  if (!user) {
    throw new HttpError(404, "User profile not found.");
  }
  res.json({ user: serializeUser(user) });
}

export async function updateMe(req, res) {
  const { errors, value, valid } = validateProfilePayload(req.body);
  if (!valid) {
    throw new HttpError(400, "Please fix the highlighted fields.", errors);
  }

  const { users, events, joinedEvents } = getCollections();
  await users.updateOne(buildUserFilter(req.user.id), {
    $set: { ...value, updatedAt: new Date() },
  });

  // Keep denormalised creator / participant details in sync with the profile.
  const eventFields = {};
  const joinedFields = {};
  if (value.name !== undefined) {
    eventFields.creatorName = value.name;
    joinedFields.userName = value.name;
  }
  if (value.image !== undefined) {
    eventFields.creatorImage = value.image;
    joinedFields.userImage = value.image;
  }
  if (Object.keys(eventFields).length > 0) {
    await events.updateMany({ creatorId: req.user.id }, { $set: eventFields });
  }
  if (Object.keys(joinedFields).length > 0) {
    await joinedEvents.updateMany({ userId: req.user.id }, { $set: joinedFields });
  }

  const updated = await users.findOne(buildUserFilter(req.user.id));
  res.json({
    message: "Profile updated successfully.",
    user: serializeUser(updated),
  });
}
