export interface UserProfile {
  name: string;
  email: string;
  resumeText: string;
  resumeFileName?: string;
  resumeUploadedAt?: string | null;
  locations: string[];
  digestFrequency: 'daily' | 'weekly' | 'off';
  digestEmail: string;
  searchKeywords: string;
  derivedRoleTitle?: string;
  matchingPrompt?: string;
  discardedUrls?: string[];
  discardedKeys?: string[];
}

export interface JobMatch {
  id: string;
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
  foundAt: string;
}

export interface DigestLog {
  id: string;
  sentAt: string;
  jobsCount: number;
  recipient: string;
  status: 'delivered' | 'failed';
  jobs: JobMatch[];
  apiUsed?: string;
  error?: string | null;
}
