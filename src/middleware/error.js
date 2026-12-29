import { HttpError } from "../utils/http.js";

export function notFoundHandler(req, res) {
  res.status(404).json({ message: `Route ${req.method} ${req.originalUrl} not found.` });
}

export function errorHandler(error, _req, res, _next) {
  if (error instanceof HttpError) {
    const payload = { message: error.message };
    if (error.errors) payload.errors = error.errors;
    return res.status(error.status).json(payload);
  }

  console.error("Unhandled server error:", error);
  return res.status(500).json({
    message: "Something went wrong on the server. Please try again later.",
  });
}
