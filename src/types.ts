export type UserRole = 'worker' | 'employer';

export type JobCategory =
  | 'इलेक्ट्रीशियन'
  | 'प्लंबर'
  | 'डिलीवरी'
  | 'दुकान हेल्पर'
  | 'लोडर'
  | 'ड्राइवर'
  | 'सफाई / पेंटिंग';

export const JOB_CATEGORIES: JobCategory[] = [
  'इलेक्ट्रीशियन',
  'प्लंबर',
  'डिलीवरी',
  'दुकान हेल्पर',
  'लोडर',
  'ड्राइवर',
  'सफाई / पेंटिंग',
];

export const SMALL_TOWN_SUGGESTIONS = [
  'पूर्णिया, बिहार',
  'लाइन बाज़ार, पूर्णिया',
  'दरभंगा, बिहार',
  'सतना, मध्य प्रदेश',
  'सीतापुर, उत्तर प्रदेश',
  'सीकर, राजस्थान',
  'हज़ारीबाग, झारखंड',
];

export const REPORT_REASONS = [
  'नकली काम / फ़र्ज़ी पोस्ट',
  'गलत या अधूरी जानकारी',
  'पैसे की धोखाधड़ी / एडवांस मांगना',
  'गलत व्यवहार / स्पैम नंबर',
] as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  city: string;
  primarySkill: string;
  phone?: string;
  completedJobsCount?: number;
  idVerified?: boolean;
  idDocType?: string;
  ratingAverage?: number;
  ratingCount?: number;
  portfolioPhotos?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobListing {
  id: string;
  employerId: string;
  employerName: string;
  employerVerified: boolean;
  employerRating?: number;
  employerCompletedJobs?: number;
  title: string;
  category: string;
  cityArea: string;
  latitude?: number;
  longitude?: number;
  distanceKm: number;
  payRupees: number;
  payUnit: 'दिन' | 'घंटा' | 'काम';
  estimatedHours: number;
  description?: string;
  shopPhotoUrl?: string;
  isUrgent: boolean;
  status: 'open' | 'filled' | 'closed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobContact {
  jobId: string;
  employerId: string;
  employerPhone: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  employerId: string;
  workerId: string;
  workerName: string;
  workerSkill: string;
  workerCity: string;
  workerPhone: string;
  workerIdVerified?: boolean;
  workerRating?: number;
  workerPhotoUrl?: string;
  status:
    | 'applied'
    | 'shortlisted'
    | 'accepted'
    | 'in_progress'
    | 'completed'
    | 'hired'
    | 'rejected';
  startOtp?: string;
  endOtp?: string;
  ratingGiven?: number;
  reviewComment?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SafetyReport {
  id: string;
  reporterId: string;
  targetType: 'job' | 'profile';
  targetId: string;
  targetTitle: string;
  reportedUserId?: string;
  reason: string;
  details?: string;
  status: 'submitted';
  createdAt?: unknown;
}

export const ADMIN_EMAIL = 'punitadevi164@gmail.com';

export interface MonetizationSettings {
  isPaidMode: boolean;
  updatedBy?: string;
  updatedAt?: unknown;
}

export type EmployerPlanType = 'none' | 'boost_49' | 'unlimited_99';

export type AppTab = 'jobs' | 'post' | 'profile';
