import "dotenv/config";

function required(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function normalizeUrl(url) {
  return url.replace(/\/+$/, "");
}

const betterAuthUrl = normalizeUrl(process.env.BETTER_AUTH_URL || "http://localhost:3000");

export const config = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: required("MONGODB_URI"),
  dbName: process.env.DB_NAME || "hermionedb",
  betterAuthUrl,
  jwksUrl: `${betterAuthUrl}/api/auth/jwks`,
  jwtIssuer: process.env.JWT_ISSUER || betterAuthUrl,
  jwtAudience: process.env.JWT_AUDIENCE || betterAuthUrl,
  jwtAlgorithms: (process.env.JWT_ALGORITHMS || "EdDSA")
    .split(",")
    .map((alg) => alg.trim())
    .filter(Boolean),
  corsOrigins: (process.env.CORS_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((origin) => normalizeUrl(origin.trim()))
    .filter(Boolean),
};
