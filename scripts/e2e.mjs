import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";

const AUTH = "http://localhost:3000/api/auth";
const API = "http://localhost:5000";
const ORIGIN = "http://localhost:3000";
const stamp = Date.now();
const userAEmail = `kindora.e2e.a.${stamp}@example.com`;
const userBEmail = `kindora.e2e.b.${stamp}@example.com`;
const PASSWORD = "Password1";

let passed = 0;
let failed = 0;

function check(cond, label, extra) {
  if (cond) {
    passed += 1;
    console.log(`PASS: ${label}`);
  } else {
    failed += 1;
    console.error(`FAIL: ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : "");
  }
}

async function request(url, { method = "GET", body, token, cookie } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  if (url.startsWith(AUTH)) headers.Origin = ORIGIN;
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return { status: res.status, data, setCookies };
}

function cookiesFrom(setCookies) {
  return setCookies
    .map((cookie) => cookie.split(";")[0])
    .filter((part) => part.includes("="))
    .join("; ");
}

function futureDate(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

const createdEvents = [];
const mongoEnv = process.env.MONGODB_URI;
const mongo = new MongoClient(mongoEnv);
await mongo.connect();
const db = mongo.db(process.env.DB_NAME || "hermionedb");

try {
  // ---------- AUTH ----------
  const weak = await request(`${AUTH}/sign-up/email`, {
    method: "POST",
    body: { name: "Weak User", email: `weak.${stamp}@example.com`, password: "lowercase1" },
  });
  check(weak.status === 400, "Sign up rejects password without uppercase", weak);

  const tooShort = await request(`${AUTH}/sign-up/email`, {
    method: "POST",
    body: { name: "Short User", email: `short.${stamp}@example.com`, password: "Ab1" },
  });
  check(tooShort.status === 400, "Sign up rejects password shorter than 6 characters", tooShort);

  const signUpA = await request(`${AUTH}/sign-up/email`, {
    method: "POST",
    body: {
      name: "Test User A",
      email: userAEmail,
      password: PASSWORD,
      image: "https://example.com/a.png",
    },
  });
  check(signUpA.status === 200 || signUpA.status === 201, "Sign up user A succeeds", signUpA);
  const cookieA = cookiesFrom(signUpA.setCookies);
  check(cookieA.length > 0, "Sign up sets session cookie");

  const signUpB = await request(`${AUTH}/sign-up/email`, {
    method: "POST",
    body: {
      name: "Test User B",
      email: userBEmail,
      password: PASSWORD,
      image: "https://example.com/b.png",
    },
  });
  check(signUpB.status === 200 || signUpB.status === 201, "Sign up user B succeeds", signUpB);
  const cookieB = cookiesFrom(signUpB.setCookies);

  const duplicate = await request(`${AUTH}/sign-up/email`, {
    method: "POST",
    body: { name: "Test User A", email: userAEmail, password: PASSWORD },
  });
  check(duplicate.status >= 400, "Duplicate email registration rejected", duplicate);

  const sessionA = await request(`${AUTH}/get-session`, { cookie: cookieA });
  check(
    sessionA.status === 200 && sessionA.data?.user?.email === userAEmail,
    "Session persists with cookie (user A)",
    sessionA
  );

  const invalidLogin = await request(`${AUTH}/sign-in/email`, {
    method: "POST",
    body: { email: userAEmail, password: "WrongPass1" },
  });
  check(invalidLogin.status === 400 || invalidLogin.status === 401, "Invalid credentials rejected", invalidLogin);

  const tokenResA = await request(`${AUTH}/token`, { cookie: cookieA });
  const tokenA = tokenResA.data?.token;
  check(tokenResA.status === 200 && typeof tokenA === "string", "JWT token issued for user A", tokenResA);
  const payloadA = JSON.parse(Buffer.from(tokenA.split(".")[1], "base64url").toString());
  check(payloadA.iss === ORIGIN && payloadA.aud === ORIGIN, "JWT issuer and audience match client origin", {
    iss: payloadA.iss,
    aud: payloadA.aud,
  });
  check(typeof payloadA.exp === "number" && payloadA.exp * 1000 > Date.now(), "JWT has future expiry");

  const tokenResB = await request(`${AUTH}/token`, { cookie: cookieB });
  const tokenB = tokenResB.data?.token;
  check(Boolean(tokenB), "JWT token issued for user B");

  const jwks = await request(`${AUTH}/jwks`);
  check(jwks.status === 200 && Array.isArray(jwks.data?.keys) && jwks.data.keys.length > 0, "JWKS endpoint exposes public key");

  // ---------- UNAUTHORIZED ----------
  const noTokenCreate = await request(`${API}/api/events`, {
    method: "POST",
    body: {
      title: "No token event",
      description: "Should never be created",
      eventType: "Cleanup",
      thumbnail: "https://example.com/x.jpg",
      location: "Nowhere",
      eventDate: futureDate(3),
    },
  });
  check(noTokenCreate.status === 401, "Create event without token rejected (401)", noTokenCreate);

  const badToken = await request(`${API}/api/events`, {
    method: "POST",
    token: "not.a.valid.token",
    body: {
      title: "Bad token event",
      description: "Should never be created",
      eventType: "Cleanup",
      thumbnail: "https://example.com/x.jpg",
      location: "Nowhere",
      eventDate: futureDate(3),
    },
  });
  check(badToken.status === 401, "Create event with invalid token rejected (401)", badToken);

  const noTokenMe = await request(`${API}/api/users/me`);
  check(noTokenMe.status === 401, "Profile API requires token", noTokenMe);

  const noTokenJoined = await request(`${API}/api/joined-events`);
  check(noTokenJoined.status === 401, "Joined events API requires token", noTokenJoined);

  // ---------- EVENT VALIDATION + CREATE ----------
  const pastEvent = await request(`${API}/api/events`, {
    method: "POST",
    token: tokenA,
    body: {
      title: "Past event",
      description: "This date is in the past",
      eventType: "Cleanup",
      thumbnail: "https://example.com/past.jpg",
      location: "Dhaka",
      eventDate: new Date(Date.now() - 86400000).toISOString(),
    },
  });
  check(pastEvent.status === 400 && pastEvent.data?.errors?.eventDate, "Past event date rejected", pastEvent);

  const invalidType = await request(`${API}/api/events`, {
    method: "POST",
    token: tokenA,
    body: {
      title: "Bad type",
      description: "This event type is invalid",
      eventType: "NotAType",
      thumbnail: "https://example.com/x.jpg",
      location: "Dhaka",
      eventDate: futureDate(3),
    },
  });
  check(invalidType.status === 400 && invalidType.data?.errors?.eventType, "Invalid event type rejected", invalidType);

  const eventPayloadA = {
    title: "E2E Cleanup Drive",
    description: "Helping clean the neighborhood park together.",
    eventType: "Cleanup",
    thumbnail: "https://example.com/cleanup.jpg",
    location: "Dhanmondi, Dhaka",
    eventDate: futureDate(10),
  };
  const createA = await request(`${API}/api/events`, {
    method: "POST",
    token: tokenA,
    body: eventPayloadA,
  });
  check(createA.status === 201, "User A creates event (201)", createA);
  const eventA = createA.data?.event;
  check(eventA?.creatorEmail === userAEmail, "Event stores creator email from JWT", eventA);
  check(eventA?.creatorId === payloadA.sub, "Event stores creator id from JWT", eventA);
  if (eventA) createdEvents.push({ id: eventA.id, token: tokenA });

  const eventPayloadB = {
    title: "E2E Plantation Drive",
    description: "Planting saplings along the community road.",
    eventType: "Plantation",
    thumbnail: "https://example.com/plantation.jpg",
    location: "Uttara, Dhaka",
    eventDate: futureDate(5),
  };
  const createB = await request(`${API}/api/events`, {
    method: "POST",
    token: tokenB,
    body: eventPayloadB,
  });
  check(createB.status === 201, "User B creates event (201)", createB);
  const eventB = createB.data?.event;
  if (eventB) createdEvents.push({ id: eventB.id, token: tokenB });

  // ---------- RECENT LIMIT 6 + PAST EXCLUSION ----------
  const recentIdsForCleanup = [];
  for (let i = 1; i <= 7; i += 1) {
    const res = await request(`${API}/api/events`, {
      method: "POST",
      token: tokenA,
      body: {
        title: `E2E Extra Event ${i}`,
        description: "Additional event to verify the recent limit of six items.",
        eventType: "Donation",
        thumbnail: "https://example.com/extra.jpg",
        location: "Mirpur, Dhaka",
        eventDate: futureDate(i),
      },
    });
    if (res.status === 201) {
      const id = res.data.event.id;
      createdEvents.push({ id, token: tokenA });
      recentIdsForCleanup.push(id);
    }
  }

  const pastInsert = await db.collection("events").insertOne({
    title: "E2E Past Inserted",
    description: "Directly inserted past event that must never be listed.",
    eventType: "Cleanup",
    thumbnail: "https://example.com/past.jpg",
    location: "Old Town",
    eventDate: new Date(Date.now() - 2 * 86400000),
    creatorId: "past-test",
    creatorName: "Past Tester",
    creatorEmail: "past@example.com",
    creatorImage: null,
    participantCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const pastId = pastInsert.insertedId.toString();

  const recent = await request(`${API}/api/events/recent`);
  check(recent.status === 200 && Array.isArray(recent.data), "Recent events API works", recent);
  check(recent.data.length === 6, "Recent events returns exactly 6 when more exist", { count: recent.data?.length });
  const recentSorted = recent.data.every(
    (event, index, arr) => index === 0 || new Date(arr[index - 1].eventDate) <= new Date(event.eventDate)
  );
  check(recentSorted, "Recent events sorted ascending by event date");
  check(!recent.data.some((event) => event.id === pastId), "Past event excluded from recent events");

  const allUpcoming = await request(`${API}/api/events`);
  check(allUpcoming.status === 200, "Public events listing works");
  check(!allUpcoming.data.some((event) => event.id === pastId), "Past event excluded from upcoming events");
  const allSorted = allUpcoming.data.every(
    (event, index, arr) => index === 0 || new Date(arr[index - 1].eventDate) <= new Date(event.eventDate)
  );
  check(allSorted, "Upcoming events sorted ascending by event date");

  const filtered = await request(`${API}/api/events?search=${encodeURIComponent("Cleanup Drive")}&type=Cleanup`);
  check(
    filtered.status === 200 && filtered.data.length >= 1 && filtered.data.every((e) => e.eventType === "Cleanup"),
    "Search and type filters work",
    filtered.data?.map((e) => e.title)
  );

  // ---------- DETAILS + JOIN ----------
  const detailsPublic = await request(`${API}/api/events/${eventA.id}`);
  check(detailsPublic.status === 200 && detailsPublic.data?.event?.id === eventA.id, "Event details public without login");
  check(detailsPublic.data?.isJoined === false, "Public event details report isJoined false");

  const joinB = await request(`${API}/api/events/${eventA.id}/join`, { method: "POST", token: tokenB });
  check(joinB.status === 201 && joinB.data?.participantCount === 1, "User B joins event A (201)", joinB);

  const joinBDuplicate = await request(`${API}/api/events/${eventA.id}/join`, { method: "POST", token: tokenB });
  check(joinBDuplicate.status === 409, "Duplicate join prevented (409)", joinBDuplicate);

  const joinPast = await request(`${API}/api/events/${pastId}/join`, { method: "POST", token: tokenA });
  check(joinPast.status === 400 && joinPast.data?.message === "This event has already taken place and can no longer be joined.", "Joining past event rejected", joinPast);

  const joinA = await request(`${API}/api/events/${eventA.id}/join`, { method: "POST", token: tokenA });
  check(joinA.status === 201 && joinA.data?.participantCount === 2, "Participant count increments on join", joinA);

  const detailsWithB = await request(`${API}/api/events/${eventA.id}`, { token: tokenB });
  check(detailsWithB.data?.isJoined === true, "Event details report isJoined true for joined user");
  check(detailsWithB.data?.participants?.length === 2, "Participants list contains both joiners", detailsWithB.data?.participants);
  check(detailsWithB.data?.event?.participantCount === 2, "Event participant count is 2", detailsWithB.data?.event?.participantCount);

  await request(`${API}/api/events/${eventB.id}/join`, { method: "POST", token: tokenB });

  const joinedB = await request(`${API}/api/joined-events`, { token: tokenB });
  check(joinedB.status === 200 && Array.isArray(joinedB.data), "Joined events API works for user B");
  check(
    joinedB.data.length === 2 &&
      new Date(joinedB.data[0].eventDate) <= new Date(joinedB.data[1].eventDate),
    "Joined events sorted by event date ascending",
    joinedB.data?.map((e) => e.eventDate)
  );
  check(joinedB.data.every((event) => typeof event.joinedAt === "string"), "Joined events include joinedAt info");

  // ---------- OWNERSHIP ----------
  const patchByB = await request(`${API}/api/events/${eventA.id}`, {
    method: "PATCH",
    token: tokenB,
    body: { title: "Hacked title" },
  });
  check(patchByB.status === 403, "Other user cannot update event (403)", patchByB);

  const deleteByB = await request(`${API}/api/events/${eventA.id}`, { method: "DELETE", token: tokenB });
  check(deleteByB.status === 403, "Other user cannot delete event (403)", deleteByB);

  const patchInvalidDate = await request(`${API}/api/events/${eventA.id}`, {
    method: "PATCH",
    token: tokenA,
    body: { eventDate: new Date(Date.now() - 3600000).toISOString() },
  });
  check(patchInvalidDate.status === 400 && patchInvalidDate.data?.errors?.eventDate, "Updating event to past date rejected", patchInvalidDate);

  const patchByA = await request(`${API}/api/events/${eventA.id}`, {
    method: "PATCH",
    token: tokenA,
    body: { title: "E2E Cleanup Drive Updated" },
  });
  check(patchByA.status === 200 && patchByA.data?.event?.title === "E2E Cleanup Drive Updated", "Owner can update own event", patchByA);

  const invalidIdGet = await request(`${API}/api/events/not-an-id`);
  check(invalidIdGet.status === 400, "Invalid event id rejected (400)", invalidIdGet);

  const missingGet = await request(`${API}/api/events/${new ObjectId().toString()}`);
  check(missingGet.status === 404, "Unknown event id returns 404", missingGet);

  const mineA = await request(`${API}/api/events?mine=true`, { token: tokenA });
  check(
    mineA.status === 200 &&
      mineA.data.length >= 8 &&
      mineA.data.every((event) => event.creatorId === payloadA.sub),
    "Manage events (mine=true) returns only own events for A",
    { count: mineA.data?.length }
  );

  const mineB = await request(`${API}/api/events?mine=true`, { token: tokenB });
  check(
    mineB.status === 200 && mineB.data.length === 1 && mineB.data[0].id === eventB.id,
    "Manage events (mine=true) returns only own events for B",
    mineB.data
  );

  const mineNoAuth = await request(`${API}/api/events?mine=true`);
  check(mineNoAuth.status === 401, "Manage events without token rejected (401)", mineNoAuth);

  // ---------- PROFILE ----------
  const meA = await request(`${API}/api/users/me`, { token: tokenA });
  check(meA.status === 200 && meA.data?.user?.email === userAEmail, "GET profile returns authenticated user", meA);
  check(!("password" in (meA.data?.user || {})), "Profile response exposes no password field");

  const patchMe = await request(`${API}/api/users/me`, {
    method: "PATCH",
    token: tokenA,
    body: { name: "Test User A Updated", image: "https://example.com/a-new.png" },
  });
  check(
    patchMe.status === 200 &&
      patchMe.data?.user?.name === "Test User A Updated" &&
      patchMe.data?.user?.image === "https://example.com/a-new.png",
    "PATCH profile updates own name and image",
    patchMe
  );

  const meAAfter = await request(`${API}/api/users/me`, { token: tokenA });
  check(meAAfter.data?.user?.name === "Test User A Updated", "Profile update persisted in database");

  const detailsAfterProfile = await request(`${API}/api/events/${eventA.id}`);
  check(
    detailsAfterProfile.data?.event?.creatorName === "Test User A Updated" &&
      detailsAfterProfile.data?.event?.creatorImage === "https://example.com/a-new.png",
    "Profile update propagates to event creator details",
    detailsAfterProfile.data?.event
  );
  const participantA = detailsAfterProfile.data?.participants?.find(
    (participant) => participant.userId === payloadA.sub
  );
  check(
    participantA?.name === "Test User A Updated" &&
      participantA?.image === "https://example.com/a-new.png",
    "Profile update propagates to participant lists",
    participantA
  );

  const meBUnchanged = await request(`${API}/api/users/me`, { token: tokenB });
  check(meBUnchanged.data?.user?.name === "Test User B", "Profile A update did not affect user B");

  const badProfile = await request(`${API}/api/users/me`, {
    method: "PATCH",
    token: tokenA,
    body: { name: "a" },
  });
  check(badProfile.status === 400 && badProfile.data?.errors?.name, "Profile validation rejects short name", badProfile);

  // ---------- DELETE + CASCADE ----------
  const deleteA = await request(`${API}/api/events/${eventA.id}`, { method: "DELETE", token: tokenA });
  check(deleteA.status === 200, "Owner can delete own event", deleteA);

  const getDeleted = await request(`${API}/api/events/${eventA.id}`);
  check(getDeleted.status === 404, "Deleted event returns 404", getDeleted);

  const joinedAfterDelete = await request(`${API}/api/joined-events`, { token: tokenB });
  check(
    joinedAfterDelete.status === 200 && !joinedAfterDelete.data.some((event) => event.id === eventA.id),
    "Deleted event removed from participants' joined events"
  );

  // ---------- LOGOUT ----------
  const signOut = await request(`${AUTH}/sign-out`, { method: "POST", cookie: cookieA, body: {} });
  check(signOut.status === 200, "Sign out succeeds", signOut);
  const tokenAfterLogout = await request(`${AUTH}/token`, { cookie: cookieA });
  check(tokenAfterLogout.status === 401 || !tokenAfterLogout.data?.token, "JWT token no longer issued after logout", tokenAfterLogout);
} catch (error) {
  failed += 1;
  console.error("UNEXPECTED TEST ERROR:", error);
} finally {
  // Cleanup created events
  for (const item of createdEvents) {
    await request(`${API}/api/events/${item.id}`, { method: "DELETE", token: item.token }).catch(() => {});
  }
  const pastIds = await db
    .collection("events")
    .find({ creatorId: "past-test" })
    .project({ _id: 1 })
    .toArray();
  if (pastIds.length) {
    await db.collection("events").deleteMany({ _id: { $in: pastIds.map((d) => d._id) } });
    await db.collection("joined_events").deleteMany({
      eventId: { $in: pastIds.map((d) => d._id) },
    });
  }
  // Cleanup test users + their auth records
  const users = await db
    .collection("user")
    .find({ email: { $in: [userAEmail, userBEmail, `weak.${stamp}@example.com`, `short.${stamp}@example.com`] } })
    .toArray();
  const userIds = users.map((u) => u._id);
  const userIdStrings = userIds.map((id) => id.toString());
  if (userIds.length) {
    await db.collection("session").deleteMany({ userId: { $in: [...userIds, ...userIdStrings] } });
    await db.collection("account").deleteMany({ userId: { $in: [...userIds, ...userIdStrings] } });
    await db.collection("user").deleteMany({ _id: { $in: userIds } });
  }
  await db.collection("events").deleteMany({ creatorEmail: { $in: [userAEmail, userBEmail] } });
  await db.collection("joined_events").deleteMany({ userEmail: { $in: [userAEmail, userBEmail] } });
  await mongo.close();
  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}
