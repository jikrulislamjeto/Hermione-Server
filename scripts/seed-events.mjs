import "dotenv/config";

/**
 * Seeds six realistic community-development events through the real
 * Better Auth + Express API, so they live in MongoDB like any user-created event.
 *
 * Requirements:
 *   - The Next.js client must be running at CLIENT_URL (default http://localhost:3000).
 *   - The Express API must be running at API_URL (default http://localhost:5000).
 *   - SEED_ORGANIZER_EMAIL and SEED_ORGANIZER_PASSWORD must be set (in .env or shell).
 *
 * The script is idempotent: an organizer account is created (or signed in if it
 * already exists), and a sample event is skipped when the organizer already has
 * an upcoming event with the same title.
 */

const CLIENT_URL = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/+$/, "");
const API_URL = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000").replace(/\/+$/, "");
const ORGANIZER_NAME = process.env.SEED_ORGANIZER_NAME || "Kindora Community Team";
const ORGANIZER_EMAIL = (process.env.SEED_ORGANIZER_EMAIL || "").trim();
const ORGANIZER_PASSWORD = process.env.SEED_ORGANIZER_PASSWORD || "";

if (!ORGANIZER_EMAIL || !ORGANIZER_PASSWORD) {
  console.error(
    "Missing SEED_ORGANIZER_EMAIL / SEED_ORGANIZER_PASSWORD. Add them to the server .env file or set them in your shell, then run `npm run seed` again."
  );
  process.exit(1);
}

function futureDate(daysFromNow, hour = 10, minute = 0) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

const thumb = (id) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`;

const SAMPLE_EVENTS = [
  {
    title: "Winter Clothes Distribution — Mirpur 10",
    description:
      "Help us bring warmth to families facing the winter chill. We are collecting clean winter clothes, blankets, sweaters, and socks for children and elderly residents in Mirpur 10. Volunteers will sort donations by size, pack care bags, and support the distribution desk. Please bring a reusable bag if you can; donations can also be dropped off at the community center from 9:30 AM.",
    eventType: "Donation",
    thumbnail: thumb("1559027615-cd4628902d4a"),
    location: "Mirpur 10 Community Center, Dhaka",
    daysFromNow: 4,
  },
  {
    title: "Tree Plantation Drive — Uttara Lake Park",
    description:
      "Join neighbors and local students to plant 120 native saplings along the Uttara Lake Park walkway. Volunteers will dig planting pits, mix compost, water the saplings, and set up simple protective guards. Gloves, shovels, and drinking water will be provided — wear comfortable clothes and closed shoes.",
    eventType: "Plantation",
    thumbnail: thumb("1542601906990-b4d3fb778b09"),
    location: "Uttara Sector 7, Dhaka",
    daysFromNow: 8,
  },
  {
    title: "Buriganga Riverside Cleanup — Sadarghat",
    description:
      "Let's restore a cleaner riverside for everyone. Our morning cleanup will focus on plastic waste, bottles, and litter along the Sadarghat promenade. We will work in small teams, separate recyclables, and weigh what we collect. Bags, gloves, and pickup sticks are supplied; please bring a refillable water bottle and wear closed shoes.",
    eventType: "Cleanup",
    thumbnail: thumb("1532629345422-7515f3d16bb6"),
    location: "Buriganga Riverside, Sadarghat, Dhaka",
    daysFromNow: 12,
  },
  {
    title: "Free Blood Donation Camp — Dhanmondi",
    description:
      "Give the gift of life at our community blood donation camp. Volunteers help with registration, donor guidance, refreshments, and post-donation care, while eligible donors can contribute blood with support from a local medical team. Bring a valid ID and eat a light meal before donating. All donors receive a certificate and refreshments.",
    eventType: "Blood Donation",
    thumbnail: thumb("1615461066841-6116e61058f4"),
    location: "Dhanmondi Community Hall, Dhaka",
    daysFromNow: 16,
  },
  {
    title: "Warm Meal Distribution — Mohammadpur",
    description:
      "Help us prepare and distribute 300 warm meals to families and daily-wage workers in Mohammadpur. Volunteers will assist with packing, hygiene checks, and orderly distribution queues from 11:00 AM. Please wear an apron if you have one; hairnets and gloves are provided at the site.",
    eventType: "Food Distribution",
    thumbnail: thumb("1488521787991-ed7bbaae773c"),
    location: "Mohammadpur Bus Stand, Dhaka",
    daysFromNow: 21,
  },
  {
    title: "School Supplies Drive — Mirpur 1",
    description:
      "Every child deserves the tools to learn. We are collecting notebooks, pencils, geometry boxes, and school bags for 150 students at Mirpur 1 Government Primary School. Volunteers will sort stationery, assemble learning kits, and help hand them out to students and parents on the day of the event.",
    eventType: "Education",
    thumbnail: thumb("1503676260728-1c00da094a0b"),
    location: "Mirpur 1 Government Primary School, Dhaka",
    daysFromNow: 27,
  },
];

function cookiesFrom(setCookies) {
  return setCookies
    .map((cookie) => cookie.split(";")[0])
    .filter((part) => part.includes("="))
    .join("; ");
}

async function authRequest(path, { method = "GET", body, cookie } = {}) {
  const headers = { Accept: "application/json", Origin: CLIENT_URL };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;

  const response = await fetch(`${CLIENT_URL}/api/auth${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  const setCookies =
    typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  return { status: response.status, data, setCookies };
}

async function getOrganizerSession() {
  const signUp = await authRequest("/sign-up/email", {
    method: "POST",
    body: { name: ORGANIZER_NAME, email: ORGANIZER_EMAIL, password: ORGANIZER_PASSWORD },
  });

  let cookie = cookiesFrom(signUp.setCookies);
  if (signUp.status === 200 || signUp.status === 201) {
    console.log(`Created organizer account: ${ORGANIZER_EMAIL}`);
  } else {
    const signIn = await authRequest("/sign-in/email", {
      method: "POST",
      body: { email: ORGANIZER_EMAIL, password: ORGANIZER_PASSWORD },
    });
    cookie = cookiesFrom(signIn.setCookies);
    if (!(signIn.status === 200 || signIn.status === 201) || !cookie) {
      throw new Error(
        `Could not sign up or sign in organizer: ${JSON.stringify(signIn.data || signUp.data)}`
      );
    }
    console.log(`Signed in existing organizer: ${ORGANIZER_EMAIL}`);
  }

  const tokenResponse = await authRequest("/token", { cookie });
  const token = tokenResponse.data?.token;
  if (!token) {
    throw new Error(`No JWT returned by /api/auth/token (status ${tokenResponse.status}).`);
  }
  return token;
}

async function apiRequest(path, { method = "GET", token, body } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

async function main() {
  try {
    await fetch(`${API_URL}/api/health`);
  } catch {
    throw new Error(`Express API is not reachable at ${API_URL}. Start it with "npm run dev".`);
  }
  try {
    await fetch(`${CLIENT_URL}/api/auth/jwks`);
  } catch {
    throw new Error(
      `Next.js client is not reachable at ${CLIENT_URL}. Start it with "npm run dev".`
    );
  }

  const token = await getOrganizerSession();

  const mine = await apiRequest("/api/events?mine=true", { token });
  if (mine.status !== 200 || !Array.isArray(mine.data)) {
    throw new Error(`Could not load organizer events: ${JSON.stringify(mine.data)}`);
  }

  const now = Date.now();
  const existingUpcomingTitles = new Set(
    mine.data
      .filter((event) => new Date(event.eventDate).getTime() > now)
      .map((event) => event.title)
  );

  let created = 0;
  let skipped = 0;

  for (const sample of SAMPLE_EVENTS) {
    if (existingUpcomingTitles.has(sample.title)) {
      console.log(`SKIP (already exists): ${sample.title}`);
      skipped += 1;
      continue;
    }

    const payload = {
      title: sample.title,
      description: sample.description,
      eventType: sample.eventType,
      thumbnail: sample.thumbnail,
      location: sample.location,
      eventDate: futureDate(sample.daysFromNow),
    };

    const result = await apiRequest("/api/events", { method: "POST", token, body: payload });
    if (result.status !== 201 || !result.data?.event) {
      throw new Error(
        `Failed to create "${sample.title}" (status ${result.status}): ${JSON.stringify(result.data)}`
      );
    }

    const event = result.data.event;
    console.log(
      `CREATED: ${event.title} | ${event.eventType} | ${new Date(event.eventDate).toISOString()} | id=${event.id}`
    );
    created += 1;
  }

  const [upcoming, recent] = await Promise.all([
    apiRequest("/api/events"),
    apiRequest("/api/events/recent"),
  ]);

  console.log("");
  console.log(`Seeding complete: ${created} created, ${skipped} skipped (already present).`);
  console.log(`Upcoming events available via API: ${Array.isArray(upcoming.data) ? upcoming.data.length : "n/a"}`);
  console.log(`Recent events returned for home page: ${Array.isArray(recent.data) ? recent.data.length : "n/a"}`);
  if (Array.isArray(upcoming.data) && upcoming.data.length < 6) {
    throw new Error(`Expected at least 6 upcoming events, found ${upcoming.data.length}.`);
  }
}

main().catch((error) => {
  console.error("Seed failed:", error?.message || error);
  process.exit(1);
});
