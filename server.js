require("dotenv").config();
const express = require("express");
const path = require("path");
const rateLimit = require("express-rate-limit");

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "morocco-guide");

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

// Small abuse guard for public API routes. Adjust only if your legitimate usage needs it.
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many requests. Please try again shortly." }
});
app.use("/api/", apiLimiter);

const placesKey = () => process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_API_KEY;
const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    placesConfigured: Boolean(placesKey()),
    geminiConfigured: Boolean(geminiKey())
  });
});

// Google Places Text Search (New)
app.post("/api/places/searchText", async (req, res) => {
  const key = placesKey();
  if (!key) return res.status(503).json({ error: "Google Places API key is not configured on the server." });

  try {
    const upstream = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": req.get("X-Goog-FieldMask") ||
          "places.id,places.displayName,places.location,places.photos,places.googleMapsUri,places.rating,places.userRatingCount"
      },
      body: JSON.stringify(req.body || {})
    });
    const body = await upstream.text();
    res.status(upstream.status).type(upstream.headers.get("content-type") || "application/json").send(body);
  } catch (_err) {
    res.status(502).json({ error: "Places service is temporarily unavailable." });
  }
});

// Google Places photo media. The API key is attached only by this server.
app.get("/api/places/media", async (req, res) => {
  const key = placesKey();
  if (!key) return res.status(503).json({ error: "Google Places API key is not configured on the server." });

  const name = String(req.query.name || "");
  const width = Math.max(100, Math.min(1600, Number(req.query.maxWidthPx) || 800));
  if (!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)) {
    return res.status(400).json({ error: "Invalid photo resource name." });
  }

  try {
    const url = new URL("https://places.googleapis.com/v1/" + name + "/media");
    url.searchParams.set("maxWidthPx", String(width));
    url.searchParams.set("key", key);
    url.searchParams.set("skipHttpRedirect", "false");
    const upstream = await fetch(url, { redirect: "manual" });

    // Google normally redirects to a short-lived image URL.
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get("location");
      if (!location) return res.status(502).json({ error: "Photo redirect missing." });
      return res.redirect(302, location);
    }
    const data = Buffer.from(await upstream.arrayBuffer());
    res.status(upstream.status).type(upstream.headers.get("content-type") || "image/jpeg").send(data);
  } catch (_err) {
    res.status(502).json({ error: "Photo service is temporarily unavailable." });
  }
});

// Gemini generateContent proxy.
app.post(/^\/api\/gemini\/(v1beta\/models\/[^/]+:generateContent)$/, async (req, res) => {
  const key = geminiKey();
  if (!key) return res.status(503).json({ error: "Gemini API key is not configured on the server." });
  const apiPath = req.params[0];
  try {
    const upstream = await fetch("https://generativelanguage.googleapis.com/" + apiPath, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(req.body || {})
    });
    const body = await upstream.text();
    res.status(upstream.status).type(upstream.headers.get("content-type") || "application/json").send(body);
  } catch (_err) {
    res.status(502).json({ error: "Gemini service is temporarily unavailable." });
  }
});

// Serve the existing app.
app.use(express.static(PUBLIC_DIR));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Morocco Guide running on port ${PORT}`);
});
