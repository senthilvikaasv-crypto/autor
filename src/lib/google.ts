import { google } from "googleapis";
import { prisma } from "./prisma";
import { decryptString, encryptString } from "./crypto";

export interface UnifiedEmail {
  id: string;
  fromName: string;
  fromEmail: string;
  subject: string;
  snippet: string;
  body: string;
  category: string;
  isUnread: boolean;
  receivedAt: string;
  threadHistory?: Array<{ from: string; date: string; message: string }>;
  metadata?: Record<string, unknown>;
}

export interface UnifiedCalendarEvent {
  id: string;
  title: string;
  description: string | null;
  startTime: string;
  endTime: string;
  location: string | null;
  source: string;
}

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/userinfo.email",
];

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
}

export function createOAuthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/auth/google/callback`;

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function getGoogleAuthUrl(): string {
  const client = createOAuthClient();
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
  });
}

export async function saveGoogleTokens(tokens: {
  access_token?: string | null;
  refresh_token?: string | null;
  expiry_date?: number | null;
  email?: string | null;
}) {
  await prisma.systemSettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      mode: "google",
      googleAccessToken: tokens.access_token
        ? encryptString(tokens.access_token)
        : null,
      googleRefreshToken: tokens.refresh_token
        ? encryptString(tokens.refresh_token)
        : null,
      googleTokenExpiry: tokens.expiry_date
        ? new Date(tokens.expiry_date)
        : null,
      googleEmail: tokens.email || null,
    },
    update: {
      mode: "google",
      ...(tokens.access_token
        ? { googleAccessToken: encryptString(tokens.access_token) }
        : {}),
      ...(tokens.refresh_token
        ? { googleRefreshToken: encryptString(tokens.refresh_token) }
        : {}),
      ...(tokens.expiry_date
        ? { googleTokenExpiry: new Date(tokens.expiry_date) }
        : {}),
      ...(tokens.email ? { googleEmail: tokens.email } : {}),
    },
  });
}

async function getAuthenticatedClient() {
  const settings = await prisma.systemSettings.findUnique({
    where: { id: "default" },
  });
  if (!settings?.googleAccessToken && !settings?.googleRefreshToken) {
    throw new Error("Google account is not connected.");
  }

  const client = createOAuthClient();
  const credentials: {
    access_token?: string;
    refresh_token?: string;
    expiry_date?: number;
  } = {};

  if (settings.googleAccessToken) {
    credentials.access_token = decryptString(settings.googleAccessToken);
  }
  if (settings.googleRefreshToken) {
    credentials.refresh_token = decryptString(settings.googleRefreshToken);
  }
  if (settings.googleTokenExpiry) {
    credentials.expiry_date = settings.googleTokenExpiry.getTime();
  }

  client.setCredentials(credentials);
  return client;
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function extractPlainText(payload: {
  mimeType?: string | null;
  body?: { data?: string | null } | null;
  parts?: Array<{
    mimeType?: string | null;
    body?: { data?: string | null } | null;
    parts?: unknown[];
  }>;
}): string {
  if (payload.body?.data && payload.mimeType === "text/plain") {
    return decodeBase64Url(payload.body.data);
  }
  if (payload.parts) {
    for (const part of payload.parts) {
      const found = extractPlainText(part as typeof payload);
      if (found) return found;
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, " ");
  }
  return "";
}

export async function fetchGoogleUnreadEmails(
  maxResults = 8
): Promise<UnifiedEmail[]> {
  const auth = await getAuthenticatedClient();
  const gmail = google.gmail({ version: "v1", auth });

  const listRes = await gmail.users.messages.list({
    userId: "me",
    q: "is:unread",
    maxResults,
  });

  const messages = listRes.data.messages || [];
  const results: UnifiedEmail[] = [];

  for (const msg of messages) {
    if (!msg.id) continue;
    const detail = await gmail.users.messages.get({
      userId: "me",
      id: msg.id,
      format: "full",
    });

    const headers = detail.data.payload?.headers || [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())
        ?.value || "";

    const rawFrom = getHeader("From");
    const match = rawFrom.match(/^(.*?)\s*<([^>]+)>$/);
    const fromName = match ? match[1].replace(/"/g, "").trim() : rawFrom;
    const fromEmail = match ? match[2].trim() : rawFrom;
    const subject = getHeader("Subject") || "(No Subject)";
    const dateStr = getHeader("Date");
    const body =
      (detail.data.payload
        ? extractPlainText(detail.data.payload)
        : detail.data.snippet) || "";

    results.push({
      id: msg.id,
      fromName: fromName || fromEmail,
      fromEmail,
      subject,
      snippet: detail.data.snippet || body.slice(0, 140),
      body: body.slice(0, 2500),
      category: "general",
      isUnread: true,
      receivedAt: dateStr
        ? new Date(dateStr).toISOString()
        : new Date().toISOString(),
    });
  }

  return results;
}

export async function fetchGoogleCalendarEvents(
  daysAhead = 5
): Promise<UnifiedCalendarEvent[]> {
  const auth = await getAuthenticatedClient();
  const calendar = google.calendar({ version: "v3", auth });

  const now = new Date();
  const future = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const res = await calendar.events.list({
    calendarId: "primary",
    timeMin: now.toISOString(),
    timeMax: future.toISOString(),
    singleEvents: true,
    orderBy: "startTime",
    maxResults: 25,
  });

  return (res.data.items || []).map((ev) => ({
    id: ev.id || Math.random().toString(36).slice(2),
    title: ev.summary || "Busy",
    description: ev.description || null,
    startTime: ev.start?.dateTime || ev.start?.date || now.toISOString(),
    endTime: ev.end?.dateTime || ev.end?.date || now.toISOString(),
    location: ev.location || null,
    source: "google",
  }));
}

export async function sendGoogleEmail(params: {
  to: string;
  subject: string;
  body: string;
}) {
  const auth = await getAuthenticatedClient();
  const gmail = google.gmail({ version: "v1", auth });

  const rawLines = [
    `To: ${params.to}`,
    `Subject: ${params.subject}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    params.body,
  ];
  const encodedMessage = Buffer.from(rawLines.join("\r\n"))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const res = await gmail.users.messages.send({
    userId: "me",
    requestBody: { raw: encodedMessage },
  });

  return {
    messageId: res.data.id || `gmail-${Date.now()}`,
    threadId: res.data.threadId || null,
  };
}

export async function createGoogleCalendarEvent(params: {
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  location?: string;
}) {
  const auth = await getAuthenticatedClient();
  const calendar = google.calendar({ version: "v3", auth });

  const res = await calendar.events.insert({
    calendarId: "primary",
    requestBody: {
      summary: params.title,
      description: params.description,
      location: params.location,
      start: { dateTime: params.startTime },
      end: { dateTime: params.endTime },
    },
  });

  return {
    eventId: res.data.id || `gcal-${Date.now()}`,
    htmlLink: res.data.htmlLink || null,
  };
}
