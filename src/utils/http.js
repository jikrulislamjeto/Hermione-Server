export class HttpError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function isValidObjectId(value) {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

export function isValidHttpUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidLocalEventImagePath(value) {
  if (typeof value !== "string") return false;
  const path = value.trim();
  if (!path.startsWith("/events/") || path.length <= "/events/".length) return false;
  if (path.includes("..") || path.includes("\\") || path.includes("//")) return false;
  if (/[?#]/.test(path)) return false;
  return /^\/events\/[A-Za-z0-9._~/-]+$/.test(path) && !path.endsWith("/");
}

export function isValidThumbnail(value) {
  return isValidHttpUrl(value) || isValidLocalEventImagePath(value);
}
