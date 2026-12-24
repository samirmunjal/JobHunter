import React, { useEffect, useState } from "react";
import { UserProfile, JobMatch, DigestLog } from "./types";
import ProfileForm from "./components/ProfileForm";
import JobCard from "./components/JobCard";
import DigestSettings from "./components/DigestSettings";
import SetupGuide from "./components/SetupGuide";
import { 
  Briefcase, 
  Settings, 
  Mail, 
  Sparkles, 
  RefreshCw, 
  Search, 
  TrendingUp, 
  MapPin, 
  Clock, 
  AlertCircle,
  FileText,
  BookOpen
} from "lucide-react";
import { motion } from "motion/react";

export default function App() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [jobs, setJobs] = useState<JobMatch[]>([]);
  const [digests, setDigests] = useState<DigestLog[]>([]);
  const [activeTab, setActiveTab] = useState<"matches" | "profile" | "digest" | "guide">("matches");
  const [isSearching, setIsSearching] = useState(false);
  const [isTriggeringDigest, setIsTriggeringDigest] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSearchTime, setLastSearchTime] = useState<string | null>(null);

  const parseApiResponse = async (res: Response) => {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      const hint =
        res.status === 504 || res.status === 502 || res.status === 503
          ? `The request timed out or the server restarted (HTTP ${res.status}). Please try again.`
          : `Unexpected server response (HTTP ${res.status}).`;
      throw new Error(hint);
    }
  };

  // Fetch initial store data on mount
  const fetchData = async () => {
    try {
      const profileRes = await fetch("/api/profile");
      const profileData = await profileRes.json();
      setProfile(profileData);
      if (!profileData?.resumeText) {
        setActiveTab("profile");
      }

      const jobsRes = await fetch("/api/jobs");
      const jobsData = await jobsRes.json();
      setJobs(jobsData);

      const digestsRes = await fetch("/api/digests");
      const digestsData = await digestsRes.json();
      setDigests(digestsData);
    } catch (err) {
      console.error("Failed to load data from backend server:", err);
      setError("Unable to connect to the backend database. Make sure the server is fully running.");
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSaveProfile = async (updated: UserProfile) => {
    setIsSavingProfile(true);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      const data = await parseApiResponse(res);
      if (data.success) {
        setProfile(data.profile);
      } else {
        throw new Error(data.error || "Failed to update profile.");
      }
    } catch (err: any) {
      setError(err.message || "An error occurred while saving your profile.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSearchJobs = async () => {
    setIsSearching(true);
    setError(null);
    try {
      const res = await fetch("/api/jobs/search", {
        method: "POST",
      });
      const data = await parseApiResponse(res);
      if (data.success) {
        setJobs(data.jobs);
        setLastSearchTime(data.lastSearchTime);
      } else {
        throw new Error(data.error || "Search query failed.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to search and match jobs.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleTriggerDigest = async () => {
    setIsTriggeringDigest(true);
    setError(null);
    try {
      const res = await fetch("/api/digests/trigger", {
        method: "POST",
      });
      const data = await parseApiResponse(res);
      if (data.success) {
        await fetchData();
        if (data.emailResult?.status === "failed") {
          const msg = data.emailResult.error || "Email delivery failed.";
          setError(msg);
          throw new Error(msg);
        }
      } else {
        throw new Error(data.error || "Failed to generate email digest.");
      }
    } catch (err: any) {
      setError(err.message || "An error occurred during digest generation.");
      throw err;
    } finally {
      setIsTriggeringDigest(false);
    }
  };

  const handleDiscardJob = async (job: JobMatch) => {
    setError(null);
    try {
      const res = await fetch("/api/jobs/discard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: job.url,
          company: job.company,
          title: job.title
        }),
      });
      const data = await parseApiResponse(res);
      if (data.success) {
        setJobs(data.jobs);
        if (data.profile) {
          setProfile(data.profile);
        }
      } else {
        throw new Error(data.error || "Failed to hide opportunity.");
      }
    } catch (err: any) {
      setError(err.message || "An error occurred while hiding the opportunity.");
    }
  };

  if (!profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FDFCFB] p-6">
        <div className="text-center space-y-4 border border-[#121212] p-10 bg-[#FDFCFB] shadow-[4px_4px_0px_#121212] max-w-sm">
          <RefreshCw className="h-7 w-7 text-[#121212] animate-spin mx-auto" />
          <p className="text-[10px] uppercase tracking-[0.25em] font-bold text-[#121212] font-mono">Initializing Match Engine...</p>
          <p className="text-xs text-[#706B65] font-serif italic">Loading live publication index</p>
        </div>
      </div>
    );
  }

  // Calculate metrics
  const avgMatchScore = jobs.length > 0 
    ? Math.round(jobs.reduce((acc, job) => acc + job.matchScore, 0) / jobs.length) 
    : 0;

  const topMatchesCount = jobs.filter(j => j.matchScore >= 80).length;

  return (
    <div className="min-h-screen bg-[#FDFCFB] pb-16 font-sans text-[#121212] selection:bg-[#121212] selection:text-white">
      {/* Decorative Top Double Borders common in newspaper prints */}
      <div className="border-t-[12px] border-[#121212] w-full"></div>

      {/* Top Notification Bar if Key is Missing */}
      {error && (
        <div className="bg-[#FDFCFB] border-b border-[#121212] text-rose-800 px-6 py-4 text-xs font-serif italic flex items-center justify-center space-x-2">
          <AlertCircle className="h-4 w-4 text-rose-700 flex-shrink-0" />
          <span>"{error}"</span>
        </div>
      )}

      {/* Main Header in Print Style */}
      <header className="border-b border-[#121212] bg-[#FDFCFB]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center space-x-2">
              <span className="text-[10px] uppercase tracking-[0.25em] font-bold text-[#706B65]">Market Intelligence</span>
              <span className="text-[9px] uppercase tracking-widest bg-[#121212] text-white px-1.5 py-0.5 font-bold">LIVE TELEMETRY</span>
            </div>
            <h1 className="text-4xl md:text-5xl font-serif italic font-medium tracking-tight text-[#121212]">
              {(() => {
                const raw = (profile.searchKeywords || profile.derivedRoleTitle || "").trim();
                if (!raw) return "Tailored Job Opportunities";
                const base = raw.replace(/\s+(opportunities|roles|jobs)$/i, "").trim();
                return base ? `${base} Opportunities` : "Tailored Job Opportunities";
              })()}
            </h1>
            <p className="text-xs text-[#706B65] font-serif italic">
              Live ATS & remote job board index evaluated against your resume by Gemini
            </p>
          </div>

          <div className="flex flex-col md:items-end space-y-3">
            <div className="text-left md:text-right">
              <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#706B65] block mb-1">Target Filters</span>
              <p className="text-xs font-bold uppercase tracking-wider text-[#121212]">
                {profile.locations.join(" • ") || "No locations selected"}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <motion.button
                whileTap={{ scale: 0.98 }}
                onClick={handleSearchJobs}
                disabled={isSearching}
                className="px-5 py-3 bg-[#121212] hover:bg-black text-white text-xs font-bold uppercase tracking-[0.2em] transition-all flex items-center space-x-2 border border-[#121212] shadow-xs"
              >
                {isSearching ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin mr-1" />
                    <span>Searching Web...</span>
                  </>
                ) : (
                  <>
                    <Search className="h-3.5 w-3.5" />
                    <span>Match Jobs Now</span>
                  </>
                )}
              </motion.button>
            </div>
          </div>
        </div>
      </header>

      {/* Decorative Thin Line */}
      <div className="max-w-6xl mx-auto px-6 mt-1">
        <div className="h-[1px] bg-[#121212]/10 w-full"></div>
      </div>

      <main className="max-w-6xl mx-auto px-6 mt-8 space-y-8">
        
        {/* Analytics & Metrics Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4" id="metrics-panel">
          
          <div className="bg-[#FDFCFB] p-5 border border-[#121212] shadow-[2px_2px_0px_#121212] flex items-center space-x-4">
            <div className="p-2 bg-[#F5F2EE] border border-[#121212]/20 text-[#121212]">
              <TrendingUp className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-[0.15em] font-bold text-[#706B65]">Average Compatibility</div>
              <div className="text-2xl font-serif italic font-semibold text-[#121212] mt-0.5">
                {jobs.length > 0 ? `${avgMatchScore}%` : "—"}
              </div>
            </div>
          </div>

          <div className="bg-[#FDFCFB] p-5 border border-[#121212] shadow-[2px_2px_0px_#121212] flex items-center space-x-4">
            <div className="p-2 bg-[#F5F2EE] border border-[#121212]/20 text-[#121212]">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-[0.15em] font-bold text-[#706B65]">Top Index Volume</div>
              <div className="text-2xl font-serif italic font-semibold text-[#121212] mt-0.5">
                {jobs.length > 0 ? `${topMatchesCount} Issues` : "—"}
              </div>
            </div>
          </div>

          <div className="bg-[#FDFCFB] p-5 border border-[#121212] shadow-[2px_2px_0px_#121212] flex items-center space-x-4">
            <div className="p-2 bg-[#F5F2EE] border border-[#121212]/20 text-[#121212]">
              <MapPin className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-[0.15em] font-bold text-[#706B65]">Locations Logged</div>
              <div className="text-xs font-mono font-semibold text-[#121212] mt-1.5 truncate max-w-[150px]">
                {profile.locations.join(", ")}
              </div>
            </div>
          </div>

          <div className="bg-[#FDFCFB] p-5 border border-[#121212] shadow-[2px_2px_0px_#121212] flex items-center space-x-4">
            <div className="p-2 bg-[#F5F2EE] border border-[#121212]/20 text-[#121212]">
              <Clock className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-[9px] uppercase tracking-[0.15em] font-bold text-[#706B65]">Digest Schedule</div>
              <div className="text-xs font-mono font-semibold text-[#121212] mt-1.5 uppercase tracking-wide">
                {profile.digestFrequency === 'off' ? 'Subscription Paused' : `${profile.digestFrequency}`}
              </div>
            </div>
          </div>

        </section>

        {/* Tab System & Primary Section */}
        <div className="flex flex-col md:flex-row gap-8">
          
          {/* Navigation Tab Panel */}
          <aside className="w-full md:w-56 flex-shrink-0">
            <div className="bg-[#F5F2EE] border border-[#121212] p-4 space-y-1">
              <span className="text-[9px] uppercase tracking-[0.25em] font-bold text-[#706B65] block px-3.5 pb-2 border-b border-[#121212]/10 mb-2">Section Directory</span>
              
              <button
                type="button"
                onClick={() => setActiveTab("matches")}
                className={`w-full px-3.5 py-3 text-xs uppercase tracking-[0.15em] font-bold flex items-center space-x-3 transition-all ${
                  activeTab === "matches"
                    ? "bg-[#121212] text-white"
                    : "text-[#121212]/75 hover:bg-[#121212]/5 hover:text-[#121212]"
                }`}
              >
                <Briefcase className="h-4 w-4" />
                <span className="flex-1 text-left">Matches ({jobs.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("profile")}
                className={`w-full px-3.5 py-3 text-xs uppercase tracking-[0.15em] font-bold flex items-center space-x-3 transition-all ${
                  activeTab === "profile"
                    ? "bg-[#121212] text-white"
                    : "text-[#121212]/75 hover:bg-[#121212]/5 hover:text-[#121212]"
                }`}
              >
                <FileText className="h-4 w-4" />
                <span className="flex-1 text-left">Resume Desk</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("digest")}
                className={`w-full px-3.5 py-3 text-xs uppercase tracking-[0.15em] font-bold flex items-center space-x-3 transition-all ${
                  activeTab === "digest"
                    ? "bg-[#121212] text-white"
                    : "text-[#121212]/75 hover:bg-[#121212]/5 hover:text-[#121212]"
                }`}
              >
                <Mail className="h-4 w-4" />
                <span className="flex-1 text-left">Intelligence Digest</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("guide")}
                className={`w-full px-3.5 py-3 text-xs uppercase tracking-[0.15em] font-bold flex items-center space-x-3 transition-all ${
                  activeTab === "guide"
                    ? "bg-[#121212] text-white"
                    : "text-[#121212]/75 hover:bg-[#121212]/5 hover:text-[#121212]"
                }`}
              >
                <BookOpen className="h-4 w-4" />
                <span className="flex-1 text-left">Setup &amp; Guide</span>
              </button>
            </div>
            
            {/* Editorial Footer Note */}
            <div className="mt-4 p-4 text-[10px] text-[#706B65] border-t border-[#121212]/20 font-serif italic leading-relaxed">
              * Live ATS and remote job board feeds evaluated against your resume with Gemini.
            </div>
          </aside>

          {/* Primary View Panel */}
          <div className="flex-1 min-w-0">
            
            {/* MATCHES VIEW */}
            {activeTab === "matches" && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-[#121212] pb-3 gap-2">
                  <div>
                    <h2 className="text-xl font-serif font-medium text-[#121212]">Matched opportunities</h2>
                    <p className="text-xs text-[#706B65] italic font-serif">Curated role listings evaluated against your qualifications</p>
                  </div>
                  {lastSearchTime && (
                    <span className="text-[10px] text-[#706B65] font-mono uppercase tracking-wider bg-[#F5F2EE] px-2 py-1 border border-[#121212]/10">
                      Report Issue Time: {new Date(lastSearchTime).toLocaleTimeString()}
                    </span>
                  )}
                </div>

                {isSearching ? (
                  <div className="bg-[#FDFCFB] border border-[#121212] p-16 text-center space-y-4">
                    <RefreshCw className="h-8 w-8 text-[#121212] animate-spin mx-auto" />
                    <div className="space-y-2 max-w-md mx-auto">
                      <h4 className="text-xs uppercase tracking-[0.2em] font-bold text-[#121212]">Scanning Live Job Boards</h4>
                      <p className="text-xs text-[#706B65] leading-relaxed font-serif italic">
                        "Fetching real openings from Greenhouse ATS feeds, Himalayas, Jobicy, and RemoteOK for {profile.searchKeywords || "your keywords"} ({profile.locations.join(", ") || "all locations"}), then scoring each against your resume with Gemini."
                      </p>
                    </div>
                  </div>
                ) : jobs.length === 0 ? (
                  <div className="bg-[#FDFCFB] border border-[#121212] p-16 text-center space-y-6">
                    <div className="p-4 bg-[#F5F2EE] border border-[#121212]/20 text-[#121212] w-16 h-16 flex items-center justify-center mx-auto">
                      <Search className="h-6 w-6" />
                    </div>
                    <div className="space-y-2 max-w-sm mx-auto">
                      <h3 className="text-sm uppercase tracking-widest font-bold text-[#121212]">No current issues listed</h3>
                      <p className="text-xs text-[#706B65] leading-relaxed font-serif italic">
                        {profile.resumeText
                          ? `Resume profile is ready${profile.name ? ` for ${profile.name}` : ""}. Run a live scan to compile matching roles.`
                          : "Add your name, email, and resume in Profile Settings before running your first live scan."}
                      </p>
                    </div>
                    {profile.resumeText ? (
                      <button
                        type="button"
                        onClick={handleSearchJobs}
                        className="px-6 py-3 bg-[#121212] hover:bg-black text-white text-xs font-bold uppercase tracking-[0.2em] shadow-xs inline-flex items-center space-x-2"
                      >
                        <Search className="h-3.5 w-3.5" />
                        <span>Execute First Scan</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab("profile")}
                        className="px-6 py-3 bg-[#121212] hover:bg-black text-white text-xs font-bold uppercase tracking-[0.2em] shadow-xs inline-flex items-center space-x-2"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        <span>Configure Profile</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-6">
                    {jobs.map((job) => (
                      <JobCard key={job.id} job={job} onDiscard={handleDiscardJob} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* PROFILE VIEW */}
            {activeTab === "profile" && (
              <ProfileForm 
                profile={profile} 
                onSave={handleSaveProfile}
                onProfileUpdated={setProfile}
                isSaving={isSavingProfile} 
              />
            )}

            {/* DAILY DIGEST VIEW */}
            {activeTab === "digest" && (
              <DigestSettings 
                profile={profile}
                onUpdateProfile={handleSaveProfile}
                logs={digests}
                onTriggerDigest={handleTriggerDigest}
                isTriggering={isTriggeringDigest}
              />
            )}

            {/* SETUP & GUIDE VIEW */}
            {activeTab === "guide" && (
              <SetupGuide onNavigate={setActiveTab} />
            )}

          </div>

        </div>

      </main>

      {/* Editorial Page Bottom Footer */}
      <footer className="max-w-6xl mx-auto px-6 mt-16 pt-6 border-t border-[#121212] flex flex-col sm:flex-row justify-between items-center text-[10px] font-bold uppercase tracking-[0.15em] text-[#706B65] gap-4">
        <span>
          {profile.name || profile.email
            ? `Report prepared for ${profile.name || "Candidate"}${profile.email ? `: ${profile.email}` : ""}`
            : "Configure your profile & resume to begin"}
        </span>
        <span>PM Intelligence Dispatch</span>
      </footer>
    </div>
  );
}
