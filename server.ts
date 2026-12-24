import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import multer from "multer";
import mammoth from "mammoth";
import * as pdfParseNs from "pdf-parse";

const pdfParseMod: any = (pdfParseNs as any)?.default || pdfParseNs;

dotenv.config();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DEFAULT_MATCHING_PROMPT =
  "Evaluate each job honestly against the candidate's resume, seniority, core skills, and domain experience. Prioritize roles where the candidate meets most core requirements and clearly highlight any gaps or pivot areas.";

// Clean default template store (no personal details embedded)
const DEFAULT_STORE = {
  profile: {
    name: "",
    email: "",
    resumeText: "",
    resumeFileName: "",
    resumeUploadedAt: null as string | null,
    locations: ["Remote"],
    digestFrequency: "off",
    digestEmail: "",
    searchKeywords: "",
    derivedRoleTitle: "",
    matchingPrompt: DEFAULT_MATCHING_PROMPT,
    discardedUrls: [] as string[],
    discardedKeys: [] as string[]
  },
  jobs: [] as any[],
  digests: [] as any[],
  lastSearchTime: null as string | null
};

// Load or create store.json
function getStore() {
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify(DEFAULT_STORE, null, 2), "utf8");
    return DEFAULT_STORE;
  }
  try {
    const content = fs.readFileSync(STORE_PATH, "utf8");
    const data = JSON.parse(content);
    if (data.profile) {
      if (!data.profile.discardedUrls) data.profile.discardedUrls = [];
      if (!data.profile.discardedKeys) data.profile.discardedKeys = [];
      if (data.profile.matchingPrompt === undefined) data.profile.matchingPrompt = DEFAULT_MATCHING_PROMPT;
      if (data.profile.derivedRoleTitle === undefined) data.profile.derivedRoleTitle = "";
      if (data.profile.resumeFileName === undefined) data.profile.resumeFileName = "";
      if (data.profile.resumeUploadedAt === undefined) data.profile.resumeUploadedAt = null;
    }
    return data;
  } catch (error) {
    console.error("Failed to parse store.json, resetting to default:", error);
    return DEFAULT_STORE;
  }
}

function saveStore(data: any) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), "utf8");
}

// Lazy-initialized Gemini Client
let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error("GEMINI_API_KEY environment variable is required. Please set it in Settings > Secrets.");
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        }
      }
    });
  }
  return aiClient;
}

// GET profile
app.get("/api/profile", (req, res) => {
  const store = getStore();
  res.json(store.profile);
});

async function deriveRoleTitleFromResume(resumeText: string): Promise<string> {
  const snippet = (resumeText || "").trim().slice(0, 2500);
  if (!snippet) return "";
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      input: `Extract the single best concise target job title (2-4 words, title case, no quotes, no punctuation, no extra text, do NOT include the word "Opportunities") that matches this candidate's resume.\n\n<resume>\n${snippet}\n</resume>`,
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    const cleaned = String(interaction.output_text || "")
      .replace(/["'`\n\r]/g, " ")
      .replace(/\bopportunities\b/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    return cleaned;
  } catch (err) {
    console.warn("Could not derive role title from resume:", (err as Error)?.message || err);
    return "";
  }
}

async function extractResumeTextFromFile(file: Express.Multer.File): Promise<string> {
  const originalName = (file.originalname || "").toLowerCase();
  const ext = path.extname(originalName);
  const mime = (file.mimetype || "").toLowerCase();

  if (ext === ".txt" || ext === ".md" || mime === "text/plain" || mime === "text/markdown") {
    return file.buffer.toString("utf8").trim();
  }

  if (
    ext === ".docx" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    return (result.value || "").trim();
  }

  if (ext === ".pdf" || mime === "application/pdf") {
    // 1. Fast local text extraction (works without consuming Gemini quota/credits)
    try {
      const PDFParseCtor = pdfParseMod?.PDFParse;
      if (typeof PDFParseCtor === "function") {
        const parser = new PDFParseCtor({ data: new Uint8Array(file.buffer) });
        try {
          const parsed = await parser.getText();
          const localText = String(parsed?.text || "").trim();
          if (localText.length >= 20) {
            return localText;
          }
        } finally {
          await parser.destroy?.().catch(() => {});
        }
      } else if (typeof pdfParseMod === "function") {
        const parsed = await pdfParseMod(file.buffer);
        const localText = String(parsed?.text || "").trim();
        if (localText.length >= 20) {
          return localText;
        }
      }
    } catch (localErr) {
      console.warn("Local PDF parse failed, falling back to Gemini:", (localErr as Error)?.message || localErr);
    }

    // 2. Fallback for scanned / image-only PDFs via Gemini multimodal document parsing
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      input: [
        {
          type: "document",
          mime_type: "application/pdf",
          data: file.buffer.toString("base64")
        },
        {
          type: "text",
          text: "Extract the full plain text of this resume accurately, preserving headings, roles, dates, bullet points, metrics, skills, education, and links. Output only the extracted resume text with no extra commentary."
        }
      ],
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    return String(interaction.output_text || "").trim();
  }

  throw Object.assign(
    new Error("Unsupported file type. Please upload a PDF, DOCX, TXT, or MD file."),
    { status: 400 }
  );
}

// POST profile/resume (upload and parse resume document)
app.post("/api/profile/resume", upload.single("resume"), async (req, res) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ success: false, error: "Please select a resume document to upload." });
  }

  try {
    const extractedText = await extractResumeTextFromFile(file);
    if (!extractedText) {
      return res.status(400).json({
        success: false,
        error: "Could not extract any readable text from that document. Please upload a text-based PDF, DOCX, TXT, or MD file."
      });
    }

    const store = getStore();
    const prevDerived = String(store.profile.derivedRoleTitle || "").trim();
    const prevKeywords = String(store.profile.searchKeywords || "").trim();
    const derivedRoleTitle = await deriveRoleTitleFromResume(extractedText);

    // Update searchKeywords automatically if blank or if it was previously auto-derived
    const shouldUpdateKeywords = !prevKeywords || (prevDerived && prevKeywords.toLowerCase() === prevDerived.toLowerCase());

    store.profile = {
      ...store.profile,
      resumeText: extractedText,
      resumeFileName: path.basename(file.originalname || "resume"),
      resumeUploadedAt: new Date().toISOString(),
      derivedRoleTitle,
      searchKeywords: shouldUpdateKeywords ? (derivedRoleTitle || prevKeywords) : prevKeywords
    };

    saveStore(store);
    res.json({ success: true, profile: store.profile });
  } catch (err: any) {
    console.error("Resume upload failed:", err?.message || err);
    if (err?.status === 400) {
      return res.status(400).json({ success: false, error: err.message });
    }
    const { status, message } = formatGeminiError(err);
    res.status(status).json({ success: false, error: message });
  }
});

// DELETE profile/resume (clear uploaded resume)
app.delete("/api/profile/resume", (req, res) => {
  const store = getStore();
  const prevDerived = String(store.profile.derivedRoleTitle || "").trim();
  const prevKeywords = String(store.profile.searchKeywords || "").trim();
  const clearKeywords = Boolean(prevDerived && prevKeywords.toLowerCase() === prevDerived.toLowerCase());

  store.profile = {
    ...store.profile,
    resumeText: "",
    resumeFileName: "",
    resumeUploadedAt: null,
    derivedRoleTitle: "",
    searchKeywords: clearKeywords ? "" : prevKeywords
  };

  saveStore(store);
  res.json({ success: true, profile: store.profile });
});

// POST profile
app.post("/api/profile", async (req, res) => {
  const store = getStore();
  const { name, email, resumeText, resumeFileName, resumeUploadedAt, locations, digestFrequency, digestEmail, searchKeywords, matchingPrompt, discardedUrls, discardedKeys } = req.body;

  const nextResume = resumeText !== undefined ? String(resumeText) : String(store.profile.resumeText || "");
  const resumeChanged = nextResume.trim() !== String(store.profile.resumeText || "").trim();
  const rawKeywords = searchKeywords !== undefined ? String(searchKeywords).trim() : String(store.profile.searchKeywords || "").trim();

  let derivedRoleTitle = String(store.profile.derivedRoleTitle || "");
  if (!nextResume.trim()) {
    derivedRoleTitle = "";
  } else if (resumeChanged || (!derivedRoleTitle && !rawKeywords)) {
    derivedRoleTitle = await deriveRoleTitleFromResume(nextResume);
  }

  const nextKeywords = rawKeywords || derivedRoleTitle || "";

  store.profile = {
    name: name !== undefined ? name : store.profile.name,
    email: email !== undefined ? email : store.profile.email,
    resumeText: nextResume,
    resumeFileName: resumeFileName !== undefined ? resumeFileName : (store.profile.resumeFileName || ""),
    resumeUploadedAt: resumeUploadedAt !== undefined ? resumeUploadedAt : (store.profile.resumeUploadedAt || null),
    locations: locations !== undefined ? locations : store.profile.locations,
    digestFrequency: digestFrequency !== undefined ? digestFrequency : store.profile.digestFrequency,
    digestEmail: digestEmail !== undefined ? digestEmail : (email || store.profile.digestEmail),
    searchKeywords: nextKeywords,
    derivedRoleTitle,
    matchingPrompt: matchingPrompt !== undefined ? matchingPrompt : (store.profile.matchingPrompt || DEFAULT_MATCHING_PROMPT),
    discardedUrls: discardedUrls !== undefined ? discardedUrls : (store.profile.discardedUrls || []),
    discardedKeys: discardedKeys !== undefined ? discardedKeys : (store.profile.discardedKeys || [])
  };

  saveStore(store);
  res.json({ success: true, profile: store.profile });
});

// GET found jobs (Filtered to hide discarded jobs)
app.get("/api/jobs", (req, res) => {
  const store = getStore();
  const discardedUrls = store.profile.discardedUrls || [];
  const discardedKeys = store.profile.discardedKeys || [];
  
  const activeJobs = (store.jobs || []).filter((job: any) => {
    const isDiscardedUrl = discardedUrls.includes(job.url);
    const key = `${job.company?.toLowerCase()}|${job.title?.toLowerCase()}`;
    const isDiscardedKey = discardedKeys.includes(key);
    return !isDiscardedUrl && !isDiscardedKey;
  });
  
  res.json(activeJobs);
});

// POST discard job
app.post("/api/jobs/discard", (req, res) => {
  const store = getStore();
  const { url, company, title } = req.body;

  if (!store.profile.discardedUrls) store.profile.discardedUrls = [];
  if (!store.profile.discardedKeys) store.profile.discardedKeys = [];

  if (url && !store.profile.discardedUrls.includes(url)) {
    store.profile.discardedUrls.push(url);
  }

  if (company && title) {
    const key = `${company.toLowerCase()}|${title.toLowerCase()}`;
    if (!store.profile.discardedKeys.includes(key)) {
      store.profile.discardedKeys.push(key);
    }
  }

  saveStore(store);
  
  // Return updated filtered list of jobs
  const activeJobs = (store.jobs || []).filter((job: any) => {
    const isDiscardedUrl = store.profile.discardedUrls.includes(job.url);
    const key = `${job.company?.toLowerCase()}|${job.title?.toLowerCase()}`;
    const isDiscardedKey = store.profile.discardedKeys.includes(key);
    return !isDiscardedUrl && !isDiscardedKey;
  });

  res.json({ success: true, profile: store.profile, jobs: activeJobs });
});

// GET digest logs
app.get("/api/digests", (req, res) => {
  const store = getStore();
  res.json(store.digests);
});

// Helper: send email via Resend API if key is available, otherwise save HTML log to disk
async function sendDigestEmail(
  to: string,
  jobs: any[],
  userName: string,
  locationsLabel: string = "Remote"
) {
  const rawResendKey = process.env.RESEND_API_KEY?.trim() || "";
  const resendKey = rawResendKey
    .replace(/^["']+|["']+$/g, "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  const subject = `Daily Job Matches - ${jobs.length} Opportunities found`;
  const emailHtml = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
      <h2 style="color: #121212; border-bottom: 2px solid #121212; padding-bottom: 10px;">Job Match Daily Digest${userName ? ` for ${userName}` : ""}</h2>
      <p>Here are your top matching opportunities found in ${locationsLabel}:</p>
      
      ${jobs.map(job => `
        <div style="background: #f9fafb; border-left: 4px solid ${job.matchScore >= 80 ? '#121212' : '#706b65'}; padding: 15px; margin-bottom: 15px; border-radius: 2px;">
          <h3 style="margin-top: 0; color: #111827; margin-bottom: 5px;">
            <a href="${job.url}" target="_blank" style="color: #121212; text-decoration: underline;">${job.title}</a>
          </h3>
          <p style="margin: 0; font-size: 14px; color: #4b5563;"><strong>${job.company}</strong> — ${job.location} | Posted: ${job.postedDate}</p>
          <div style="margin: 10px 0;">
            <span style="background: ${job.matchScore >= 80 ? '#121212' : '#e7e5e4'}; color: ${job.matchScore >= 80 ? '#ffffff' : '#121212'}; padding: 4px 8px; font-weight: bold; font-size: 12px;">
              Match Score: ${job.matchScore}%
            </span>
          </div>
          <p style="font-size: 13px; margin: 8px 0; color: #374151;">${job.descriptionSummary}</p>
          
          <div style="font-size: 12px; margin-top: 10px;">
            <strong style="color: #121212;">Why you're a match:</strong>
            <ul style="margin: 4px 0; padding-left: 20px;">
              ${(job.matchingPoints || []).slice(0, 3).map((p: string) => `<li>${p}</li>`).join('')}
            </ul>
          </div>
        </div>
      `).join('')}
      
      <p style="font-size: 12px; color: #6b7280; text-align: center; border-top: 1px solid #e5e7eb; padding-top: 15px; margin-top: 30px;">
        Sent from PM Job Matcher.<br/>
        To change your preferences, update your settings in the application.
      </p>
    </div>
  `;

  if (resendKey) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${resendKey}`
        },
        body: JSON.stringify({
          from: "PM Job Matcher <onboarding@resend.dev>",
          to,
          subject,
          html: emailHtml
        }),
        signal: AbortSignal.timeout(10000)
      });
      const rawBody = await response.text();
      let data: any = null;
      try {
        data = JSON.parse(rawBody);
      } catch {
        data = null;
      }
      if (!response.ok) {
        const keyShape = `len=${resendKey.length}, startsWithRe=${resendKey.startsWith("re_")}`;
        console.error("Resend API error response:", response.status, keyShape, rawBody.slice(0, 300));
        const rawMessage = data?.message || `Resend returned HTTP ${response.status}`;
        const friendlyError = /api key is invalid/i.test(rawMessage)
          ? "Resend rejected RESEND_API_KEY (API key is invalid). Please double-check the key in resend.com/api-keys (it should start with re_ and have Sending access), update it in Secrets, and make sure there are no extra characters."
          : rawMessage;
        return {
          status: "failed",
          apiUsed: "Resend",
          error: friendlyError
        };
      }
      console.log("Resend Email Sent Success:", data);
      return { status: "delivered", apiUsed: "Resend", details: data };
    } catch (error) {
      console.error("Resend API failed to send email:", error);
      return { status: "failed", error: error instanceof Error ? error.message : String(error) };
    }
  } else {
    // Return simulated success since Resend key is not available
    const emailLogPath = path.join(DATA_DIR, `email_digest_${Date.now()}.html`);
    fs.writeFileSync(emailLogPath, emailHtml, "utf8");
    console.log(`[Email Simulation] Saved email digest to ${emailLogPath}`);
    return { status: "delivered", apiUsed: "Simulation (Logged to disk)", logPath: emailLogPath };
  }
}

const JOB_EVAL_RESPONSE_SCHEMA = {
  type: "array",
  description: "Resume match evaluations keyed by each verified listing's jobKey.",
  items: {
    type: "object",
    properties: {
      jobKey: { type: "string" },
      descriptionSummary: { type: "string" },
      matchScore: { type: "integer" },
      matchingPoints: { type: "array", items: { type: "string" } },
      missingPoints: { type: "array", items: { type: "string" } },
      matchAnalysis: { type: "string" },
      recommendations: { type: "array", items: { type: "string" } }
    },
    required: [
      "jobKey",
      "descriptionSummary",
      "matchScore",
      "matchingPoints",
      "missingPoints",
      "matchAnalysis",
      "recommendations"
    ]
  }
};

interface RawJobListing {
  jobKey: string;
  title: string;
  company: string;
  location: string;
  url: string;
  postedAtMs: number;
  postedDate: string;
  description: string;
  source: string;
  detailUrl?: string;
}

const GREENHOUSE_BOARDS: Array<{ slug: string; name: string }> = [
  { slug: "instacart", name: "Instacart" },
  { slug: "reddit", name: "Reddit" },
  { slug: "dropbox", name: "Dropbox" },
  { slug: "doordashusa", name: "DoorDash" },
  { slug: "stripe", name: "Stripe" },
  { slug: "coinbase", name: "Coinbase" },
  { slug: "airbnb", name: "Airbnb" },
  { slug: "brex", name: "Brex" },
  { slug: "robinhood", name: "Robinhood" },
  { slug: "lyft", name: "Lyft" },
  { slug: "faire", name: "Faire" },
  { slug: "gusto", name: "Gusto" },
  { slug: "asana", name: "Asana" },
  { slug: "figma", name: "Figma" }
];

function stripHtml(html: string): string {
  return (html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  });
}

function matchesRoleKeywords(title: string, keywords: string): boolean {
  if (!title) return false;
  if (/paid assessment|ai training|annotator|intern\b|coordinator/i.test(title)) {
    return false;
  }

  const kw = (keywords || "").trim().toLowerCase();
  const wantsProductManager =
    !kw ||
    /\bproduct\s*manager\b|\bgroup\s+product\b|\bhead\s+of\s+product\b|\bdirector\s+of\s+product\b|\bvp\s+of\s+product\b|\bpm\b/i.test(kw);

  if (wantsProductManager) {
    return /\bproduct\s*manager\b|\bgroup\s+product\s+manager\b|\bhead\s+of\s+product\b|\bdirector\s+of\s+product\b(?!\s+(?:design|marketing|operations|ops|management\s+office|engineering))|\bvp\s+of\s+product\b(?!\s+(?:design|marketing|operations|ops|engineering))/i.test(title);
  }

  const seniorityStopwords = new Set([
    "senior", "sr", "staff", "principal", "lead", "junior", "jr", "associate",
    "entry", "mid", "level", "manager", "director", "head", "vp", "chief", "and", "the", "for", "of"
  ]);
  const allTokens = kw
    .split(/[\s,/|]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
  const coreTokens = allTokens.filter((w) => !seniorityStopwords.has(w));
  const checkTokens = coreTokens.length > 0 ? coreTokens : allTokens;
  const lowerTitle = title.toLowerCase();

  return checkTokens.some((tok) => lowerTitle.includes(tok));
}

function matchesRequestedLocations(rawLocation: string, selectedLocations: string[]): boolean {
  if (!selectedLocations.length) return true;
  const loc = (rawLocation || "").toLowerCase();

  for (const pref of selectedLocations) {
    const p = pref.toLowerCase();
    if (p === "remote") {
      if (!/\bremote\b|anywhere|worldwide|work from home|distributed|\bus only\b/i.test(loc)) continue;
      // Exclude listings clearly restricted outside the United States
      if (/\bcanada\b|europe\s*only|\bemea\b|\bapac\b|\blatam\b|\bindia\b|\buk\b|\bgermany\b|\bfrance\b|\bsweden\b|\bbrazil\b|\bsingapore\b|\baustralia\b|\bjapan\b|\bpoland\b|\bspain\b|\bireland\b|\bnetherlands\b/i.test(loc) &&
          !/\bus\b|\busa\b|united states|north america|worldwide|anywhere/i.test(loc)) {
        continue;
      }
      return true;
    }
    if (p.includes("bay area") || p.includes("sf")) {
      if (/san francisco|\bsf\b|bay area|palo alto|menlo park|mountain view|sunnyvale|san jose|oakland|redwood city|san mateo/i.test(loc)) {
        return true;
      }
    }
    if (p.includes("utah")) {
      if (/utah|\but\b|salt lake|lehi|draper|provo|sandy/i.test(loc)) {
        return true;
      }
    }
    if (loc.includes(p)) {
      return true;
    }
  }
  return false;
}

function titleRelevanceScore(title: string, keywords: string): number {
  const t = title.toLowerCase();
  let score = 0;
  if (/senior|staff|principal|lead|group|director|head of/i.test(t)) score += 3;
  if (/consumer|marketplace|growth|retention|payments|trust|safety|ai|commerce|merchant|core|platform|onboarding|monetization/i.test(t)) score += 2;
  if (/junior|associate|\bapm\b|intern|early career/i.test(t)) score -= 4;

  const tokens = (keywords || "")
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["and", "the", "for"].includes(w));
  for (const tok of tokens) {
    if (t.includes(tok)) score += 1;
  }
  return score;
}

function filterDiscardedJobs(jobs: any[], profile: any) {
  const discardedUrls = profile.discardedUrls || [];
  const discardedKeys = profile.discardedKeys || [];
  return (jobs || []).filter((job: any) => {
    const isDiscardedUrl = discardedUrls.includes(job.url);
    const key = `${job.company?.toLowerCase()}|${job.title?.toLowerCase()}`;
    const isDiscardedKey = discardedKeys.includes(key);
    return !isDiscardedUrl && !isDiscardedKey;
  });
}

function formatGeminiError(error: any): { status: number; message: string } {
  const raw = error?.message || String(error);
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED") || raw.toLowerCase().includes("quota")) {
    return {
      status: 429,
      message: "Gemini API hit a rate or quota limit (429 RESOURCE_EXHAUSTED). Please wait a moment and retry, or check your key in Settings > Secrets."
    };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Gemini API key was rejected or lacks permission. Please verify your API key in Settings > Secrets."
    };
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return {
      status: 503,
      message: "The Gemini service is temporarily unavailable due to high demand. Please try again in a moment."
    };
  }
  return {
    status: 502,
    message: `Job evaluation failed: ${raw}`
  };
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<any> {
  const res = await fetch(url, {
    headers: { "User-Agent": "PM-Job-Matcher/1.0" },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.json();
}

async function fetchLiveJobs(profile: any): Promise<RawJobListing[]> {
  const selectedLocations: string[] = profile.locations || [];
  const wantsRemoteOnly =
    selectedLocations.length === 1 && selectedLocations[0].toLowerCase() === "remote";

  const collected: RawJobListing[] = [];

  const keywords = String(profile.searchKeywords || "Product Manager").trim();
  const isPmSearch = !keywords || /product\s*manager|\bpm\b/i.test(keywords);

  const greenhouseTask = Promise.allSettled(
    GREENHOUSE_BOARDS.map(async ({ slug, name }) => {
      const data = await fetchJsonWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`, 6500);
      const jobs: any[] = data?.jobs || [];
      for (const j of jobs) {
        const title = String(j.title || "").trim();
        const loc = String(j.location?.name || "").trim();
        if (!matchesRoleKeywords(title, keywords)) continue;
        if (!matchesRequestedLocations(loc, selectedLocations)) continue;
        const ts = Date.parse(j.updated_at || j.first_published || "");
        const postedAtMs = Number.isFinite(ts) ? ts : Date.now();
        collected.push({
          jobKey: `gh-${slug}-${j.id}`,
          title,
          company: name,
          location: loc || "Remote",
          url: String(j.absolute_url || ""),
          postedAtMs,
          postedDate: formatShortDate(postedAtMs),
          description: "",
          source: "Greenhouse",
          detailUrl: `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${j.id}`
        });
      }
    })
  );

  const himalayasTask = (async () => {
    try {
      const q = encodeURIComponent(keywords || "Product Manager");
      const data = await fetchJsonWithTimeout(`https://himalayas.app/jobs/api/search?q=${q}&country=US`, 7500);
      const jobs: any[] = data?.jobs || [];
      for (const j of jobs) {
        const title = String(j.title || "").trim();
        if (!matchesRoleKeywords(title, keywords)) continue;
        const locRestrictions = Array.isArray(j.locationRestrictions) && j.locationRestrictions.length
          ? `Remote (${j.locationRestrictions.join(", ")})`
          : "Remote";
        if (!matchesRequestedLocations(locRestrictions, selectedLocations)) continue;
        const ts = typeof j.pubDate === "number" ? j.pubDate * 1000 : Date.parse(j.pubDate || "");
        const postedAtMs = Number.isFinite(ts) ? ts : Date.now();
        collected.push({
          jobKey: `him-${j.guid || j.slug || Math.random()}`,
          title,
          company: String(j.companyName || "Unknown"),
          location: locRestrictions,
          url: String(j.applicationLink || j.guid || ""),
          postedAtMs,
          postedDate: formatShortDate(postedAtMs),
          description: stripHtml(j.description || j.excerpt || "").slice(0, 1400),
          source: "Himalayas"
        });
      }
    } catch (err) {
      console.warn("Himalayas fetch skipped:", (err as Error)?.message || err);
    }
  })();

  const jobicyTask = (async () => {
    try {
      const jobicyUrl = isPmSearch
        ? "https://jobicy.com/api/v2/remote-jobs?count=50&tag=product"
        : "https://jobicy.com/api/v2/remote-jobs?count=50";
      const data = await fetchJsonWithTimeout(jobicyUrl, 7500);
      const jobs: any[] = data?.jobs || [];
      for (const j of jobs) {
        const title = String(j.jobTitle || "").trim();
        if (!matchesRoleKeywords(title, keywords)) continue;
        const geo = String(j.jobGeo || "").trim();
        const loc = geo ? `Remote (${geo})` : "Remote";
        if (!matchesRequestedLocations(loc, selectedLocations)) continue;
        const ts = Date.parse(j.pubDate || "");
        const postedAtMs = Number.isFinite(ts) ? ts : Date.now();
        collected.push({
          jobKey: `jobicy-${j.id}`,
          title,
          company: String(j.companyName || "Unknown"),
          location: loc,
          url: String(j.url || ""),
          postedAtMs,
          postedDate: formatShortDate(postedAtMs),
          description: stripHtml(j.jobDescription || j.jobExcerpt || "").slice(0, 1400),
          source: "Jobicy"
        });
      }
    } catch (err) {
      console.warn("Jobicy fetch skipped:", (err as Error)?.message || err);
    }
  })();

  const remoteOkTask = (async () => {
    try {
      const data = await fetchJsonWithTimeout("https://remoteok.com/api", 7500);
      const jobs: any[] = Array.isArray(data) ? data : [];
      for (const j of jobs) {
        if (!j || !j.position) continue;
        const title = String(j.position || "").trim();
        if (!matchesRoleKeywords(title, keywords)) continue;
        const loc = j.location ? `Remote (${j.location})` : "Remote";
        if (!matchesRequestedLocations(loc, selectedLocations)) continue;
        const ts = Date.parse(j.date || "");
        const postedAtMs = Number.isFinite(ts) ? ts : Date.now();
        collected.push({
          jobKey: `rok-${j.id}`,
          title,
          company: String(j.company || "Unknown"),
          location: loc,
          url: String(j.apply_url || j.url || ""),
          postedAtMs,
          postedDate: formatShortDate(postedAtMs),
          description: stripHtml(j.description || "").slice(0, 1400),
          source: "RemoteOK"
        });
      }
    } catch (err) {
      console.warn("RemoteOK fetch skipped:", (err as Error)?.message || err);
    }
  })();

  await Promise.all([greenhouseTask, himalayasTask, jobicyTask, remoteOkTask]);

  // Deduplicate by normalized URL and company|title, excluding hidden jobs
  const seenUrls = new Set<string>();
  const seenKeys = new Set<string>();
  const discardedUrls = new Set<string>(profile.discardedUrls || []);
  const discardedKeys = new Set<string>(profile.discardedKeys || []);

  const unique = collected.filter((job) => {
    if (!job.url || !job.title || !job.company) return false;
    const normUrl = job.url.split("?")[0].toLowerCase();
    const normKey = `${job.company.toLowerCase()}|${job.title.toLowerCase()}`;
    if (discardedUrls.has(job.url) || discardedKeys.has(normKey)) return false;
    if (seenUrls.has(normUrl) || seenKeys.has(normKey)) return false;
    seenUrls.add(normUrl);
    seenKeys.add(normKey);
    return true;
  });

  // Sort by recency window (prefer last 14 days) + title relevance
  const now = Date.now();
  const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const twoWeeksAgo = now - 14 * 24 * 60 * 60 * 1000;
  const fortyFiveDaysAgo = now - 45 * 24 * 60 * 60 * 1000;

  let candidates = unique.filter((j) => j.postedAtMs >= oneWeekAgo);
  if (candidates.length < 8) {
    candidates = unique.filter((j) => j.postedAtMs >= twoWeeksAgo);
  }
  if (candidates.length < 8) {
    candidates = unique.filter((j) => j.postedAtMs >= fortyFiveDaysAgo);
  }
  if (candidates.length === 0) {
    candidates = unique;
  }

  candidates.sort((a, b) => {
    const relDiff = titleRelevanceScore(b.title, profile.searchKeywords) - titleRelevanceScore(a.title, profile.searchKeywords);
    if (Math.abs(relDiff) >= 2) return relDiff;
    return b.postedAtMs - a.postedAtMs;
  });

  // Keep top 12 candidates (avoiding flooding the evaluator), balanced if remote-only
  const shortlisted = candidates.slice(0, wantsRemoteOnly ? 12 : 12);

  // Fetch full job descriptions for Greenhouse listings missing body text
  await Promise.allSettled(
    shortlisted.map(async (job) => {
      if (!job.description && job.detailUrl) {
        try {
          const detail = await fetchJsonWithTimeout(job.detailUrl, 6000);
          job.description = stripHtml(detail?.content || "").slice(0, 1400);
        } catch {
          // Leave description empty if detail fetch times out; title/company/location still valid
        }
      }
    })
  );

  return shortlisted;
}

async function runLiveJobSearchAndMatch(profile: any, idPrefix: string) {
  const listings = await fetchLiveJobs(profile);
  if (listings.length === 0) {
    throw new Error(
      `No live openings were found for "${profile.searchKeywords || "your keywords"}" matching locations (${(profile.locations || []).join(", ") || "any"}) right now. Try broadening your keywords or locations and searching again.`
    );
  }

  const ai = getGeminiClient();
  const todayStr = formatShortDate(Date.now());
  const effectiveMatchingPrompt = String(profile.matchingPrompt || "").trim() || DEFAULT_MATCHING_PROMPT;

  const BATCH_SIZE = 4;
  const batches: RawJobListing[][] = [];
  for (let i = 0; i < listings.length; i += BATCH_SIZE) {
    batches.push(listings.slice(i, i + BATCH_SIZE));
  }

  const evalByKey = new Map<string, any>();

  const batchResults = await Promise.all(
    batches.map(async (batch) => {
      const listingPayload = batch.map((j) => ({
        jobKey: j.jobKey,
        title: j.title,
        company: j.company,
        location: j.location,
        postedDate: j.postedDate,
        source: j.source,
        descriptionExcerpt: (j.description || `${j.title} at ${j.company} (${j.location})`).slice(0, 800)
      }));

      const prompt = `You are a senior career strategist evaluating real, live job postings (current date: ${todayStr}) against a candidate's resume and custom matching instructions.

<matching_instructions>
${effectiveMatchingPrompt}
</matching_instructions>

<candidate_resume>
${profile.resumeText}
</candidate_resume>

<live_job_listings>
${JSON.stringify(listingPayload)}
</live_job_listings>

For EVERY listing in <live_job_listings>, return one concise object with:
- jobKey: EXACT matching jobKey from the input.
- descriptionSummary: 1-2 crisp sentences grounded strictly in descriptionExcerpt (no invented perks).
- matchScore: Integer 0-100 reflecting honest fit against the resume and matching instructions.
- matchingPoints: 2-3 short, specific resume strengths.
- missingPoints: 1-2 honest gaps.
- matchAnalysis: 1-2 sentences of crisp fit analysis.
- recommendations: 2 short, actionable prep tips.

Return ONLY a valid JSON array matching the schema.`;

      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        input: prompt,
        generation_config: { thinking_level: "minimal" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: JOB_EVAL_RESPONSE_SCHEMA
        },
        store: false
      });

      const rawText = (interaction.output_text || "[]").trim();
      const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const evaluations = JSON.parse(cleaned);
      if (!Array.isArray(evaluations)) {
        throw new Error("Unexpected response format from Gemini evaluation.");
      }
      return evaluations;
    })
  );

  for (const evaluations of batchResults) {
    for (const ev of evaluations) {
      if (ev && ev.jobKey) {
        evalByKey.set(String(ev.jobKey), ev);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const merged = listings
    .filter((job) => evalByKey.has(job.jobKey))
    .map((job, idx) => {
      const ev = evalByKey.get(job.jobKey);
      return {
        id: `${idPrefix}-${Date.now()}-${idx}`,
        title: job.title,
        company: job.company,
        location: job.location,
        url: job.url,
        postedDate: job.postedDate,
        descriptionSummary: String(ev.descriptionSummary || ""),
        matchScore: Math.max(0, Math.min(100, Math.round(Number(ev.matchScore) || 0))),
        matchingPoints: Array.isArray(ev.matchingPoints) ? ev.matchingPoints : [],
        missingPoints: Array.isArray(ev.missingPoints) ? ev.missingPoints : [],
        matchAnalysis: String(ev.matchAnalysis || ""),
        recommendations: Array.isArray(ev.recommendations) ? ev.recommendations : [],
        foundAt: nowIso
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  return merged;
}

// POST jobs/search (Search & match)
app.post("/api/jobs/search", async (req, res) => {
  const store = getStore();
  if (!store.profile.resumeText) {
    return res.status(400).json({ error: "Please enter your resume in the profile section before searching." });
  }

  try {
    const enrichedJobs = await runLiveJobSearchAndMatch(store.profile, "job");
    store.jobs = enrichedJobs;
    store.lastSearchTime = new Date().toISOString();
    saveStore(store);

    const activeJobs = filterDiscardedJobs(enrichedJobs, store.profile);
    res.json({ success: true, jobs: activeJobs, lastSearchTime: store.lastSearchTime, fallbackUsed: false });
  } catch (apiError: any) {
    console.error("Live job search failed:", apiError?.message || apiError);
    const { status, message } = formatGeminiError(apiError);
    res.status(status).json({ success: false, error: message });
  }
});

let isDigestRunning = false;

async function executeDigestDispatch(refreshJobs: boolean) {
  if (isDigestRunning) {
    throw Object.assign(new Error("A digest run is already in progress. Please wait a moment."), { status: 409 });
  }
  isDigestRunning = true;
  try {
    const store = getStore();
    const recipient = store.profile.digestEmail || store.profile.email;

    if (!store.profile.resumeText) {
      throw Object.assign(new Error("Please configure a resume first."), { status: 400 });
    }
    if (!recipient) {
      throw Object.assign(new Error("Please configure a destination email address first."), { status: 400 });
    }

    let jobsToDigest = filterDiscardedJobs(store.jobs || [], store.profile);

    if (refreshJobs || jobsToDigest.length === 0) {
      console.log("Fetching fresh live listings for digest...");
      try {
        const allJobs = await runLiveJobSearchAndMatch(store.profile, "job-digest");
        store.jobs = allJobs;
        store.lastSearchTime = new Date().toISOString();
        jobsToDigest = filterDiscardedJobs(allJobs, store.profile);
      } catch (apiError: any) {
        console.error("Digest live job fetch failed:", apiError?.message || apiError);
        const { status, message } = formatGeminiError(apiError);
        throw Object.assign(new Error(message), { status });
      }
    }

    const sortedJobs = [...jobsToDigest].sort((a, b) => b.matchScore - a.matchScore);
    const locationsLabel = (store.profile.locations || []).join(", ") || "Remote";
    const emailResult = await sendDigestEmail(recipient, sortedJobs, store.profile.name, locationsLabel);

    const newLog = {
      id: `digest-${Date.now()}`,
      sentAt: new Date().toISOString(),
      jobsCount: sortedJobs.length,
      recipient,
      status: emailResult.status === "delivered" ? "delivered" : "failed",
      jobs: sortedJobs,
      apiUsed: emailResult.apiUsed || "None",
      logPath: emailResult.logPath || null,
      error: emailResult.error || null
    };

    store.digests.unshift(newLog);
    saveStore(store);

    return { newLog, emailResult };
  } finally {
    isDigestRunning = false;
  }
}

function getMostRecentScheduledTime(freq: string, now: Date): number {
  const scheduled = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    8, 0, 0, 0
  ));

  if (freq === "daily") {
    if (now.getTime() < scheduled.getTime()) {
      scheduled.setUTCDate(scheduled.getUTCDate() - 1);
    }
    return scheduled.getTime();
  }

  if (freq === "weekly") {
    // Shift back to most recent Monday 08:00 UTC
    const day = scheduled.getUTCDay(); // 0 = Sun, 1 = Mon
    const daysSinceMonday = (day + 6) % 7;
    scheduled.setUTCDate(scheduled.getUTCDate() - daysSinceMonday);
    if (now.getTime() < scheduled.getTime()) {
      scheduled.setUTCDate(scheduled.getUTCDate() - 7);
    }
    return scheduled.getTime();
  }

  return 0;
}

function isDigestDue(store: any, now: Date): { due: boolean; reason: string; lastScheduledAt: string | null } {
  const freq = store?.profile?.digestFrequency || "off";
  if (freq === "off") return { due: false, reason: "Digest schedule is paused.", lastScheduledAt: null };
  if (!store?.profile?.resumeText) return { due: false, reason: "No resume configured.", lastScheduledAt: null };

  const mostRecentScheduledMs = getMostRecentScheduledTime(freq, now);
  if (!mostRecentScheduledMs) return { due: false, reason: "Invalid frequency.", lastScheduledAt: null };
  const lastScheduledAt = new Date(mostRecentScheduledMs).toISOString();

  const digests: any[] = store.digests || [];
  const lastDelivered = digests.find((d) => d?.status === "delivered");
  const lastDeliveredMs = lastDelivered?.sentAt ? Date.parse(lastDelivered.sentAt) : 0;

  if (lastDeliveredMs >= mostRecentScheduledMs) {
    return { due: false, reason: `Already delivered for the ${lastScheduledAt} window.`, lastScheduledAt };
  }

  // Throttle automatic retries if the latest attempt failed within the last 60 minutes
  const latest = digests[0];
  if (latest?.status === "failed" && latest?.sentAt) {
    const failedMs = Date.parse(latest.sentAt);
    if (Number.isFinite(failedMs) && now.getTime() - failedMs < 60 * 60 * 1000) {
      return { due: false, reason: "Recent attempt failed; waiting before retrying automatically.", lastScheduledAt };
    }
  }

  return { due: true, reason: `Missed or reached the ${lastScheduledAt} scheduled window.`, lastScheduledAt };
}

function startDigestScheduler() {
  const CHECK_INTERVAL_MS = 15 * 60 * 1000; // check every 15 minutes
  const runCheck = async () => {
    try {
      const store = getStore();
      const check = isDigestDue(store, new Date());
      if (!check.due) return;
      console.log(`[Digest Scheduler] Dispatching ${store.profile.digestFrequency} digest (${check.reason})...`);
      const { newLog } = await executeDigestDispatch(true);
      console.log(`[Digest Scheduler] Completed (${newLog.status}) for ${newLog.recipient} with ${newLog.jobsCount} listings.`);
    } catch (err: any) {
      console.error("[Digest Scheduler] Run failed:", err?.message || err);
    }
  };

  setTimeout(() => {
    runCheck();
  }, 60 * 1000);
  setInterval(runCheck, CHECK_INTERVAL_MS);
}

// External cron wake-up endpoint (safe to ping daily from cron-job.org / GitHub Actions)
app.all("/api/cron/digest", async (req, res) => {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (expectedSecret) {
    const authHeader = String(req.headers.authorization || "");
    const querySecret = String(req.query.secret || "");
    const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : querySecret.trim();
    if (provided !== expectedSecret) {
      return res.status(401).json({ success: false, error: "Unauthorized cron request." });
    }
  }

  try {
    const store = getStore();
    const force = req.query.force === "true";
    const check = isDigestDue(store, new Date());
    if (!force && !check.due) {
      return res.json({ success: true, triggered: false, reason: check.reason, lastScheduledAt: check.lastScheduledAt });
    }

    const { newLog, emailResult } = await executeDigestDispatch(true);
    return res.json({
      success: true,
      triggered: true,
      digest: {
        id: newLog.id,
        sentAt: newLog.sentAt,
        jobsCount: newLog.jobsCount,
        recipient: newLog.recipient,
        status: newLog.status,
        apiUsed: newLog.apiUsed,
        error: newLog.error
      },
      emailResult
    });
  } catch (error: any) {
    const status = error?.status || 500;
    console.error("Cron digest error:", error?.message || error);
    return res.status(status).json({ success: false, error: error?.message || "Failed to execute scheduled digest." });
  }
});

// POST digests/trigger (Trigger digest manually with fresh live listings)
app.post("/api/digests/trigger", async (req, res) => {
  try {
    const { newLog, emailResult } = await executeDigestDispatch(true);
    res.json({
      success: true,
      digest: newLog,
      emailResult
    });
  } catch (error: any) {
    const status = error?.status || 500;
    console.error("Error triggering digest:", error?.message || error);
    res.status(status).json({ success: false, error: error.message || "An error occurred while creating and sending the daily digest." });
  }
});

// Return JSON for any unexpected /api errors instead of HTML
app.use("/api", (err: any, _req: any, res: any, _next: any) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === "LIMIT_FILE_SIZE" ? "Resume file is too large (max 10 MB)." : err.message;
    return res.status(400).json({ success: false, error: msg });
  }
  console.error("Unhandled API error:", err?.message || err);
  res.status(err?.status || 500).json({ success: false, error: err?.message || "Unexpected server error." });
});

// Serve frontend assets
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    startDigestScheduler();
  });
}

startServer();
