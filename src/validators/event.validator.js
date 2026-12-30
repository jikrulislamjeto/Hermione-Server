import { isValidHttpUrl, isValidThumbnail } from "../utils/http.js";

export const EVENT_TYPES = [
  "Cleanup",
  "Plantation",
  "Donation",
  "Blood Donation",
  "Food Distribution",
  "Neighborhood Improvement",
  "Education",
  "Other",
];

function isFutureDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return date.getTime() > Date.now();
}

export function validateEventPayload(body, { partial = false } = {}) {
  const errors = {};
  const value = {};
  const source = body && typeof body === "object" ? body : {};

  const has = (key) => Object.prototype.hasOwnProperty.call(source, key);

  // Title
  if (!partial || has("title")) {
    const title = typeof source.title === "string" ? source.title.trim() : "";
    if (title.length < 3) errors.title = "Title must be at least 3 characters.";
    else if (title.length > 120) errors.title = "Title cannot exceed 120 characters.";
    else value.title = title;
  }

  // Description
  if (!partial || has("description")) {
    const description =
      typeof source.description === "string" ? source.description.trim() : "";
    if (description.length < 10)
      errors.description = "Description must be at least 10 characters.";
    else if (description.length > 3000)
      errors.description = "Description cannot exceed 3000 characters.";
    else value.description = description;
  }

  // Event type
  if (!partial || has("eventType")) {
    const eventType = typeof source.eventType === "string" ? source.eventType.trim() : "";
    if (!EVENT_TYPES.includes(eventType)) {
      errors.eventType = "Please select a valid event type.";
    } else {
      value.eventType = eventType;
    }
  }

  // Thumbnail URL or local /events/ image path
  if (!partial || has("thumbnail")) {
    const thumbnail = typeof source.thumbnail === "string" ? source.thumbnail.trim() : "";
    if (!thumbnail) errors.thumbnail = "Thumbnail image URL or path is required.";
    else if (!isValidThumbnail(thumbnail))
      errors.thumbnail =
        "Thumbnail must be a valid http(s) URL or a local /events/ image path.";
    else value.thumbnail = thumbnail;
  }

  // Location
  if (!partial || has("location")) {
    const location = typeof source.location === "string" ? source.location.trim() : "";
    if (location.length < 2) errors.location = "Location is required.";
    else if (location.length > 160) errors.location = "Location cannot exceed 160 characters.";
    else value.location = location;
  }

  // Event date
  if (!partial || has("eventDate")) {
    if (!source.eventDate) {
      errors.eventDate = "Event date is required.";
    } else if (!isFutureDate(source.eventDate)) {
      errors.eventDate = "Event date must be a valid date in the future.";
    } else {
      value.eventDate = new Date(source.eventDate);
    }
  }

  if (partial && Object.keys(value).length === 0 && Object.keys(errors).length === 0) {
    errors.form = "Provide at least one field to update.";
  }

  return { errors, value, valid: Object.keys(errors).length === 0 };
}

export function validateProfilePayload(body) {
  const errors = {};
  const value = {};
  const source = body && typeof body === "object" ? body : {};

  const hasName = Object.prototype.hasOwnProperty.call(source, "name");
  const hasImage = Object.prototype.hasOwnProperty.call(source, "image");

  if (hasName) {
    const name = typeof source.name === "string" ? source.name.trim() : "";
    if (name.length < 2) errors.name = "Name must be at least 2 characters.";
    else if (name.length > 80) errors.name = "Name cannot exceed 80 characters.";
    else value.name = name;
  }

  if (hasImage) {
    if (source.image === null || source.image === "") {
      value.image = null;
    } else if (typeof source.image === "string" && isValidHttpUrl(source.image)) {
      value.image = source.image.trim();
    } else {
      errors.image = "Profile image must be a valid http(s) URL.";
    }
  }

  if (!hasName && !hasImage) {
    errors.form = "Provide a name or profile image to update.";
  }

  return { errors, value, valid: Object.keys(errors).length === 0 };
}
