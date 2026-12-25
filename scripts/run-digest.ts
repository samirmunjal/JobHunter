import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import mammoth from "mammoth";
import * as pdfParseNs from "pdf-parse";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const pdfParseMod: any = (pdfParseNs as any)?.default || pdfParseNs;

const DEFAULT_MATCHING_PROMPT =
  "Evaluate each job honestly against the candidate's resume, seniority, core skills, and domain experience. Prioritize roles where the candidate meets most core requirements and clearly highlight any gaps or pivot areas.";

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

interface MatchedJob {
  title: string;
  company: string;
  location: string;
  url: string;
  postedDate: string;
  descriptionSummary: string;
  matchScore: number;
  matchingPoints: string[];
  missingPoints: string[];
  matchAnalysis: string;
  recommendations: string[];
}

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
      if (
        /\bcanada\b|europe\s*only|\bemea\b|\bapac\b|\blatam\b|\bindia\b|\buk\b|\bgermany\b|\bfrance\b|\bsweden\b|\bbrazil\b|\bsingapore\b|\baustralia\b|\bjapan\b|\bpoland\b|\bspain\b|\bireland\b|\bnetherlands\b/i.test(loc) &&
        !/\bus\b|\busa\b|united states|north america|worldwide|anywhere/i.test(loc)
      ) {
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

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<any> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Job-Matcher-Action/1.0" },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.json();
}

async function loadResumeText(ai: GoogleGenAI): Promise<string> {
  const inlineText = (process.env.RESUME_TEXT || "").trim();
  if (inlineText) return inlineText;

  const resumePath = (process.env.RESUME_PATH || "").trim();
  if (!resumePath) {
    throw new Error(
      "Missing resume input. Set either RESUME_TEXT (repository secret) or RESUME_PATH (path to a PDF/DOCX/TXT/MD file in a private repo)."
    );
  }

  const resolved = path.resolve(process.cwd(), resumePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`RESUME_PATH file not found: ${resumePath}`);
  }

  const buffer = fs.readFileSync(resolved);
  const ext = path.extname(resolved).toLowerCase();

  if (ext === ".txt" || ext === ".md") {
    return buffer.toString("utf8").trim();
  }
  if (ext === ".docx") {
    const result = await mammoth.extractRawText({ buffer });
    return (result.value || "").trim();
  }
  if (ext === ".pdf") {
    const PDFParseCtor = pdfParseMod?.PDFParse;
    if (typeof PDFParseCtor === "function") {
      const parser = new PDFParseCtor({ data: new Uint8Array(buffer) });
      try {
        const parsed = await parser.getText();
        const text = String(parsed?.text || "").trim();
        if (text.length >= 20) return text;
      } finally {
        await parser.destroy?.().catch(() => {});
      }
    }
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      input: [
        { type: "document", mime_type: "application/pdf", data: buffer.toString("base64") },
        { type: "text", text: "Extract the full plain text of this resume accurately. Output only the resume text." }
      ],
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    return String(interaction.output_text || "").trim();
  }

  throw new Error(`Unsupported RESUME_PATH extension (${ext}). Use .pdf, .docx, .txt, or .md.`);
}

async function deriveRoleTitleFromResume(ai: GoogleGenAI, resumeText: string): Promise<string> {
  const snippet = resumeText.trim().slice(0, 2500);
  if (!snippet) return "Product Manager";
  try {
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      input: `Extract the single best concise target job title (2-4 words, title case, no quotes, no punctuation, do NOT include the word "Opportunities") that matches this candidate's resume.\n\n<resume>\n${snippet}\n</resume>`,
      generation_config: { thinking_level: "minimal" },
      store: false
    });
    return String(interaction.output_text || "")
      .replace(/["'`\n\r]/g, " ")
      .replace(/\bopportunities\b/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60) || "Product Manager";
  } catch {
    return "Product Manager";
  }
}

async function fetchLiveJobs(keywords: string, selectedLocations: string[]): Promise<RawJobListing[]> {
  const collected: RawJobListing[] = [];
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
      for (const j of data?.jobs || []) {
        const title = String(j.title || "").trim();
        if (!matchesRoleKeywords(title, keywords)) continue;
        const loc = Array.isArray(j.locationRestrictions) && j.locationRestrictions.length
          ? `Remote (${j.locationRestrictions.join(", ")})`
          : "Remote";
        if (!matchesRequestedLocations(loc, selectedLocations)) continue;
        const ts = typeof j.pubDate === "number" ? j.pubDate * 1000 : Date.parse(j.pubDate || "");
        const postedAtMs = Number.isFinite(ts) ? ts : Date.now();
        collected.push({
          jobKey: `him-${j.guid || j.slug || Math.random()}`,
          title,
          company: String(j.companyName || "Unknown"),
          location: loc,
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
      const url = isPmSearch
        ? "https://jobicy.com/api/v2/remote-jobs?count=50&tag=product"
        : "https://jobicy.com/api/v2/remote-jobs?count=50";
      const data = await fetchJsonWithTimeout(url, 7500);
      for (const j of data?.jobs || []) {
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
      for (const j of Array.isArray(data) ? data : []) {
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

  const seenUrls = new Set<string>();
  const seenKeys = new Set<string>();
  const unique = collected.filter((job) => {
    if (!job.url || !job.title || !job.company) return false;
    const normUrl = job.url.split("?")[0].toLowerCase();
    const normKey = `${job.company.toLowerCase()}|${job.title.toLowerCase()}`;
    if (seenUrls.has(normUrl) || seenKeys.has(normKey)) return false;
    seenUrls.add(normUrl);
    seenKeys.add(normKey);
    return true;
  });

  const now = Date.now();
  const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const twoWeeksAgo = now - 14 * 24 * 60 * 60 * 1000;
  const fortyFiveDaysAgo = now - 45 * 24 * 60 * 60 * 1000;

  let candidates = unique.filter((j) => j.postedAtMs >= oneWeekAgo);
  if (candidates.length < 8) candidates = unique.filter((j) => j.postedAtMs >= twoWeeksAgo);
  if (candidates.length < 8) candidates = unique.filter((j) => j.postedAtMs >= fortyFiveDaysAgo);
  if (candidates.length === 0) candidates = unique;

  candidates.sort((a, b) => {
    const relDiff = titleRelevanceScore(b.title, keywords) - titleRelevanceScore(a.title, keywords);
    if (Math.abs(relDiff) >= 2) return relDiff;
    return b.postedAtMs - a.postedAtMs;
  });

  const shortlisted = candidates.slice(0, 12);

  await Promise.allSettled(
    shortlisted.map(async (job) => {
      if (!job.description && job.detailUrl) {
        try {
          const detail = await fetchJsonWithTimeout(job.detailUrl, 6000);
          job.description = stripHtml(detail?.content || "").slice(0, 1400);
        } catch {
          // Leave description empty if detail fetch fails
        }
      }
    })
  );

  return shortlisted;
}

async function scoreJobs(
  ai: GoogleGenAI,
  listings: RawJobListing[],
  resumeText: string,
  matchingPrompt: string
): Promise<MatchedJob[]> {
  const todayStr = formatShortDate(Date.now());
  const BATCH_SIZE = 4;
  const batches: RawJobListing[][] = [];
  for (let i = 0; i < listings.length; i += BATCH_SIZE) {
    batches.push(listings.slice(i, i + BATCH_SIZE));
  }

  const evalByKey = new Map<string, any>();
  const batchResults = await Promise.all(
    batches.map(async (batch) => {
      const payload = batch.map((j) => ({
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
${matchingPrompt}
</matching_instructions>

<candidate_resume>
${resumeText}
</candidate_resume>

<live_job_listings>
${JSON.stringify(payload)}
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
      if (ev && ev.jobKey) evalByKey.set(String(ev.jobKey), ev);
    }
  }

  return listings
    .filter((job) => evalByKey.has(job.jobKey))
    .map((job) => {
      const ev = evalByKey.get(job.jobKey);
      return {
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
        recommendations: Array.isArray(ev.recommendations) ? ev.recommendations : []
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}

async function sendResendEmail(
  resendKey: string,
  to: string,
  jobs: MatchedJob[],
  userName: string,
  locationsLabel: string
) {
  const subject = `Daily Job Matches - ${jobs.length} Opportunities found`;
  const from = (process.env.RESEND_FROM || "Job Matcher <onboarding@resend.dev>").trim();
  const emailHtml = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
      <h2 style="color: #121212; border-bottom: 2px solid #121212; padding-bottom: 10px;">Job Match Daily Digest${userName ? ` for ${userName}` : ""}</h2>
      <p>Here are your top matching opportunities found in ${locationsLabel}:</p>
      ${jobs
        .map(
          (job) => `
        <div style="background: #f9fafb; border-left: 4px solid ${job.matchScore >= 80 ? "#121212" : "#706b65"}; padding: 15px; margin-bottom: 15px; border-radius: 2px;">
          <h3 style="margin-top: 0; color: #111827; margin-bottom: 5px;">
            <a href="${job.url}" target="_blank" style="color: #121212; text-decoration: underline;">${job.title}</a>
          </h3>
          <p style="margin: 0; font-size: 14px; color: #4b5563;"><strong>${job.company}</strong> — ${job.location} | Posted: ${job.postedDate}</p>
          <div style="margin: 10px 0;">
            <span style="background: ${job.matchScore >= 80 ? "#121212" : "#e7e5e4"}; color: ${job.matchScore >= 80 ? "#ffffff" : "#121212"}; padding: 4px 8px; font-weight: bold; font-size: 12px;">
              Match Score: ${job.matchScore}%
            </span>
          </div>
          <p style="font-size: 13px; margin: 8px 0; color: #374151;">${job.descriptionSummary}</p>
          <div style="font-size: 12px; margin-top: 10px;">
            <strong style="color: #121212;">Why you're a match:</strong>
            <ul style="margin: 4px 0; padding-left: 20px;">
              ${(job.matchingPoints || []).slice(0, 3).map((p) => `<li>${p}</li>`).join("")}
            </ul>
          </div>
        </div>`
        )
        .join("")}
      <p style="font-size: 12px; color: #6b7280; text-align: center; border-top: 1px solid #e5e7eb; padding-top: 15px; margin-top: 30px;">
        Sent from Job Matcher via GitHub Actions.
      </p>
    </div>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${resendKey}`
    },
    body: JSON.stringify({ from, to, subject, html: emailHtml }),
    signal: AbortSignal.timeout(15000)
  });

  const rawBody = await response.text();
  if (!response.ok) {
    throw new Error(`Resend returned HTTP ${response.status}: ${rawBody.slice(0, 300)}`);
  }
  console.log("Resend email sent:", rawBody);
}

async function main() {
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!geminiKey) {
    throw new Error("Missing GEMINI_API_KEY secret.");
  }

  const digestEmail = (process.env.DIGEST_EMAIL || "").trim();
  const dryRun = String(process.env.DRY_RUN || "").toLowerCase() === "true";
  const rawResendKey = (process.env.RESEND_API_KEY || "").trim();
  const resendKey = rawResendKey.replace(/^["']+|["']+$/g, "").replace(/^Bearer\s+/i, "").trim();

  if (!dryRun) {
    if (!digestEmail) throw new Error("Missing DIGEST_EMAIL secret.");
    if (!resendKey) throw new Error("Missing RESEND_API_KEY secret.");
  }

  const ai = new GoogleGenAI({
    apiKey: geminiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });

  const resumeText = await loadResumeText(ai);
  if (!resumeText) {
    throw new Error("Resume text is empty.");
  }

  const configuredKeywords = (process.env.SEARCH_KEYWORDS || "").trim();
  const keywords = configuredKeywords || (await deriveRoleTitleFromResume(ai, resumeText));
  const locations = (process.env.TARGET_LOCATIONS || "Remote")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const matchingPrompt = (process.env.MATCHING_PROMPT || "").trim() || DEFAULT_MATCHING_PROMPT;
  const candidateName = (process.env.CANDIDATE_NAME || "").trim();

  console.log(`Searching live listings for "${keywords}" in [${locations.join(", ")}]...`);
  const listings = await fetchLiveJobs(keywords, locations);
  if (listings.length === 0) {
    throw new Error(`No live openings found for "${keywords}" in [${locations.join(", ")}].`);
  }

  console.log(`Scoring ${listings.length} live listings with Gemini...`);
  const matches = await scoreJobs(ai, listings, resumeText, matchingPrompt);

  console.log(`Top matches (${matches.length}):`);
  for (const m of matches) {
    console.log(`- [${m.matchScore}%] ${m.company} | ${m.title} | ${m.location}`);
  }

  if (dryRun) {
    console.log("DRY_RUN=true — skipping email send.");
    return;
  }

  await sendResendEmail(resendKey, digestEmail, matches, candidateName, locations.join(", ") || "Remote");
}

main().catch((err) => {
  console.error("Digest failed:", err?.message || err);
  process.exit(1);
});
