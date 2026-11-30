/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  BadgeCheck,
  Briefcase,
  Camera,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Share2,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  isPopupBlockedOrUnsupportedError,
  shouldPreferRedirectLogin,
  testConnection,
} from './firebase';
import {
  acceptApplicationWithOtps,
  applyForJob,
  clearAllTestDatabaseData,
  createJobListing,
  createOrUpdateUserProfile,
  deleteUserAccountAndData,
  ensureDefaultMonetizationSettings,
  fetchJobContactsMap,
  isVerifiedAdminUser,
  rejectApplication,
  setMonetizationPaidMode,
  submitJobRatingReview,
  submitSafetyReport,
  subscribeEmployerApplications,
  subscribeEmployerJobs,
  subscribeMonetizationSettings,
  subscribeOpenJobs,
  subscribeUserProfile,
  subscribeWorkerApplications,
  syncCompletedJobsCount,
  updateJobStatus,
  updateUserPortfolioPhotos,
  verifyEndOtpAndCompleteJob,
  verifyStartOtpAndStartJob,
} from './services/firestoreService';
import {
  getCurrentPhoneGps,
  PURNIA_FALLBACK_GPS,
  type GpsCoordinates,
} from './utils/locationUtils';
import type {
  AppTab,
  JobApplication,
  JobListing,
  UserProfile,
  UserRole,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingScreen } from './components/OnboardingScreen';
import { WorkerHomeScreen } from './components/WorkerHomeScreen';
import { EmployerScreen } from './components/EmployerScreen';
import { ProfileAndHistoryScreen } from './components/ProfileAndHistoryScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrivacyAndAccountModal } from './components/PrivacyAndAccountModal';
import { GoogleLoginModal } from './components/GoogleLoginModal';
import { ReportModal, type ReportTargetInfo } from './components/ReportModal';

const VIEW_ONLY_GUEST_PROFILE: UserProfile = {
  uid: 'guest_view_only',
  displayName: 'अतिथि',
  role: 'worker',
  city: 'पूर्णिया, बिहार',
  primarySkill: 'सभी काम',
  completedJobsCount: 0,
  idVerified: false,
  portfolioPhotos: [],
};

function clearLegacyLocalCache(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem('kaammitra_local_state_v1');
    }
  } catch {
    // Ignore storage errors
  }
}

function KaamMitraAppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Guest browsing is strictly View-Only (live open jobs read from Cloud Firestore; zero local writes)
  const [viewOnlyMode, setViewOnlyMode] = useState(false);
  const [loginModal, setLoginModal] = useState<{
    open: boolean;
    reasonHindi?: string;
  }>({ open: false });

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [complianceModal, setComplianceModal] = useState<{
    open: boolean;
    section: 'privacy' | 'account';
  }>({ open: false, section: 'privacy' });
  const [reportTarget, setReportTarget] = useState<ReportTargetInfo | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('jobs');
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [jobContacts, setJobContacts] = useState<Record<string, string>>({});
  const [jobsLoading, setJobsLoading] = useState(true);
  const [employerJobs, setEmployerJobs] = useState<JobListing[]>([]);
  const [workerApps, setWorkerApps] = useState<JobApplication[]>([]);
  const [employerApps, setEmployerApps] = useState<JobApplication[]>([]);
  const [isPaidMode, setIsPaidMode] = useState<boolean>(false);

  const [phoneGps, setPhoneGps] = useState<GpsCoordinates>(PURNIA_FALLBACK_GPS);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const initialTabSetRef = useRef(false);

  const refreshPhoneGps = useCallback(async (): Promise<GpsCoordinates> => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const coords = await getCurrentPhoneGps();
      setPhoneGps(coords);
      return coords;
    } catch {
      setPhoneGps(PURNIA_FALLBACK_GPS);
      return PURNIA_FALLBACK_GPS;
    } finally {
      setGpsLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const authFallbackTimer = window.setTimeout(() => {
      if (mounted) {
        setAuthReady(true);
        setProfileLoaded(true);
        setJobsLoading(false);
      }
    }, 1500);

    void testConnection().then((ok) => {
      if (!ok && mounted) {
        setAuthError(
          'इंटरनेट या Cloud Firestore कनेक्शन धीमा है। कृपया नेटवर्क जांचकर Google से लॉगिन करें।'
        );
      }
    });

    // Complete any pending signInWithRedirect flow cleanly on mobile browsers / WebView
    void getRedirectResult(auth)
      .then((result) => {
        if (!mounted || !result?.user) return;
        setFirebaseUser(result.user);
        setViewOnlyMode(false);
        setLoginModal({ open: false });
        setAuthError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'auth/no-auth-event' || code === 'auth/missing-or-invalid-nonce') {
          return;
        }
        setAuthError(
          err instanceof Error
            ? `Google लॉगिन पूरा नहीं हो सका (${err.message})। कृपया दोबारा प्रयास करें।`
            : 'Google लॉगिन पूरा नहीं हो सका। कृपया दोबारा प्रयास करें।'
        );
      });

    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        if (!mounted) return;
        window.clearTimeout(authFallbackTimer);
        setFirebaseUser(user);
        setAuthReady(true);
        if (!user) {
          setProfile(null);
          setProfileLoaded(true);
          setJobContacts({});
          setEmployerJobs([]);
          setWorkerApps([]);
          setEmployerApps([]);
          initialTabSetRef.current = false;
        } else {
          setViewOnlyMode(false);
          setLoginModal({ open: false });
          setAuthError(null);
        }
      },
      () => {
        if (!mounted) return;
        window.clearTimeout(authFallbackTimer);
        setAuthReady(true);
        setProfileLoaded(true);
        setJobsLoading(false);
      }
    );

    return () => {
      mounted = false;
      window.clearTimeout(authFallbackTimer);
      unsub();
    };
  }, []);

  // Subscribe to live open jobs from Cloud Firestore (works for both signed-in users & View-Only guests)
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser && !viewOnlyMode) return;

    setJobsLoading(true);
    const unsubJobs = subscribeOpenJobs(
      (list) => {
        setJobs(list);
        setJobsLoading(false);
      },
      () => {
        setJobsLoading(false);
      }
    );

    return () => {
      unsubJobs();
    };
  }, [authReady, firebaseUser, viewOnlyMode]);

  // Fetch isolated employer phone numbers ONLY when signed in
  useEffect(() => {
    if (!firebaseUser || jobs.length === 0) {
      if (!firebaseUser) setJobContacts({});
      return;
    }
    let active = true;
    void fetchJobContactsMap(jobs.map((j) => j.id))
      .then((map) => {
        if (active) setJobContacts(map);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [firebaseUser, jobs]);

  // Subscribe to private user profile, applications, and employer jobs when signed in
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    setProfileLoaded(false);

    const profileFallbackTimer = window.setTimeout(() => {
      setProfileLoaded(true);
    }, 3000);

    const handleListenerError = () => {
      window.clearTimeout(profileFallbackTimer);
      setProfileLoaded(true);
    };

    const unsubProfile = subscribeUserProfile(
      firebaseUser.uid,
      (p) => {
        window.clearTimeout(profileFallbackTimer);
        setProfile(p);
        setProfileLoaded(true);
        if (p && !initialTabSetRef.current) {
          initialTabSetRef.current = true;
          setActiveTab(p.role === 'employer' ? 'post' : 'jobs');
        }
      },
      handleListenerError
    );

    const unsubEmpJobs = subscribeEmployerJobs(
      firebaseUser.uid,
      (list) => {
        setEmployerJobs(list);
      },
      handleListenerError
    );

    const unsubWorkerApps = subscribeWorkerApplications(
      firebaseUser.uid,
      (list) => {
        setWorkerApps(list);
      },
      handleListenerError
    );

    const unsubEmpApps = subscribeEmployerApplications(
      firebaseUser.uid,
      (list) => {
        setEmployerApps(list);
      },
      handleListenerError
    );

    return () => {
      window.clearTimeout(profileFallbackTimer);
      unsubProfile();
      unsubEmpJobs();
      unsubWorkerApps();
      unsubEmpApps();
    };
  }, [authReady, firebaseUser]);

  const isSignedIn = Boolean(firebaseUser);
  const isAdmin = isVerifiedAdminUser(firebaseUser);
  const activeProfile: UserProfile | null = isSignedIn
    ? profile
    : viewOnlyMode
      ? VIEW_ONLY_GUEST_PROFILE
      : null;

  // Subscribe to global monetization switch from Firestore appSettings/monetization (defaults to false)
  useEffect(() => {
    const unsubMonetization = subscribeMonetizationSettings(
      (paid) => {
        setIsPaidMode(paid);
      },
      () => {
        setIsPaidMode(false);
      }
    );
    return () => {
      unsubMonetization();
    };
  }, []);

  // Ensure default appSettings/monetization { isPaidMode: false } exists when Admin logs in
  useEffect(() => {
    if (isAdmin && firebaseUser?.email) {
      void ensureDefaultMonetizationSettings(firebaseUser.email).catch(() => {});
    }
  }, [isAdmin, firebaseUser?.email]);

  // Request live phone GPS once when user enters the workspace
  useEffect(() => {
    if (activeProfile && phoneGps.isFallback) {
      void refreshPhoneGps();
    }
  }, [activeProfile, phoneGps.isFallback, refreshPhoneGps]);

  // Sync worker's completedJobsCount to Firestore profile when End OTP completes a job
  useEffect(() => {
    if (!firebaseUser || !profile) return;
    const completedCount = workerApps.filter(
      (a) => a.status === 'completed'
    ).length;
    if (completedCount > (profile.completedJobsCount ?? 0)) {
      void syncCompletedJobsCount(firebaseUser.uid, completedCount).catch(() => {});
    }
  }, [firebaseUser, profile, workerApps]);

  const handleGoogleRedirectSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? `Google रीडायरेक्ट लॉगिन में समस्या आई (${err.message})।`
          : 'Google रीडायरेक्ट लॉगिन में समस्या आई। कृपया पुनः प्रयास करें।'
      );
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);

    if (shouldPreferRedirectLogin()) {
      await handleGoogleRedirectSignIn();
      return;
    }

    try {
      await signInWithPopup(auth, googleProvider);
      setViewOnlyMode(false);
      setLoginModal({ open: false });
    } catch (err) {
      if (isPopupBlockedOrUnsupportedError(err)) {
        await handleGoogleRedirectSignIn();
        return;
      }
      setAuthError(
        err instanceof Error
          ? `Google लॉगिन नहीं हो सका (${err.message})। नीचे "फुल-पेज लॉगिन (Redirect)" विकल्प आज़माएं।`
          : 'Google लॉगिन में समस्या आई। कृपया फुल-पेज लॉगिन (Redirect) आज़माएं।'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEnterViewOnlyMode = () => {
    setAuthError(null);
    setViewOnlyMode(true);
    setActiveTab('jobs');
  };

  const requireGoogleLogin = (reasonHindi: string) => {
    setAuthError(null);
    setLoginModal({ open: true, reasonHindi });
  };

  const handleTabSelect = (tab: AppTab) => {
    if (!firebaseUser && tab !== 'jobs') {
      const reasonByTab: Record<Exclude<AppTab, 'jobs'>, string> = {
        post: 'नया काम पोस्ट करने के लिए कृपया Google से सुरक्षित लॉगिन करें, ताकि आपकी पोस्ट सभी मोबाइल फोन पर लाइव दिखे।',
        profile:
          'अपनी प्रोफ़ाइल, फ़ोटो, और काम का हिसाब देखने के लिए कृपया Google से सुरक्षित लॉगिन करें।',
      };
      requireGoogleLogin(reasonByTab[tab]);
      return;
    }
    setActiveTab(tab);
  };

  const handleSaveProfile = async (data: {
    displayName: string;
    role: UserRole;
    city: string;
    primarySkill: string;
    phone: string;
    idVerified: boolean;
    idDocType?: string;
    portfolioPhotos: string[];
  }) => {
    if (!firebaseUser) {
      requireGoogleLogin('प्रोफ़ाइल सेव करने के लिए कृपया Google से सुरक्षित लॉगिन करें।');
      return;
    }

    await createOrUpdateUserProfile({
      uid: firebaseUser.uid,
      ...data,
    });
    setEditingProfile(false);
    setActiveTab(data.role === 'employer' ? 'post' : 'jobs');
  };

  const handleSignOut = async () => {
    initialTabSetRef.current = false;
    setEditingProfile(false);
    setViewOnlyMode(false);
    setLoginModal({ open: false });
    if (firebaseUser) {
      await signOut(auth);
    }
  };

  const handleDeleteAccount = async () => {
    initialTabSetRef.current = false;
    setEditingProfile(false);
    setViewOnlyMode(false);
    if (!firebaseUser) {
      clearLegacyLocalCache();
      return;
    }
    await deleteUserAccountAndData(firebaseUser.uid);
    clearLegacyLocalCache();
    setProfile(null);
    setJobContacts({});
    setEmployerJobs([]);
    setWorkerApps([]);
    setEmployerApps([]);
  };

  const handleClearAllDatabaseData = async (): Promise<{ deletedCount: number }> => {
    if (!firebaseUser) {
      return { deletedCount: 0 };
    }
    const res = await clearAllTestDatabaseData(
      firebaseUser.uid,
      firebaseUser.email
    );
    clearLegacyLocalCache();
    setJobContacts({});
    setEmployerJobs([]);
    setWorkerApps([]);
    setEmployerApps([]);
    return res;
  };

  const handleTogglePaidMode = async (nextVal: boolean): Promise<void> => {
    if (!firebaseUser?.email || !isAdmin) {
      throw new Error('केवल अधिकृत एडमिन ही इस सेटिंग को बदल सकते हैं।');
    }
    await setMonetizationPaidMode(nextVal, firebaseUser.email);
    setIsPaidMode(nextVal);
  };

  if (!authReady || (firebaseUser && !profileLoaded)) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-16 h-16 rounded-3xl bg-[#1A365D] text-white flex items-center justify-center text-2xl font-extrabold shadow-md">
          का
        </div>
        <Loader2 className="w-7 h-7 animate-spin text-[#F97316]" />
        <p className="text-sm font-bold text-[#1A365D] text-center">
          काम-मित्र (KaamMitra) लाइव डेटाबेस से जुड़ रहा है...
        </p>
      </div>
    );
  }

  // Show Onboarding / Login / Profile Setup if neither signed-in with profile nor browsing in View-Only mode
  if ((!firebaseUser && !viewOnlyMode) || (firebaseUser && (!profile || editingProfile))) {
    return (
      <>
        <OnboardingScreen
          firebaseUser={firebaseUser}
          existingProfile={profile}
          authLoading={authLoading}
          authError={authError}
          onGoogleSignIn={handleGoogleSignIn}
          onGoogleRedirectSignIn={handleGoogleRedirectSignIn}
          onEnterViewOnlyMode={handleEnterViewOnlyMode}
          onSaveProfile={handleSaveProfile}
          onOpenPrivacy={() =>
            setComplianceModal({ open: true, section: 'privacy' })
          }
        />
        <PrivacyAndAccountModal
          isOpen={complianceModal.open}
          initialSection={complianceModal.section}
          profile={profile}
          isFallbackMode={false}
          onClose={() => setComplianceModal((prev) => ({ ...prev, open: false }))}
          onDeleteAccount={firebaseUser && profile ? handleDeleteAccount : undefined}
        />
        <OfflineIndicator />
      </>
    );
  }

  const displayProfile = activeProfile || VIEW_ONLY_GUEST_PROFILE;

  const navItems: { id: AppTab; label: string; icon: React.ReactNode }[] = [
    { id: 'jobs', label: 'काम खोजें', icon: <Briefcase className="w-5 h-5" /> },
    { id: 'post', label: 'काम पोस्ट करें', icon: <Camera className="w-5 h-5" /> },
    {
      id: 'profile',
      label: 'मेरा हिसाब/प्रोफाइल',
      icon: <UserCircle2 className="w-5 h-5" />,
    },
  ];

  const shareText = encodeURIComponent(
    `काम-मित्र (KaamMitra) ऐप पर अपने शहर में रोज़गार और लोकल काम पाएं — 100% मुफ़्त! मैं ${displayProfile.city} में काम-मित्र इस्तेमाल कर रहा हूँ: ${window.location.origin}`
  );
  const whatsappShareUrl = `https://wa.me/?text=${shareText}`;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col overflow-x-hidden">
      {/* Compact Sticky Top App Bar */}
      <header className="sticky top-0 z-40 bg-[#1A365D] text-white border-b border-white/10">
        <div className="max-w-6xl w-full mx-auto h-14 px-2.5 sm:px-4 md:px-6 flex items-center justify-between gap-1.5 sm:gap-2.5">
          {/* Left: Brand + Live Sync Badge + Desktop City/ID */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <span className="text-sm sm:text-base md:text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0">
              काम-मित्र
            </span>

            {isSignedIn ? (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#16A34A] text-white text-[10px] sm:text-[11px] font-extrabold whitespace-nowrap shrink-0 shadow-xs"
                title="Cloud Firestore लाइव सिंक सक्रिय है"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse shrink-0" />
                <span>लाइव कनेक्टेड</span>
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-100 text-[10px] sm:text-[11px] font-extrabold whitespace-nowrap shrink-0">
                View-Only
              </span>
            )}

            {isSignedIn && (
              <button
                type="button"
                onClick={() => setEditingProfile(true)}
                className="hidden sm:flex items-center gap-1 text-xs text-blue-100 hover:text-white min-w-0 truncate cursor-pointer min-h-[38px] px-1"
                title="शहर या प्रोफ़ाइल बदलें"
              >
                <MapPin className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                <span className="truncate max-w-[140px]">
                  {displayProfile.city || 'पूर्णिया, बिहार'}
                </span>
              </button>
            )}

            {isSignedIn && (
              <button
                type="button"
                onClick={() => setEditingProfile(true)}
                className={`hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0 ${
                  displayProfile.idVerified
                    ? 'bg-[#16A34A] text-white'
                    : 'bg-white/10 text-blue-100 hover:bg-white/20'
                }`}
                title="ID सत्यापन और प्रोफ़ाइल देखें"
              >
                <BadgeCheck className="w-3.5 h-3.5" />
                <span>{displayProfile.idVerified ? 'ID Verified' : 'ID Verify करें'}</span>
              </button>
            )}
          </div>

          {/* Desktop Navigation Links (Strictly 3 Tabs) */}
          <nav className="hidden lg:flex items-center gap-6 shrink-0">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabSelect(item.id)}
                  className={`text-sm font-bold py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-white border-[#F97316]'
                      : 'text-blue-200 border-transparent hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {isSignedIn ? (
              <>
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] sm:min-h-[38px] px-2 sm:px-2.5 py-1 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white flex items-center gap-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap"
                  title="WhatsApp पर शेयर करें"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline">WhatsApp पर शेयर करें</span>
                  <span className="hidden sm:inline md:hidden">शेयर</span>
                </a>

                <div className="hidden sm:block">
                  <PWAInstallButton compact />
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setComplianceModal({ open: true, section: 'account' })
                  }
                  className="min-h-[34px] min-w-[32px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl hover:bg-white/10 flex items-center justify-center text-blue-100 hover:text-white cursor-pointer"
                  aria-label="गोपनीयता नीति और अकाउंट"
                  title="गोपनीयता नीति और अकाउंट हटाएं"
                >
                  <ShieldCheck className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="min-h-[34px] min-w-[32px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl hover:bg-white/10 flex items-center justify-center text-blue-100 hover:text-white cursor-pointer"
                  aria-label="लॉगआउट करें"
                  title="लॉगआउट करें"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    requireGoogleLogin(
                      'सभी लाइव काम देखने, काम पोस्ट करने, कॉल और WhatsApp करने के लिए Google से सुरक्षित लॉगिन करें।'
                    )
                  }
                  className="min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3 py-1 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap shadow-xs"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>Google लॉगिन</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setComplianceModal({ open: true, section: 'privacy' })
                  }
                  className="min-h-[34px] min-w-[32px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl hover:bg-white/10 flex items-center justify-center text-blue-100 hover:text-white cursor-pointer"
                  aria-label="गोपनीयता नीति"
                  title="गोपनीयता नीति और नियम"
                >
                  <ShieldCheck className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Clear Hindi Prompt Strip when Not Signed In */}
        {!isSignedIn && (
          <div className="bg-amber-50 border-t border-amber-200 px-3 sm:px-4 py-2">
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] sm:text-xs font-extrabold text-[#1A365D] leading-snug">
                काम पोस्ट करने, कॉल या WhatsApp करने के लिए Google से लॉगिन करें
              </p>
              <button
                type="button"
                onClick={() =>
                  requireGoogleLogin(
                    'काम पोस्ट करने, अप्लाई करने या कॉल/WhatsApp करने के लिए कृपया Google से सुरक्षित लॉगिन करें।'
                  )
                }
                className="text-[11px] sm:text-xs font-extrabold text-white bg-[#1A365D] hover:bg-[#102442] px-3 py-1 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Google से लॉगिन करें
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-4 pt-4 sm:pt-5">
        {activeTab === 'jobs' && (
          <WorkerHomeScreen
            profile={displayProfile}
            isSignedIn={isSignedIn}
            jobs={jobs}
            jobContacts={jobContacts}
            jobsLoading={jobsLoading}
            applications={isSignedIn ? workerApps : []}
            workerGps={phoneGps}
            gpsLoading={gpsLoading}
            gpsError={gpsError}
            onRefreshGps={() => {
              void refreshPhoneGps();
            }}
            onGoToPostJob={() => handleTabSelect('post')}
            onRequireLogin={requireGoogleLogin}
            onApplyJob={async (job) => {
              if (!firebaseUser) {
                requireGoogleLogin(
                  'इस काम पर अप्लाई करने के लिए कृपया Google से सुरक्षित लॉगिन करें, ताकि आपका आवेदन सीधे दुकानदार को लाइव दिखे।'
                );
                return;
              }
              await applyForJob({ job, worker: displayProfile });
            }}
            onReportJob={(job) => {
              if (!firebaseUser) {
                requireGoogleLogin(
                  'संदिग्ध काम की रिपोर्ट करने के लिए कृपया Google से सुरक्षित लॉगिन करें।'
                );
                return;
              }
              setReportTarget({
                targetType: 'job',
                targetId: job.id,
                targetTitle: job.title,
                reportedUserId: job.employerId,
              });
            }}
          />
        )}

        {activeTab === 'post' && firebaseUser && profile && (
          <EmployerScreen
            profile={profile}
            employerJobs={employerJobs}
            applicants={employerApps}
            employerGps={phoneGps}
            gpsLoading={gpsLoading}
            gpsError={gpsError}
            onCaptureGps={refreshPhoneGps}
            onPublishJob={async (jobInput) => {
              await createJobListing({
                employerId: firebaseUser.uid,
                employerName: profile.displayName,
                employerVerified: Boolean(
                  profile.idVerified || firebaseUser.emailVerified
                ),
                employerRating: profile.ratingAverage ?? 4.8,
                employerCompletedJobs: profile.completedJobsCount ?? 0,
                ...jobInput,
              });
            }}
            onAcceptApplicant={async (applicationId) => {
              return acceptApplicationWithOtps(applicationId);
            }}
            onVerifyStartOtp={async (app, enteredOtp) => {
              await verifyStartOtpAndStartJob(app, enteredOtp);
            }}
            onVerifyEndOtp={async (app, enteredOtp) => {
              await verifyEndOtpAndCompleteJob(app, enteredOtp);
            }}
            onRejectApplicant={async (applicationId) => {
              await rejectApplication(applicationId);
            }}
            onSubmitRating={async (applicationId, ratingGiven, reviewComment) => {
              await submitJobRatingReview(applicationId, ratingGiven, reviewComment);
            }}
            onCloseJob={async (jobId) => {
              await updateJobStatus(jobId, 'closed');
            }}
            onReportApplicant={(app) => {
              setReportTarget({
                targetType: 'profile',
                targetId: app.workerId,
                targetTitle: `${app.workerName} (${app.workerSkill})`,
                reportedUserId: app.workerId,
              });
            }}
            isPaidMode={isPaidMode}
          />
        )}

        {activeTab === 'profile' && firebaseUser && profile && (
          <ProfileAndHistoryScreen
            profile={profile}
            jobs={jobs}
            jobContacts={jobContacts}
            workerApplications={workerApps}
            employerJobs={employerJobs}
            employerApplications={employerApps}
            onEditProfile={() => setEditingProfile(true)}
            onUpdatePortfolioPhotos={async (photos) => {
              await updateUserPortfolioPhotos(firebaseUser.uid, photos);
            }}
            onOpenPrivacy={() =>
              setComplianceModal({ open: true, section: 'privacy' })
            }
            onOpenDeleteAccount={() =>
              setComplianceModal({ open: true, section: 'account' })
            }
            onClearAllDatabaseData={handleClearAllDatabaseData}
            isAdmin={isAdmin}
            isPaidMode={isPaidMode}
            onTogglePaidMode={isAdmin ? handleTogglePaidMode : undefined}
            onGoToJobs={() => setActiveTab('jobs')}
            onGoToPost={() => setActiveTab('post')}
          />
        )}

        {/* Brand Footer Credit + Privacy Policy & Delete Account Compliance Links */}
        <footer className="mt-6 mb-20 lg:mb-6 py-4 px-2 text-center text-xs font-bold text-slate-500 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4">
          <span>काम-मित्र (KaamMitra) · Powered by Bharat App Studio</span>
          <div className="flex items-center gap-3 flex-wrap justify-center">
            <button
              type="button"
              onClick={() =>
                setComplianceModal({ open: true, section: 'privacy' })
              }
              className="text-[#1A365D] underline hover:text-[#F97316] cursor-pointer"
            >
              गोपनीयता नीति और नियम (Privacy Policy &amp; Terms)
            </button>
            {isSignedIn && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() =>
                    setComplianceModal({ open: true, section: 'account' })
                  }
                  className="text-red-600 underline hover:text-red-700 cursor-pointer"
                >
                  मेरा अकाउंट हटाएं (Delete Account)
                </button>
              </>
            )}
          </div>
        </footer>
      </main>

      <GoogleLoginModal
        isOpen={loginModal.open}
        reasonHindi={loginModal.reasonHindi}
        authLoading={authLoading}
        authError={authError}
        onClose={() => setLoginModal({ open: false })}
        onGooglePopupSignIn={handleGoogleSignIn}
        onGoogleRedirectSignIn={handleGoogleRedirectSignIn}
      />

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmitReport={async (input) => {
          if (!firebaseUser) {
            throw new Error('रिपोर्ट भेजने के लिए Google लॉगिन आवश्यक है।');
          }
          await submitSafetyReport({
            reporterId: firebaseUser.uid,
            ...input,
          });
        }}
      />

      <PrivacyAndAccountModal
        isOpen={complianceModal.open}
        initialSection={complianceModal.section}
        profile={profile}
        isFallbackMode={false}
        onClose={() => setComplianceModal((prev) => ({ ...prev, open: false }))}
        onEditProfile={isSignedIn ? () => setEditingProfile(true) : undefined}
        onDeleteAccount={isSignedIn ? handleDeleteAccount : undefined}
        onClearAllDatabaseData={isSignedIn ? handleClearAllDatabaseData : undefined}
      />
      <OfflineIndicator />

      {/* Fixed Bottom Navigation Bar for Mobile/Tablet (Strictly 3 Tabs) */}
      <nav
        aria-label="मुख्य नेविगेशन"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-3 h-16 items-center">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabSelect(item.id)}
                className={`h-full min-w-0 px-1 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#F97316]'
                    : 'text-slate-500 hover:text-[#1A365D]'
                }`}
              >
                <div
                  className={`p-1 rounded-xl ${
                    active ? 'bg-orange-50 text-[#F97316]' : ''
                  }`}
                >
                  {item.icon}
                </div>
                <span className="text-[11px] font-bold tracking-tight whitespace-nowrap truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KaamMitraAppContent />
    </ErrorBoundary>
  );
}
