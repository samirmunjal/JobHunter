import React, { useEffect, useState } from "react";
import { UserProfile, DigestLog } from "../types";
import { 
  Mail, 
  Clock, 
  Send, 
  History, 
  AlertCircle, 
  CheckCircle, 
  Eye, 
  Sparkles,
  RefreshCw,
  X
} from "lucide-react";
import { motion } from "motion/react";

interface DigestSettingsProps {
  profile: UserProfile;
  onUpdateProfile: (updated: UserProfile) => Promise<void>;
  logs: DigestLog[];
  onTriggerDigest: () => Promise<void>;
  isTriggering: boolean;
}

export default function DigestSettings({ 
  profile, 
  onUpdateProfile, 
  logs, 
  onTriggerDigest, 
  isTriggering 
}: DigestSettingsProps) {
  const [digestEmail, setDigestEmail] = useState(profile.digestEmail || profile.email);
  const [frequency, setFrequency] = useState(profile.digestFrequency || "off");
  const [selectedPreviewLog, setSelectedPreviewLog] = useState<DigestLog | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  useEffect(() => {
    setDigestEmail(profile.digestEmail || profile.email || "");
    setFrequency(profile.digestFrequency || "off");
  }, [profile.digestEmail, profile.email, profile.digestFrequency]);

  const frequencies = [
    { id: "daily", label: "Daily Edition", desc: "Delivered every morning at 8:00 AM UTC" },
    { id: "weekly", label: "Weekly Dispatch", desc: "Delivered every Monday morning" },
    { id: "off", label: "Subscription Paused", desc: "No automated issues will be dispatched" }
  ];

  const handleSaveSettings = async () => {
    try {
      await onUpdateProfile({
        ...profile,
        digestEmail,
        digestFrequency: frequency as 'daily' | 'weekly' | 'off'
      });
      showNotification('success', 'Digest publication settings revised successfully.');
    } catch (err) {
      showNotification('error', 'Failed to record changes.');
    }
  };

  const handleManualTrigger = async () => {
    try {
      await onTriggerDigest();
      showNotification('success', `Fresh listings fetched and digest processed for ${digestEmail}. View the ledger below for details.`);
    } catch (err: any) {
      showNotification('error', err.message || 'Error occurred during digest send.');
    }
  };

  const showNotification = (type: 'success' | 'error', text: string) => {
    setNotification({ type, text });
    setTimeout(() => setNotification(null), 5000);
  };

  return (
    <div className="space-y-6" id="digest-settings-section">
      {/* Configuration Box */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-8 space-y-6">
        <div className="flex items-center space-x-3 border-b border-[#121212]/10 pb-4">
          <div className="p-2 bg-[#121212] text-white">
            <Mail className="h-4.5 w-4.5" />
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-[0.25em] font-bold text-[#706B65] block">Subscription Settings</span>
            <h2 className="text-xl font-serif font-medium text-[#121212]">Digest Publication preferences</h2>
          </div>
        </div>

        {/* Form Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 space-y-2">
            <label className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] block">Destination Inbox</label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-[#121212]/50">
                <Mail className="h-4 w-4" />
              </span>
              <input
                type="email"
                value={digestEmail}
                onChange={(e) => setDigestEmail(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-xs font-mono rounded-none border border-[#121212] focus:outline-none focus:bg-[#F5F2EE] transition-all bg-[#FDFCFB]"
                placeholder="you@example.com"
                required
              />
            </div>
            <p className="text-[10px] text-slate-500 italic">Configure to route daily market telemetry to any secondary coordinates.</p>
          </div>

          <div className="space-y-2 flex flex-col justify-end">
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={handleSaveSettings}
              className="w-full px-5 py-3 bg-[#121212] hover:bg-black text-white text-xs font-bold uppercase tracking-[0.2em] transition-all border border-[#121212]"
            >
              <span>Save Schedule</span>
            </motion.button>
          </div>
        </div>

        {/* Notification alerts */}
        {notification && (
          <div className={`p-4 rounded-none border text-xs font-serif italic ${
            notification.type === 'success' 
              ? 'bg-[#FDFCFB] border-emerald-800 text-emerald-800' 
              : 'bg-[#FDFCFB] border-rose-800 text-rose-800'
          }`}>
            <div className="flex items-start space-x-2">
              {notification.type === 'success' ? (
                <CheckCircle className="h-4.5 w-4.5 text-emerald-700 flex-shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-4.5 w-4.5 text-rose-700 flex-shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed font-medium">"{notification.text}"</span>
            </div>
          </div>
        )}

        {/* Frequency selector buttons */}
        <div className="space-y-3">
          <label className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#121212] block">Dispatch Frequency</label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {frequencies.map((freq) => {
              const active = frequency === freq.id;
              return (
                <button
                  key={freq.id}
                  type="button"
                  onClick={() => setFrequency(freq.id)}
                  className={`p-5 rounded-none border text-left transition-all ${
                    active 
                      ? "border-[#121212] bg-[#F5F2EE] shadow-[3px_3px_0px_#121212]" 
                      : "border-[#121212]/20 hover:border-[#121212]/50 hover:bg-[#F5F2EE]/30"
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <Clock className={`h-4 w-4 ${active ? "text-[#121212]" : "text-slate-400"}`} />
                    <span className="text-xs uppercase tracking-widest font-bold text-[#121212]">{freq.label}</span>
                  </div>
                  <p className="text-[11px] text-[#706B65] mt-1.5 font-serif italic">{freq.desc}</p>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#706B65] font-serif italic pt-1">
            Automated checks run at 08:00 UTC (midnight PT) while the server is awake and catch up automatically on wake. Because hosted preview/cloud apps sleep when idle, ping <span className="font-mono not-italic text-[10px] text-[#121212]">/api/cron/digest</span> daily from an external scheduler (such as cron-job.org or GitHub Actions) to guarantee on-time delivery.
          </p>
        </div>
      </div>

      {/* Manual Instant Trigger Card */}
      <div className="bg-[#121212] text-white p-8 relative overflow-hidden">
        <div className="absolute right-0 top-0 opacity-5 pointer-events-none transform translate-x-10 -translate-y-6">
          <Sparkles className="h-48 w-48 text-white" />
        </div>
        
        <div className="max-w-xl space-y-4 relative z-10">
          <span className="bg-white/10 border border-white/20 text-white px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.25em] inline-flex items-center space-x-1">
            <Sparkles className="h-3 w-3" />
            <span>Live Job Board Engine</span>
          </span>
          <h3 className="text-3xl font-serif italic tracking-tight">On-Demand Intel dispatch</h3>
          <p className="text-xs text-slate-300 leading-relaxed font-sans">
            Need current coordinates immediately? Trigger an instantaneous search. The engine fetches live roles for {profile.searchKeywords || "your keywords"} across {profile.locations.join(", ") || "all locations"}, matches them to your resume with Gemini, generates a report, and emails your digest.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={handleManualTrigger}
              disabled={isTriggering}
              className="px-5 py-3 bg-white hover:bg-[#F5F2EE] text-[#121212] font-bold text-xs uppercase tracking-[0.2em] transition-all flex items-center space-x-2 disabled:bg-white/30 disabled:text-white/40"
            >
              {isTriggering ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin mr-1" />
                  <span>Fetching & Sending...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Send Fresh Digest Now</span>
                </>
              )}
            </motion.button>
          </div>
        </div>

        {isTriggering && (
          <div className="mt-5 p-5 bg-white/5 border border-white/10 space-y-2">
            <div className="flex items-center space-x-2 text-xs font-mono text-[#FDFCFB]">
              <span className="h-2 w-2 bg-emerald-400 animate-ping"></span>
              <span className="uppercase tracking-widest text-[9px] font-bold">Live Scan Active</span>
            </div>
            <p className="text-[11px] text-slate-300 italic font-serif leading-relaxed">
              "Fetching live roles for {profile.searchKeywords || "your keywords"} across {profile.locations.join(", ") || "all locations"} and evaluating fit with Gemini..."
            </p>
          </div>
        )}
      </div>

      {/* History log */}
      <div className="bg-[#FDFCFB] border border-[#121212] p-8 space-y-4">
        <div className="flex items-center space-x-2 border-b border-[#121212]/10 pb-4">
          <History className="h-4.5 w-4.5 text-[#121212]" />
          <h3 className="text-xs uppercase tracking-[0.2em] font-bold text-[#121212]">Dispatch & Generation Ledger</h3>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-[#706B65] border border-dashed border-[#121212]/30 bg-[#F5F2EE]/50 font-serif italic text-xs">
            <p>The dispatch history log is currently vacant.</p>
            <p className="text-[10px] mt-1 uppercase tracking-widest font-bold font-sans not-italic">Trigger a manual search to issue the first ledger entry.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-sans">
              <thead>
                <tr className="border-b border-[#121212] text-[#706B65] font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-3">Date Generated</th>
                  <th className="py-3 px-3">Recipient Coordinates</th>
                  <th className="py-3 px-3">Volume Extracted</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#121212]/10">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F5F2EE]/40 text-[#121212]">
                    <td className="py-3.5 px-3 font-mono text-[10px] text-[#706B65]">
                      {new Date(log.sentAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-3 font-medium">{log.recipient}</td>
                    <td className="py-3.5 px-3 font-serif italic text-[13px]">{log.jobsCount} Matches Found</td>
                    <td className="py-3.5 px-3">
                      <span className={`px-2 py-0.5 text-[9px] uppercase tracking-widest font-bold border ${
                        log.status === 'delivered' 
                          ? 'bg-[#121212] text-white border-[#121212]' 
                          : 'bg-transparent text-rose-700 border-rose-600'
                      }`}>
                        {log.status === 'delivered' ? `Sent${log.apiUsed ? ` (${log.apiUsed})` : ''}` : 'Failed'}
                      </span>
                      {log.error && (
                        <p className="text-[10px] text-rose-700 mt-1 max-w-[200px] leading-snug">{log.error}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedPreviewLog(log)}
                        className="px-2.5 py-1.5 hover:bg-[#121212] hover:text-white border border-[#121212] text-[10px] font-bold uppercase tracking-wider transition-all inline-flex items-center space-x-1"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Preview HTML</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* HTML Preview Modal */}
      {selectedPreviewLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#121212]/70 backdrop-blur-xs p-4">
          <div className="bg-[#FDFCFB] border border-[#121212] shadow-2xl max-w-2xl w-full flex flex-col max-h-[85vh] rounded-none">
            <div className="p-5 border-b border-[#121212] flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#706B65] block">Telemetry Preview</span>
                <h4 className="text-lg font-serif font-medium text-[#121212]">Digest Email Preview</h4>
                <p className="text-[10px] font-mono text-[#706B65]">Recipient: {selectedPreviewLog.recipient} | {selectedPreviewLog.jobsCount} matches</p>
              </div>
              <button 
                type="button" 
                onClick={() => setSelectedPreviewLog(null)}
                className="p-1 hover:bg-[#F5F2EE] border border-[#121212]/10"
              >
                <X className="h-5 w-5 text-[#121212]" />
              </button>
            </div>
            
            {/* Scrollable Email Body Preview */}
            <div className="p-6 bg-[#F5F2EE] overflow-y-auto flex-1">
              <div className="bg-white p-8 max-w-[600px] mx-auto border border-[#121212]">
                <h2 style={{ color: '#121212', borderBottom: '2px solid #121212', paddingBottom: '10px', fontSize: '20px', fontFamily: 'Georgia, serif', fontStyle: 'italic', marginTop: 0 }}>
                  Job Match Daily Digest{profile.name ? ` for ${profile.name}` : ""}
                </h2>
                <p style={{ fontSize: '13px', color: '#121212', fontFamily: 'Georgia, serif', lineHeight: '1.5' }}>Here are your top matching opportunities found for {profile.locations.join(", ") || "all locations"}:</p>
                
                {selectedPreviewLog.jobs.map((job, i) => (
                  <div key={i} style={{ background: '#FDFCFB', borderLeft: `3px solid #121212`, borderTop: '1px solid #121212', borderRight: '1px solid #121212', borderBottom: '1px solid #121212', padding: '15px', marginBottom: '15px' }}>
                    <h3 style={{ margin: 0, fontSize: '16px', fontFamily: 'Georgia, serif' }}>
                      <a href={job.url} target="_blank" style={{ color: '#121212', textDecoration: 'underline' }}>{job.title}</a>
                    </h3>
                    <p style={{ margin: '4px 0', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 'bold', color: '#706B65' }}>{job.company} — {job.location} | Posted: {job.postedDate}</p>
                    <div style={{ margin: '8px 0' }}>
                      <span style={{ background: '#121212', color: '#white', padding: '3px 8px', fontWeight: 'bold', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                        {job.matchScore}% COMPATIBLE
                      </span>
                    </div>
                    <p style={{ fontSize: '12px', margin: '8px 0', color: '#121212', lineHeight: '1.4' }}>{job.descriptionSummary}</p>
                    
                    <div style={{ fontSize: '11px', marginTop: '8px' }}>
                      <strong style={{ color: '#121212', textTransform: 'uppercase', fontSize: '9px', letterSpacing: '0.1em' }}>Candidate Alignments:</strong>
                      <ul style={{ margin: '2px 0', paddingLeft: '15px', listStyleType: 'square' }}>
                        {job.matchingPoints.slice(0, 2).map((p, idx) => <li key={idx} style={{ marginTop: '2px' }}>{p}</li>)}
                      </ul>
                    </div>
                  </div>
                ))}
                
                <p style={{ fontSize: '10px', color: '#706B65', textTransform: 'uppercase', letterSpacing: '0.1em', textAlign: 'center', borderTop: '1px solid #121212', paddingTop: '15px', marginTop: '20px', marginBottom: 0 }}>
                  Issued by PM Job Matcher publication desk.<br/>
                  To terminate automatic deliveries, access preferences in the live client.
                </p>
              </div>
            </div>
            
            <div className="p-4 border-t border-[#121212] flex justify-end bg-[#FDFCFB]">
              <button
                type="button"
                onClick={() => setSelectedPreviewLog(null)}
                className="px-5 py-2.5 bg-[#121212] hover:bg-black text-white text-xs font-bold uppercase tracking-[0.2em]"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
