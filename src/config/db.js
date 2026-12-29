import { MongoClient } from "mongodb";
import { config } from "./env.js";

let client = null;
let database = null;

export async function connectToMongoDB() {
  if (database) return database;

  client = new MongoClient(config.mongoUri, {
    serverSelectionTimeoutMS: 10000,
  });

  await client.connect();
  database = client.db(config.dbName);
  await ensureIndexes(database);
  console.log(`Connected to MongoDB database "${config.dbName}"`);
  return database;
}

export function getDatabase() {
  if (!database) {
    throw new Error("Database has not been initialised. Call connectToMongoDB() first.");
  }
  return database;
}

export function getCollections() {
  const db = getDatabase();
  return {
    users: db.collection("user"),
    events: db.collection("events"),
    joinedEvents: db.collection("joined_events"),
  };
}

async function ensureIndexes(db) {
  const events = db.collection("events");
  const joinedEvents = db.collection("joined_events");

  await Promise.all([
    events.createIndex({ eventDate: 1 }),
    events.createIndex({ creatorId: 1, eventDate: 1 }),
    events.createIndex({ eventType: 1, eventDate: 1 }),
    joinedEvents.createIndex({ eventId: 1 }),
    joinedEvents.createIndex({ userId: 1 }),
    joinedEvents.createIndex(
      { eventId: 1, userId: 1 },
      { unique: true, name: "unique_event_user" }
    ),
  ]);
}

export async function closeMongoConnection() {
  if (client) {
    await client.close();
    client = null;
    database = null;
  }
}
