import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";

import {
  EVENT_TYPES,
  validateEventPayload,
  validateProfilePayload,
} from "../src/validators/event.validator.js";
import {
  serializeEvent,
  serializeParticipant,
  serializeUser,
} from "../src/services/event.serializer.js";
import {
  HttpError,
  asyncHandler,
  isValidHttpUrl,
  isValidLocalEventImagePath,
  isValidObjectId,
  isValidThumbnail,
} from "../src/utils/http.js";

const futureDate = (days = 5) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

const validEvent = () => ({
  title: "Community Cleanup Drive",
  description: "Join neighbors to clean the local park and riverside walkway.",
  eventType: "Cleanup",
  thumbnail: "https://images.example.com/cleanup.jpg",
  location: "Dhanmondi, Dhaka",
  eventDate: futureDate(7),
});

test("EVENT_TYPES includes the supported social development categories", () => {
  for (const type of [
    "Cleanup",
    "Plantation",
    "Donation",
    "Blood Donation",
    "Food Distribution",
    "Neighborhood Improvement",
    "Education",
    "Other",
  ]) {
    assert.ok(EVENT_TYPES.includes(type), `missing event type ${type}`);
  }
});

test("validateEventPayload accepts a complete valid payload and trims strings", () => {
  const payload = validEvent();
  payload.title = "  Community Cleanup Drive  ";
  payload.location = "  Dhanmondi, Dhaka ";

  const result = validateEventPayload(payload);

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, {});
  assert.equal(result.value.title, "Community Cleanup Drive");
  assert.equal(result.value.location, "Dhanmondi, Dhaka");
  assert.ok(result.value.eventDate instanceof Date);
});

test("validateEventPayload rejects missing and short fields", () => {
  const result = validateEventPayload({});

  assert.equal(result.valid, false);
  assert.ok(result.errors.title);
  assert.ok(result.errors.description);
  assert.ok(result.errors.eventType);
  assert.ok(result.errors.thumbnail);
  assert.ok(result.errors.location);
  assert.ok(result.errors.eventDate);
});

test("validateEventPayload enforces length limits", () => {
  const payload = validEvent();
  payload.title = "x".repeat(121);
  payload.description = "x".repeat(3001);
  payload.location = "x".repeat(161);

  const result = validateEventPayload(payload);

  assert.equal(result.valid, false);
  assert.ok(result.errors.title);
  assert.ok(result.errors.description);
  assert.ok(result.errors.location);
});

test("validateEventPayload rejects invalid event type and non-http thumbnail", () => {
  const payload = validEvent();
  payload.eventType = "Not A Real Type";
  payload.thumbnail = "javascript:alert(1)";

  const result = validateEventPayload(payload);

  assert.equal(result.valid, false);
  assert.ok(result.errors.eventType);
  assert.ok(result.errors.thumbnail);
});

test("validateEventPayload accepts safe local /events/ thumbnails and rejects unsafe paths", () => {
  for (const thumbnail of [
    "/events/winter-clothes.png",
    "/events/buriganga-cleanup.png",
    "/events/nested/cover.png",
  ]) {
    const payload = validEvent();
    payload.thumbnail = `  ${thumbnail}  `;
    const result = validateEventPayload(payload);
    assert.equal(result.valid, true, `${thumbnail} should be accepted`);
    assert.equal(result.value.thumbnail, thumbnail);
  }

  for (const thumbnail of [
    "//example.com/cover.png",
    "/events/../secret.png",
    "/events/sub/../../secret.png",
    "/events//cover.png",
    "/events/",
    "/events/cover.png/",
    "/other/cover.png",
    "/events/cover.png?size=large",
    "/events/cover.png#fragment",
    "/events/cover\\image.png",
    "/events/cover image.png",
    "ftp://example.com/cover.png",
    "javascript:alert(1)",
    "data:image/png;base64,abc",
  ]) {
    const payload = validEvent();
    payload.thumbnail = thumbnail;
    const result = validateEventPayload(payload);
    assert.equal(result.valid, false, `${thumbnail} should be rejected`);
    assert.ok(result.errors.thumbnail, `${thumbnail} should report a thumbnail error`);
  }
});

test("validateEventPayload rejects past and invalid event dates", () => {
  const past = validEvent();
  past.eventDate = new Date(Date.now() - 60_000).toISOString();
  assert.ok(validateEventPayload(past).errors.eventDate);

  const invalid = validEvent();
  invalid.eventDate = "not-a-date";
  assert.ok(validateEventPayload(invalid).errors.eventDate);

  const empty = validEvent();
  empty.eventDate = "";
  assert.ok(validateEventPayload(empty).errors.eventDate);
});

test("validateEventPayload supports partial updates and rejects empty updates", () => {
  const partial = validateEventPayload({ title: "Updated title" }, { partial: true });
  assert.equal(partial.valid, true);
  assert.deepEqual(Object.keys(partial.value), ["title"]);

  const empty = validateEventPayload({}, { partial: true });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.form);

  const badDate = validateEventPayload(
    { eventDate: new Date(Date.now() - 1000).toISOString() },
    { partial: true }
  );
  assert.equal(badDate.valid, false);
  assert.ok(badDate.errors.eventDate);
});

test("validateProfilePayload validates name and image updates", () => {
  const valid = validateProfilePayload({
    name: "  Amina Rahman ",
    image: "https://images.example.com/amina.png",
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.value.name, "Amina Rahman");
  assert.equal(valid.value.image, "https://images.example.com/amina.png");

  const cleared = validateProfilePayload({ image: null });
  assert.equal(cleared.valid, true);
  assert.equal(cleared.value.image, null);

  const empty = validateProfilePayload({});
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.form);

  const shortName = validateProfilePayload({ name: "A" });
  assert.equal(shortName.valid, false);
  assert.ok(shortName.errors.name);

  const longName = validateProfilePayload({ name: "A".repeat(81) });
  assert.equal(longName.valid, false);
  assert.ok(longName.errors.name);

  const badImage = validateProfilePayload({ image: "ftp://example.com/avatar.png" });
  assert.equal(badImage.valid, false);
  assert.ok(badImage.errors.image);
});

test("serializers return the public API shape without private fields", () => {
  const _id = new ObjectId();
  const serializedEvent = serializeEvent({
    _id,
    title: "Tree Plantation",
    description: "Planting saplings",
    eventType: "Plantation",
    thumbnail: "https://example.com/tree.jpg",
    location: "Uttara",
    eventDate: new Date(futureDate(3)),
    creatorId: "user-1",
    creatorName: "Amina",
    creatorEmail: "amina@example.com",
    creatorImage: null,
    participantCount: 2,
    createdAt: new Date(),
    updatedAt: new Date(),
    secret: "must-not-leak",
  });

  assert.equal(serializedEvent.id, _id.toString());
  assert.equal(serializedEvent.creatorName, "Amina");
  assert.equal(serializedEvent.participantCount, 2);
  assert.equal("secret" in serializedEvent, false);
  assert.equal("_id" in serializedEvent, false);

  const defaults = serializeEvent({ _id, title: "Minimal" });
  assert.equal(defaults.creatorName, "Kindora Organizer");
  assert.equal(defaults.creatorImage, null);
  assert.equal(defaults.participantCount, 0);

  const participant = serializeParticipant({
    userId: "user-2",
    userName: "Rafiq",
    userImage: "https://example.com/r.png",
    joinedAt: new Date(),
  });
  assert.equal(participant.name, "Rafiq");
  assert.equal(participant.image, "https://example.com/r.png");

  const user = serializeUser({
    _id,
    id: "legacy-id",
    name: "Amina",
    email: "amina@example.com",
    password: "hashed-password",
    createdAt: new Date(),
  });
  assert.equal(user.id, _id.toString());
  assert.equal(user.email, "amina@example.com");
  assert.equal(user.image, null);
  assert.equal("password" in user, false);

  assert.equal(serializeEvent(null), null);
  assert.equal(serializeUser(null), null);
});

test("http helpers validate ObjectIds, URLs and HttpError payloads", () => {
  const id = new ObjectId().toString();
  assert.equal(isValidObjectId(id), true);
  assert.equal(isValidObjectId("not-an-id"), false);
  assert.equal(isValidObjectId(123), false);

  assert.equal(isValidHttpUrl("https://example.com/a.jpg"), true);
  assert.equal(isValidHttpUrl("http://example.com"), true);
  assert.equal(isValidHttpUrl("javascript:alert(1)"), false);
  assert.equal(isValidHttpUrl(""), false);
  assert.equal(isValidHttpUrl("not a url"), false);

  assert.equal(isValidLocalEventImagePath("/events/winter-clothes.png"), true);
  assert.equal(isValidLocalEventImagePath("/events/buriganga-cleanup.png"), true);
  assert.equal(isValidLocalEventImagePath("//example.com/x.png"), false);
  assert.equal(isValidLocalEventImagePath("/events/../x.png"), false);
  assert.equal(isValidLocalEventImagePath("ftp://example.com/x.png"), false);

  assert.equal(isValidThumbnail("https://example.com/cover.jpg"), true);
  assert.equal(isValidThumbnail("http://example.com/cover.jpg"), true);
  assert.equal(isValidThumbnail("/events/winter-clothes.png"), true);
  assert.equal(isValidThumbnail("//example.com/cover.jpg"), false);
  assert.equal(isValidThumbnail("javascript:alert(1)"), false);

  const error = new HttpError(400, "Bad input", { title: "Required" });
  assert.equal(error.status, 400);
  assert.equal(error.message, "Bad input");
  assert.deepEqual(error.errors, { title: "Required" });
});

test("asyncHandler forwards rejected promises to next()", async () => {
  const boom = new Error("boom");
  const handler = asyncHandler(async () => {
    throw boom;
  });

  await new Promise((resolve) => {
    handler({}, {}, (received) => {
      assert.equal(received, boom);
      resolve();
    });
  });
});
