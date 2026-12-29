export function serializeEvent(event, extra = {}) {
  if (!event) return null;
  return {
    id: event._id ? event._id.toString() : String(event.id),
    title: event.title,
    description: event.description,
    eventType: event.eventType,
    thumbnail: event.thumbnail,
    location: event.location,
    eventDate: event.eventDate,
    creatorId: event.creatorId,
    creatorName: event.creatorName || "Kindora Organizer",
    creatorEmail: event.creatorEmail || "",
    creatorImage: event.creatorImage || null,
    participantCount: event.participantCount || 0,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
    ...extra,
  };
}

export function serializeParticipant(joined) {
  return {
    userId: joined.userId,
    name: joined.userName || "Kindora Volunteer",
    image: joined.userImage || null,
    joinedAt: joined.joinedAt,
  };
}

export function serializeUser(user) {
  if (!user) return null;
  return {
    id: user._id ? user._id.toString() : String(user.id),
    name: user.name || "",
    email: user.email || "",
    image: user.image || null,
    createdAt: user.createdAt || null,
  };
}
