import React, { useState } from "react";
import { JobMatch } from "../types";
import { 
  Briefcase, 
  MapPin, 
  Calendar, 
  ExternalLink, 
  ChevronDown, 
  ChevronUp, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  BookOpen,
  EyeOff
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface JobCardProps {
  job: JobMatch;
  onDiscard?: (job: JobMatch) => void;
  key?: string;
}

export default function JobCard({ job, onDiscard }: JobCardProps) {
  const [isOpen, setIsOpen] = useState(false);

  // High-contrast, minimalist Editorial styles
  const isHighMatch = job.matchScore >= 85;

  return (
    <div 
      className={`bg-[#FDFCFB] border transition-all duration-200 overflow-hidden ${
        isOpen ? "border-[#121212] shadow-[4px_4px_0px_#121212]" : "border-[#121212]/30 hover:border-[#121212] hover:shadow-[2px_2px_0px_#121212]"
      }`}
      id={`job-card-${job.id}`}
    >
      {/* Header section (Always Visible) */}
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer select-none bg-[#FDFCFB]"
      >
        <div className="flex items-start space-x-4">
          <div className="p-2.5 bg-[#121212] text-white flex-shrink-0 mt-1">
            <Briefcase className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-[0.15em] text-[#706B65]">
                {job.company} • {job.location}
              </span>
            </div>
            <h3 className="text-xl md:text-2xl font-serif font-medium tracking-tight text-[#121212] mt-0.5 leading-tight">
              {job.title}
            </h3>
            
            <div className="flex flex-wrap gap-4 mt-3 text-[10px] uppercase font-bold tracking-wider text-slate-500">
              <span className="flex items-center space-x-1">
                <MapPin className="h-3 w-3 text-[#121212]/60" />
                <span>{job.location}</span>
              </span>
              <span className="flex items-center space-x-1">
                <Calendar className="h-3 w-3 text-[#121212]/60" />
                <span>Posted {job.postedDate}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-5 border-t border-[#121212]/10 pt-3 md:border-t-0 md:pt-0">
          {/* Classic Print Score display */}
          <div className="flex items-center space-x-3">
            <div className="text-right hidden sm:block">
              <div className="text-[9px] uppercase tracking-widest font-bold text-slate-400">Match Compatibility</div>
              <div className="text-xs font-mono text-[#706B65] mt-0.5">Scored by Gemini</div>
            </div>
            <div className={`px-4 py-2 text-xl font-serif italic border ${
              isHighMatch ? "bg-[#121212] text-white border-[#121212]" : "bg-[#F5F2EE] text-[#121212] border-[#121212]"
            }`}>
              {job.matchScore}%
            </div>
          </div>

          {onDiscard && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDiscard(job);
              }}
              className="p-1.5 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-colors border border-[#121212]/10 text-[#706B65] flex items-center gap-1"
              title="Hide this job from my feed"
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span className="text-[9px] uppercase font-bold tracking-widest px-0.5">Hide</span>
            </button>
          )}

          <button 
            type="button" 
            className="p-1 hover:bg-[#F5F2EE] transition-colors border border-[#121212]/10"
          >
            {isOpen ? <ChevronUp className="h-4 w-4 text-[#121212]" /> : <ChevronDown className="h-4 w-4 text-[#121212]" />}
          </button>
        </div>
      </div>

      {/* Expanded Analysis Section */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: "auto" }}
            exit={{ height: 0 }}
            transition={{ duration: 0.22, ease: "easeInOut" }}
          >
            <div className="border-t border-[#121212] bg-[#F5F2EE]/50 p-6 space-y-6">
              
              {/* Description Summary */}
              <div className="space-y-1.5">
                <h4 className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#706B65]">Role Summary</h4>
                <p className="text-sm text-[#121212]/90 leading-relaxed font-sans">{job.descriptionSummary}</p>
              </div>

              {/* Matching / Gaps Side-by-Side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Meets Requirements */}
                <div className="bg-[#FDFCFB] p-5 border border-[#121212] space-y-3">
                  <h5 className="text-[10px] uppercase tracking-[0.15em] font-bold text-emerald-800 flex items-center space-x-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Candidate Alignments</span>
                  </h5>
                  <ul className="space-y-2">
                    {job.matchingPoints.map((pt, i) => (
                      <li key={i} className="text-xs text-[#121212]/80 flex items-start space-x-2">
                        <span className="text-[#121212] font-serif font-bold mt-0.5">+</span>
                        <span className="leading-relaxed">{pt}</span>
                      </li>
                    ))}
                    {job.matchingPoints.length === 0 && (
                      <li className="text-xs text-slate-400 italic">No specific alignments extracted.</li>
                    )}
                  </ul>
                </div>

                {/* Requirements Gaps */}
                <div className="bg-[#FDFCFB] p-5 border border-[#121212] space-y-3">
                  <h5 className="text-[10px] uppercase tracking-[0.15em] font-bold text-amber-800 flex items-center space-x-1.5">
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                    <span>Missing Credentials or Gaps</span>
                  </h5>
                  <ul className="space-y-2">
                    {job.missingPoints.map((pt, i) => (
                      <li key={i} className="text-xs text-[#121212]/80 flex items-start space-x-2">
                        <span className="text-amber-700 font-bold mt-0.5">-</span>
                        <span className="leading-relaxed">{pt}</span>
                      </li>
                    ))}
                    {job.missingPoints.length === 0 && (
                      <li className="text-xs text-slate-500 italic">No significant gaps identified. Excellent match!</li>
                    )}
                  </ul>
                </div>

              </div>

              {/* Detailed Fit Analysis */}
              <div className="bg-white border border-[#121212] p-5 space-y-2">
                <h4 className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] flex items-center space-x-1.5">
                  <Sparkles className="h-4 w-4 text-[#121212]" />
                  <span>Editorial Intelligence Summary</span>
                </h4>
                <p className="text-xs text-[#121212]/80 leading-relaxed font-serif italic">
                  "{job.matchAnalysis}"
                </p>
              </div>

              {/* Actionable Recommendations */}
              <div className="space-y-2 bg-[#FDFCFB] border border-[#121212] p-5">
                <h4 className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] flex items-center space-x-1.5 border-b border-[#121212]/10 pb-2">
                  <BookOpen className="h-4 w-4 text-[#121212]" />
                  <span>Interview Preparation & Tailoring Protocol</span>
                </h4>
                <ul className="space-y-2.5 pt-1">
                  {job.recommendations.map((rec, i) => (
                    <li key={i} className="text-xs text-[#121212]/85 flex items-start space-x-2.5">
                      <span className="font-mono text-[10px] font-bold h-5 w-5 border border-[#121212] flex items-center justify-center flex-shrink-0 bg-[#F5F2EE]">
                        0{i + 1}
                      </span>
                      <span className="leading-relaxed">{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Apply Footer Button */}
              <div className="flex items-center justify-end border-t border-[#121212]/10 pt-4">
                <a 
                  href={job.url} 
                  target="_blank" 
                  referrerPolicy="no-referrer"
                  className="px-5 py-3 bg-[#121212] hover:bg-black text-white text-xs font-bold uppercase tracking-[0.2em] transition-all flex items-center space-x-2 shadow-xs"
                >
                  <span>Apply on Source</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
