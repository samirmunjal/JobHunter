import React, { useState } from "react";
import {
  BookOpen,
  KeyRound,
  UserCheck,
  Search,
  Mail,
  Clock,
  Copy,
  Check,
  ArrowRight,
  ShieldAlert
} from "lucide-react";

interface SetupGuideProps {
  onNavigate: (tab: "matches" | "profile" | "digest") => void;
}

export default function SetupGuide({ onNavigate }: SetupGuideProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const cronEndpoint =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/cron/digest`
      : "https://<your-app-url>/api/cron/digest";

  const handleCopyCronUrl = async () => {
    try {
      await navigator.clipboard.writeText(cronEndpoint);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div className="space-y-6" id="setup-guide-section">
      {/* Intro Header */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-8 space-y-4">
        <div className="flex items-center space-x-3 border-b border-[#121212]/10 pb-4">
          <div className="p-2 bg-[#121212] text-white">
            <BookOpen className="h-4.5 w-4.5" />
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-[0.25em] font-bold text-[#706B65] block">
              User Manual
            </span>
            <h2 className="text-2xl font-serif font-medium text-[#121212]">
              Setup &amp; Quick Start Guide
            </h2>
          </div>
        </div>
        <p className="text-xs text-[#706B65] font-serif italic leading-relaxed">
          Follow these steps to configure your own copy with your resume, email, target roles, and server-side API keys.
        </p>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => onNavigate("profile")}
            className="px-4 py-2.5 bg-[#121212] hover:bg-black text-white text-[10px] font-bold uppercase tracking-[0.2em] inline-flex items-center space-x-2 transition-all"
          >
            <span>Open Profile Settings</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate("digest")}
            className="px-4 py-2.5 border border-[#121212] bg-[#F5F2EE] hover:bg-[#121212] hover:text-white text-[#121212] text-[10px] font-bold uppercase tracking-[0.2em] inline-flex items-center space-x-2 transition-all"
          >
            <span>Open Digest Settings</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Step 1 */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-6 space-y-3">
        <div className="flex items-center space-x-2.5">
          <span className="text-[10px] font-mono font-bold bg-[#121212] text-white px-2 py-0.5">01</span>
          <ShieldAlert className="h-4 w-4 text-[#121212]" />
          <h3 className="text-xs uppercase tracking-[0.18em] font-bold text-[#121212]">
            Make your own private copy
          </h3>
        </div>
        <p className="text-xs text-[#121212]/85 leading-relaxed font-sans">
          This app is designed as a single-user tool without multi-user accounts or login. Your profile, resume, matches, and digest history are saved locally on the server in <span className="font-mono text-[11px] bg-[#F5F2EE] px-1 border border-[#121212]/15">data/store.json</span>. Anyone using it should remix or deploy their own private copy before entering personal details.
        </p>
      </div>

      {/* Step 2 */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-6 space-y-4">
        <div className="flex items-center space-x-2.5">
          <span className="text-[10px] font-mono font-bold bg-[#121212] text-white px-2 py-0.5">02</span>
          <KeyRound className="h-4 w-4 text-[#121212]" />
          <h3 className="text-xs uppercase tracking-[0.18em] font-bold text-[#121212]">
            Configure server API keys in Secrets
          </h3>
        </div>
        <p className="text-xs text-[#121212]/85 leading-relaxed font-sans">
          Add these keys in your project&apos;s <strong>Secrets</strong> panel (or server environment variables if self-hosting). Never paste API keys into web forms. Restart or redeploy after adding or changing secrets.
        </p>
        <div className="space-y-3 border-t border-[#121212]/10 pt-3">
          <div className="bg-[#F5F2EE]/70 border border-[#121212]/20 p-4 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#121212]">GEMINI_API_KEY</span>
              <span className="text-[9px] uppercase tracking-widest bg-[#121212] text-white px-1.5 py-0.5 font-bold">Required</span>
            </div>
            <p className="text-xs text-[#706B65] font-serif italic">
              Used to auto-derive your target role title from your resume and score live job listings. In Google AI Studio, the default Gemini key works automatically; for self-hosting, generate one in Google AI Studio.
            </p>
          </div>

          <div className="bg-[#F5F2EE]/70 border border-[#121212]/20 p-4 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#121212]">RESEND_API_KEY</span>
              <span className="text-[9px] uppercase tracking-widest border border-[#121212] text-[#121212] px-1.5 py-0.5 font-bold">For Email Delivery</span>
            </div>
            <p className="text-xs text-[#706B65] font-serif italic">
              Create an API key with <strong>Sending access</strong> at <span className="font-mono not-italic text-[11px] text-[#121212]">resend.com/api-keys</span> (starts with <span className="font-mono not-italic text-[11px] text-[#121212]">re_</span>). If omitted, digests are simulated locally as HTML previews on disk instead of sent. With Resend&apos;s default <span className="font-mono not-italic text-[11px] text-[#121212]">onboarding@resend.dev</span> sender, emails only deliver to the email address tied to your Resend account unless you verify a custom domain in Resend and update the <span className="font-mono not-italic text-[11px] text-[#121212]">from</span> address in <span className="font-mono not-italic text-[11px] text-[#121212]">server.ts</span>.
            </p>
          </div>

          <div className="bg-[#F5F2EE]/70 border border-[#121212]/20 p-4 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#121212]">CRON_SECRET</span>
              <span className="text-[9px] uppercase tracking-widest border border-[#121212]/40 text-[#706B65] px-1.5 py-0.5 font-bold">Optional</span>
            </div>
            <p className="text-xs text-[#706B65] font-serif italic">
              Any random secret string used to restrict access to <span className="font-mono not-italic text-[11px] text-[#121212]">/api/cron/digest</span> when triggered by an external scheduler.
            </p>
          </div>
        </div>
      </div>

      {/* Step 3 */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-6 space-y-3">
        <div className="flex items-center space-x-2.5">
          <span className="text-[10px] font-mono font-bold bg-[#121212] text-white px-2 py-0.5">03</span>
          <UserCheck className="h-4 w-4 text-[#121212]" />
          <h3 className="text-xs uppercase tracking-[0.18em] font-bold text-[#121212]">
            Fill out your Profile Settings
          </h3>
        </div>
        <ol className="list-decimal pl-5 space-y-1.5 text-xs text-[#121212]/85 leading-relaxed font-sans">
          <li>Enter your <strong>Full Name</strong> and <strong>Notification Email</strong>.</li>
          <li>Select preset <strong>Target Locations</strong> (<span className="font-mono text-[11px]">Remote</span>, <span className="font-mono text-[11px]">SF Bay Area</span>, <span className="font-mono text-[11px]">Utah</span>) or add custom cities/countries.</li>
          <li>Upload your resume document (<span className="font-mono text-[11px]">PDF</span>, <span className="font-mono text-[11px]">DOCX</span>, <span className="font-mono text-[11px]">TXT</span>, or <span className="font-mono text-[11px]">MD</span>, up to 10 MB).</li>
          <li><em>Optional:</em> Enter <strong>Search Keywords</strong> — or leave it blank so Gemini derives your target role directly from your resume and updates the page headline automatically.</li>
          <li><em>Optional:</em> Edit the <strong>Matching Prompt</strong> to steer how Gemini prioritizes, scores, and critiques listings. Use <strong>Reset Default</strong> anytime to restore the baseline rubric.</li>
          <li>Click <strong>Save Profile</strong>. Your digest destination email auto-fills from your notification email on first save.</li>
        </ol>
      </div>

      {/* Step 4 */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-6 space-y-3">
        <div className="flex items-center space-x-2.5">
          <span className="text-[10px] font-mono font-bold bg-[#121212] text-white px-2 py-0.5">04</span>
          <Search className="h-4 w-4 text-[#121212]" />
          <h3 className="text-xs uppercase tracking-[0.18em] font-bold text-[#121212]">
            Run a live job scan
          </h3>
        </div>
        <p className="text-xs text-[#121212]/85 leading-relaxed font-sans">
          Switch to <strong>Role Opportunities</strong> and click <strong>Match Jobs Now</strong>. The backend fetches live listings from Greenhouse ATS feeds, Himalayas, Jobicy, and RemoteOK, filters by your keywords and locations, and scores them against your resume and custom prompt. Use the hide button on any card to exclude it from future scans and digests.
        </p>
      </div>

      {/* Step 5 */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-6 space-y-3">
        <div className="flex items-center space-x-2.5">
          <span className="text-[10px] font-mono font-bold bg-[#121212] text-white px-2 py-0.5">05</span>
          <Mail className="h-4 w-4 text-[#121212]" />
          <h3 className="text-xs uppercase tracking-[0.18em] font-bold text-[#121212]">
            Configure &amp; test email digests
          </h3>
        </div>
        <p className="text-xs text-[#121212]/85 leading-relaxed font-sans">
          Open <strong>Intelligence Digest</strong>, confirm your <strong>Destination Inbox</strong>, select <strong>Daily Edition</strong> (8:00 AM UTC / midnight PT), <strong>Weekly Dispatch</strong> (Mondays 8:00 AM UTC), or <strong>Subscription Paused</strong>, and click <strong>Save Schedule</strong>. Click <strong>Send Fresh Digest Now</strong> to send a live test email immediately, then inspect delivery status and click <strong>Preview HTML</strong> in the ledger below.
        </p>
      </div>

      {/* Step 6 */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-6 space-y-4">
        <div className="flex items-center space-x-2.5">
          <span className="text-[10px] font-mono font-bold bg-[#121212] text-white px-2 py-0.5">06</span>
          <Clock className="h-4 w-4 text-[#121212]" />
          <h3 className="text-xs uppercase tracking-[0.18em] font-bold text-[#121212]">
            Keep daily automated emails on time
          </h3>
        </div>
        <p className="text-xs text-[#121212]/85 leading-relaxed font-sans">
          Hosted preview and cloud apps sleep when idle, so the built-in timer catches up only when the app wakes up. For guaranteed delivery at <strong>08:00 UTC</strong> every day, point a free external scheduler (such as <strong>cron-job.org</strong> or a scheduled <strong>GitHub Action</strong>) to send a daily <span className="font-mono text-[11px]">GET</span> or <span className="font-mono text-[11px]">POST</span> request to:
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <code className="flex-1 bg-[#F5F2EE] border border-[#121212]/25 px-3 py-2 text-[11px] font-mono text-[#121212] break-all">
            {cronEndpoint}
          </code>
          <button
            type="button"
            onClick={handleCopyCronUrl}
            className="px-4 py-2 border border-[#121212] bg-[#FDFCFB] hover:bg-[#121212] hover:text-white text-[10px] font-bold uppercase tracking-wider transition-all inline-flex items-center justify-center space-x-1.5 whitespace-nowrap"
          >
            {copiedUrl ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy URL</span>
              </>
            )}
          </button>
        </div>
        <p className="text-[11px] text-[#706B65] font-serif italic">
          If you set <span className="font-mono not-italic text-[10px] text-[#121212]">CRON_SECRET</span>, include header <span className="font-mono not-italic text-[10px] text-[#121212]">Authorization: Bearer &lt;CRON_SECRET&gt;</span> (or query <span className="font-mono not-italic text-[10px] text-[#121212]">?secret=&lt;CRON_SECRET&gt;</span>). The endpoint is idempotent and will not double-send for the same 08:00 UTC window.
        </p>
      </div>
    </div>
  );
}
