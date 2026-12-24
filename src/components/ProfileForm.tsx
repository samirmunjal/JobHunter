import React, { useEffect, useRef, useState } from "react";
import { UserProfile } from "../types";
import {
  User,
  Mail,
  MapPin,
  Sparkles,
  FileText,
  Check,
  Search,
  Plus,
  X,
  RotateCcw,
  Upload,
  RefreshCw,
  Trash2,
  Eye,
  AlertCircle
} from "lucide-react";
import { motion } from "motion/react";

const DEFAULT_MATCHING_PROMPT =
  "Evaluate each job honestly against the candidate's resume, seniority, core skills, and domain experience. Prioritize roles where the candidate meets most core requirements and clearly highlight any gaps or pivot areas.";

interface ProfileFormProps {
  profile: UserProfile;
  onSave: (updated: UserProfile) => Promise<void>;
  onProfileUpdated: (updated: UserProfile) => void;
  isSaving: boolean;
}

export default function ProfileForm({ profile, onSave, onProfileUpdated, isSaving }: ProfileFormProps) {
  const [formData, setFormData] = useState<UserProfile>({
    ...profile,
    matchingPrompt: profile.matchingPrompt || DEFAULT_MATCHING_PROMPT
  });
  const [customLocation, setCustomLocation] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const presetLocations = ["Remote", "SF Bay Area", "Utah"];

  useEffect(() => {
    setFormData({
      ...profile,
      matchingPrompt: profile.matchingPrompt || DEFAULT_MATCHING_PROMPT
    });
  }, [profile]);

  const handleLocationToggle = (loc: string) => {
    const updatedLocations = formData.locations.includes(loc)
      ? formData.locations.filter((l) => l !== loc)
      : [...formData.locations, loc];
    setFormData({ ...formData, locations: updatedLocations });
  };

  const handleAddCustomLocation = () => {
    const trimmed = customLocation.trim();
    if (!trimmed) return;
    if (!formData.locations.some((l) => l.toLowerCase() === trimmed.toLowerCase())) {
      setFormData({ ...formData, locations: [...formData.locations, trimmed] });
    }
    setCustomLocation("");
  };

  const customSelectedLocations = formData.locations.filter(
    (loc) => !presetLocations.includes(loc)
  );

  const handleUploadFile = async (file: File) => {
    setUploadError(null);
    const allowed = [".pdf", ".docx", ".txt", ".md"];
    const lowerName = file.name.toLowerCase();
    if (!allowed.some((ext) => lowerName.endsWith(ext))) {
      setUploadError("Unsupported file type. Please upload a PDF, DOCX, TXT, or MD document.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("File is too large (max 10 MB).");
      return;
    }

    setIsUploading(true);
    try {
      const body = new FormData();
      body.append("resume", file);
      const res = await fetch("/api/profile/resume", {
        method: "POST",
        body
      });
      const text = await res.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`Unexpected server response (HTTP ${res.status}).`);
      }
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to process resume document.");
      }
      setFormData((prev) => ({
        ...prev,
        resumeText: data.profile.resumeText,
        resumeFileName: data.profile.resumeFileName,
        resumeUploadedAt: data.profile.resumeUploadedAt,
        derivedRoleTitle: data.profile.derivedRoleTitle,
        searchKeywords: data.profile.searchKeywords
      }));
      onProfileUpdated(data.profile);
    } catch (err: any) {
      setUploadError(err?.message || "Failed to upload resume document.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveResume = async () => {
    setUploadError(null);
    setIsUploading(true);
    try {
      const res = await fetch("/api/profile/resume", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to remove resume.");
      }
      setFormData((prev) => ({
        ...prev,
        resumeText: "",
        resumeFileName: "",
        resumeUploadedAt: null,
        derivedRoleTitle: "",
        searchKeywords: data.profile.searchKeywords
      }));
      setShowPreview(false);
      onProfileUpdated(data.profile);
    } catch (err: any) {
      setUploadError(err?.message || "Failed to remove resume.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      ...formData,
      digestEmail: formData.digestEmail || formData.email,
      matchingPrompt: (formData.matchingPrompt || "").trim() || DEFAULT_MATCHING_PROMPT
    });
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6" id="profile-form">
      <div className="bg-[#FDFCFB] border border-[#121212] p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-[#121212]/20 pb-6 gap-4">
          <div className="space-y-1">
            <span className="text-[10px] uppercase tracking-[0.25em] font-bold text-[#706B65] block">Account Metadata</span>
            <h2 className="text-2xl font-serif font-medium text-[#121212]">Your Candidate Profile</h2>
            <p className="text-xs text-[#706B65] italic font-serif">Configure search keywords, locations, matching instructions, and upload your resume</p>
          </div>
          
          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={isSaving}
            className="px-6 py-3 bg-[#121212] hover:bg-black text-white text-xs font-bold uppercase tracking-[0.2em] transition-all flex items-center justify-center space-x-2 disabled:bg-[#121212]/40"
          >
            {isSaving ? (
              <span>Persisting...</span>
            ) : saveSuccess ? (
              <span className="flex items-center text-emerald-400">
                <Check className="h-3.5 w-3.5 mr-1" /> Profile Saved
              </span>
            ) : (
              <span>Save Profile</span>
            )}
          </motion.button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] block">Full Name</label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#121212]/50">
                <User className="h-4 w-4" />
              </span>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full pl-9 pr-4 py-2.5 text-xs font-mono rounded-none border border-[#121212] focus:outline-none focus:bg-[#F5F2EE] transition-all bg-[#FDFCFB]"
                placeholder="e.g. Jordan Rivera"
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] block">Notification Email</label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#121212]/50">
                <Mail className="h-4 w-4" />
              </span>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full pl-9 pr-4 py-2.5 text-xs font-mono rounded-none border border-[#121212] focus:outline-none focus:bg-[#F5F2EE] transition-all bg-[#FDFCFB]"
                placeholder="e.g. you@example.com"
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] block">Search Keywords</label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#121212]/50">
                <Search className="h-4 w-4" />
              </span>
              <input
                type="text"
                value={formData.searchKeywords}
                onChange={(e) => setFormData({ ...formData, searchKeywords: e.target.value })}
                className="w-full pl-9 pr-4 py-2.5 text-xs font-mono rounded-none border border-[#121212] focus:outline-none focus:bg-[#F5F2EE] transition-all bg-[#FDFCFB]"
                placeholder="Leave blank to auto-derive from resume, or enter a role"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] block">Target Locations</label>
            <div className="flex flex-wrap gap-2">
              {presetLocations.map((loc) => {
                const selected = formData.locations.includes(loc);
                return (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => handleLocationToggle(loc)}
                    className={`px-3.5 py-2 text-[10px] uppercase font-bold tracking-wider transition-all flex items-center space-x-1 border ${
                      selected
                        ? "bg-[#121212] border-[#121212] text-white"
                        : "bg-[#F5F2EE] border-[#121212]/20 text-[#121212] hover:bg-[#F5F2EE]/80"
                    }`}
                  >
                    <MapPin className="h-3 w-3" />
                    <span>{loc}</span>
                  </button>
                );
              })}
              {customSelectedLocations.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => handleLocationToggle(loc)}
                  className="px-3.5 py-2 text-[10px] uppercase font-bold tracking-wider transition-all flex items-center space-x-1 border bg-[#121212] border-[#121212] text-white"
                  title="Click to remove location"
                >
                  <MapPin className="h-3 w-3" />
                  <span>{loc}</span>
                  <X className="h-3 w-3 ml-1" />
                </button>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={customLocation}
                onChange={(e) => setCustomLocation(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustomLocation();
                  }
                }}
                className="flex-1 px-3 py-1.5 text-xs font-mono rounded-none border border-[#121212]/40 focus:border-[#121212] focus:outline-none bg-[#FDFCFB]"
                placeholder="Add custom city or country (e.g. New York, Austin)"
              />
              <button
                type="button"
                onClick={handleAddCustomLocation}
                className="px-3 py-1.5 border border-[#121212] bg-[#F5F2EE] hover:bg-[#121212] hover:text-white text-[10px] font-bold uppercase tracking-wider transition-all inline-flex items-center space-x-1"
              >
                <Plus className="h-3 w-3" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] flex items-center space-x-1">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Matching Prompt (Custom Evaluation Instructions)</span>
            </label>
            <button
              type="button"
              onClick={() => setFormData({ ...formData, matchingPrompt: DEFAULT_MATCHING_PROMPT })}
              className="text-[9px] uppercase tracking-widest text-[#706B65] hover:text-[#121212] font-bold flex items-center space-x-1"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Default</span>
            </button>
          </div>
          <textarea
            value={formData.matchingPrompt || ""}
            onChange={(e) => setFormData({ ...formData, matchingPrompt: e.target.value })}
            rows={4}
            className="w-full p-4 text-xs font-mono rounded-none border border-[#121212] focus:outline-none focus:bg-[#F5F2EE]/30 transition-all bg-[#FDFCFB] resize-y leading-relaxed"
            placeholder="Tell Gemini how to prioritize, score, and filter roles for you (e.g., focus on consumer AI startups, prefer IC roles, avoid enterprise IT)..."
          />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] flex items-center space-x-1">
              <FileText className="h-4 w-4" />
              <span>Resume Document (PDF, DOCX, TXT, MD)</span>
            </label>
            <span className="text-[9px] uppercase tracking-widest bg-[#F5F2EE] border border-[#121212]/20 text-[#121212] px-2 py-0.5 font-bold flex items-center">
              <Sparkles className="h-3 w-3 mr-1" /> Gemini Evaluation Engine
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUploadFile(file);
            }}
          />

          {formData.resumeText ? (
            <div className="border border-[#121212] bg-[#F5F2EE]/50 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start space-x-3 min-w-0">
                  <div className="p-2.5 bg-[#121212] text-white flex-shrink-0">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-mono font-bold text-[#121212] truncate">
                      {formData.resumeFileName || "Uploaded Resume"}
                    </p>
                    <p className="text-[11px] text-[#706B65] font-serif italic mt-0.5">
                      {formData.resumeUploadedAt
                        ? `Uploaded ${new Date(formData.resumeUploadedAt).toLocaleString()} • ${formData.resumeText.length.toLocaleString()} characters extracted`
                        : `${formData.resumeText.length.toLocaleString()} characters ready`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPreview((p) => !p)}
                    className="px-3 py-2 border border-[#121212]/40 hover:border-[#121212] bg-[#FDFCFB] text-[10px] font-bold uppercase tracking-wider inline-flex items-center space-x-1.5 transition-all"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{showPreview ? "Hide Text" : "Preview"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-2 border border-[#121212] bg-[#FDFCFB] hover:bg-[#121212] hover:text-white text-[10px] font-bold uppercase tracking-wider inline-flex items-center space-x-1.5 transition-all disabled:opacity-50"
                  >
                    {isUploading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                    <span>{isUploading ? "Processing..." : "Replace"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={handleRemoveResume}
                    className="px-3 py-2 border border-rose-700/40 hover:border-rose-700 text-rose-800 hover:bg-rose-50 bg-[#FDFCFB] text-[10px] font-bold uppercase tracking-wider inline-flex items-center space-x-1.5 transition-all disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>

              {showPreview && (
                <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words p-4 bg-[#FDFCFB] border border-[#121212]/20 text-[11px] font-mono text-[#121212] leading-relaxed">
                  {formData.resumeText}
                </pre>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleUploadFile(file);
              }}
              className={`w-full border border-dashed p-10 text-center transition-all flex flex-col items-center justify-center space-y-3 ${
                isDragging
                  ? "border-[#121212] bg-[#F5F2EE]"
                  : "border-[#121212]/50 hover:border-[#121212] bg-[#F5F2EE]/30 hover:bg-[#F5F2EE]/70"
              } disabled:opacity-60`}
            >
              <div className="p-3 bg-[#121212] text-white">
                {isUploading ? (
                  <RefreshCw className="h-5 w-5 animate-spin" />
                ) : (
                  <Upload className="h-5 w-5" />
                )}
              </div>
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-[0.18em] font-bold text-[#121212]">
                  {isUploading ? "Extracting text from resume..." : "Drop your resume here or click to upload"}
                </p>
                <p className="text-[11px] text-[#706B65] font-serif italic">
                  Accepts PDF, DOCX, TXT, or MD up to 10 MB
                </p>
              </div>
            </button>
          )}

          {uploadError && (
            <div className="flex items-start space-x-2 border border-rose-700 bg-rose-50/50 px-3.5 py-2.5 text-xs text-rose-800 font-serif italic">
              <AlertCircle className="h-4 w-4 text-rose-700 flex-shrink-0 mt-0.5" />
              <span>{uploadError}</span>
            </div>
          )}
        </div>

        <p className="text-[11px] text-[#706B65] font-serif italic border-t border-[#121212]/10 pt-4">
          Running your own copy? Add <span className="font-mono not-italic text-[10px] text-[#121212]">GEMINI_API_KEY</span> (required for matching) and <span className="font-mono not-italic text-[10px] text-[#121212]">RESEND_API_KEY</span> (for email delivery) in your project&apos;s Secrets panel—never paste API keys into browser forms.
        </p>
      </div>
    </form>
  );
}
