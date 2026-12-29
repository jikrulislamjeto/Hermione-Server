import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { config } from "../config/env.js";
import { getCollections } from "../config/db.js";

const JWKS = createRemoteJWKSet(new URL(config.jwksUrl));

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const [scheme, token] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token) return null;
  return token.trim();
}

function toObjectId(value) {
  if (!ObjectId.isValid(value)) return null;
  return new ObjectId(value);
}

export async function verifyToken(token) {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
    algorithms: config.jwtAlgorithms,
  });

  if (!payload.sub) {
    throw new Error("Token is missing a subject claim");
  }

  const { users } = getCollections();
  const objectId = toObjectId(payload.sub);
  const user = await users.findOne({
    $or: [
      ...(objectId ? [{ _id: objectId }] : []),
      { id: payload.sub },
    ],
  });

  if (!user) {
    throw new Error("User belonging to this token no longer exists");
  }

  return {
    id: user._id ? user._id.toString() : String(user.id),
    name: user.name || "",
    email: user.email || "",
    image: user.image || null,
    createdAt: user.createdAt || null,
  };
}

export async function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ message: "Authentication required. Please log in." });
  }

  try {
    req.user = await verifyToken(token);
    return next();
  } catch (error) {
    console.warn("JWT verification failed:", error?.message || error);
    return res.status(401).json({ message: "Invalid or expired session. Please log in again." });
  }
}

export async function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);
  if (!token) return next();

  try {
    req.user = await verifyToken(token);
  } catch {
    req.user = null;
  }
  return next();
}
