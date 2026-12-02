import { lazy, Suspense, memo, useEffect, useRef, type ReactNode } from 'react';
import { Routes, Route, useLocation, Navigate, useParams } from 'react-router-dom';
import { useRecoverBottomNavOnTabEnter } from '@/hooks/useRecoverBottomNavOnTabEnter';
import { useAuthOptional } from '@/lib/auth';
import { shouldSkipRouteFade } from '@/lib/smoothMotion';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PublicOnlyRoute } from '@/components/auth/PublicOnlyRoute';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AppErrorFallback } from '@/components/error/AppErrorFallback';
import { preloadCriticalRoutes } from '@/lib/routePreloader';
import { useDebugCapture } from '@/hooks/useDebugCapture';
import { usePageTitle } from '@/hooks/usePageTitle';
import { CrashReportConsent } from '@/components/error/CrashReportConsent';
// VYBELogo removed from fallback for instant navigation

/** Legacy /shorts/:postId deep links → canonical /clips/:postId */
function ShortsPostRedirect() {
  const { postId } = useParams<{ postId: string }>();
  return <Navigate to={`/clips/${postId}`} replace />;
}

/**
 * Per-route boundary for critical tabs. A crash inside one tab renders an
 * in-page retry while the shell (nav, overlays, other tabs) keeps working.
 */
function RouteBoundary({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ErrorBoundary
      scope={`tab:${name}`}
      fallback={(reset) => (
        <AppErrorFallback
          title="This page couldn't load"
          description="Something went wrong here. Try again — the rest of the app still works."
          onRetry={reset}
        />
      )}
    >
      {children}
    </ErrorBoundary>
  );
}

// Lazy-load all pages to reduce unused JavaScript in the initial bundle
const Landing = lazy(() => import("@/pages/Landing"));
const QRSignIn = lazy(() => import("@/pages/QRSignIn"));
const QRSignInClaim = lazy(() => import("@/pages/QRSignInClaim"));
const VybeHome = lazy(() => import("@/pages/VybeHome"));
const DevMockupCompare = lazy(() => import("@/pages/DevMockupCompare"));
const AuthDiagnostics = lazy(() => import("@/pages/dev/AuthDiagnostics"));
const RootGate = lazy(() => import("@/components/auth/RootGate"));
const AuthCallback = lazy(() => import("@/pages/AuthCallback"));
const SpotifyCallback = lazy(() => import("@/pages/SpotifyCallback"));
const DespiaPushDemo = lazy(() => import("@/pages/DespiaPushDemo"));

// High-priority but lazy-loaded to reduce main-thread work
const Home = lazy(() => import("@/pages/Home"));
const AppWelcome = lazy(() => import("@/pages/AppWelcome"));
const Onboarding = lazy(() => import("@/pages/Onboarding"));
const VybeDNA = lazy(() => import("@/pages/VybeDNA"));
const AutoPilotSettings = lazy(() => import("@/pages/AutoPilotSettings"));

// High-priority pages - lazy but prefetched early
const Explore = lazy(() => import("@/pages/Explore"));
const Market = lazy(() => import("@/pages/Market"));
const Messages = lazy(() => import("@/pages/Messages"));
const MessagesSearchPage = lazy(() => import("@/pages/MessagesSearchPage"));
const MessageRequestsPage = lazy(() => import("@/pages/MessageRequestsPage"));
const Notifications = lazy(() => import("@/pages/Notifications"));
const SearchPage = lazy(() => import("@/pages/Search"));
const Settings = lazy(() => import("@/pages/Settings"));
const Shorts = lazy(() => import("@/pages/Shorts"));
const Profile = lazy(() => import("@/pages/Profile"));
const FriendProfile = lazy(() => import("@/pages/FriendProfile"));

// Secondary pages - lazy load but prefetch
const Upload = lazy(() => import("@/pages/Upload"));
const Workout = lazy(() => import("@/pages/Workout"));
const MiniAppsEntry = lazy(() => import("@/pages/MiniAppsEntry"));
const GameCapture = lazy(() => import("@/pages/GameCapture"));
const ConnectGame = lazy(() => import("@/pages/ConnectGame"));
const Developers = lazy(() => import("@/pages/Developers"));
const PostDetail = lazy(() => import("@/pages/PostDetail"));
const NewMessage = lazy(() => import("@/pages/NewMessage"));
const AIChat = lazy(() => import("@/pages/AIChat"));
const Feedback = lazy(() => import("@/pages/Feedback"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const CreateListing = lazy(() => import("@/pages/CreateListing"));
const ListingDetail = lazy(() => import("@/pages/ListingDetail"));
const Events = lazy(() => import("@/pages/Events"));
const EventDetail = lazy(() => import("@/pages/EventDetail"));
const CreateEvent = lazy(() => import("@/pages/CreateEvent"));
const AdminDashboard = lazy(() => import("@/pages/AdminDashboard"));
const AdminMusicSettings = lazy(() => import("@/pages/AdminMusicSettings"));
const Community = lazy(() => import("@/pages/Community"));
const Watch = lazy(() => import("@/pages/Watch"));
const VideoBrowse = lazy(() => import("@/pages/VideoBrowse"));
const ClipsViewer = lazy(() => import("@/pages/ClipsViewer"));
const Privacy = lazy(() => import("@/pages/Privacy"));
const Terms = lazy(() => import("@/pages/Terms"));
// Keep the storage policy available without another deploy-sensitive chunk fetch.
import CookiePolicy from "@/pages/CookiePolicy";
const ChildSafety = lazy(() => import("@/pages/ChildSafety"));
const DeleteAccount = lazy(() => import("@/pages/DeleteAccount"));
const Features = lazy(() => import("@/pages/Features"));
const Safety = lazy(() => import("@/pages/Safety"));
const FAQ = lazy(() => import("@/pages/FAQ"));
const Blog = lazy(() => import("@/pages/Blog"));
const BlogPost = lazy(() => import("@/pages/BlogPost"));
const About = lazy(() => import("@/pages/About"));
const Contact = lazy(() => import("@/pages/Contact"));
const InviteFriends = lazy(() => import("@/pages/InviteFriends"));
const InviteRedeem = lazy(() => import("@/pages/InviteRedeem"));
const AddFriend = lazy(() => import("@/pages/AddFriend"));
const AddFriendsPage = lazy(() => import("@/pages/AddFriendsPage"));
const FriendDropLink = lazy(() => import("@/pages/FriendDropLink"));
const CommunityGuidelines = lazy(() => import("@/pages/CommunityGuidelines"));
const AdminMetrics = lazy(() => import("@/pages/AdminMetrics"));
const AdminSettings = lazy(() => import("@/pages/AdminSettings"));
const AdminBugReports = lazy(() => import("@/pages/AdminBugReports"));
const BadgeLibrary = lazy(() => import("@/pages/BadgeLibrary"));
const ChallengesHub = lazy(() => import("@/pages/ChallengesHub"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const Unsubscribe = lazy(() => import("@/pages/Unsubscribe"));
const ModeratorApplication = lazy(() => import("@/pages/ModeratorApplication"));
const HowUDoinHub = lazy(() => import("@/pages/HowUDoinHub"));
const BusinessPortal = lazy(() => import("@/pages/BusinessPortal"));
const OrderSuccess = lazy(() => import("@/pages/OrderSuccess"));
const OrderCancelled = lazy(() => import("@/pages/OrderCancelled"));
const CreatorDashboard = lazy(() => import("@/pages/CreatorDashboard"));
const AdvertiserDashboard = lazy(() => import("@/pages/AdvertiserDashboard"));
const BusinessSubscriptions = lazy(() => import("@/pages/BusinessSubscriptions"));
const FeatureVoting = lazy(() => import("@/pages/FeatureVoting"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));
const Sounds = lazy(() => import("@/pages/Sounds"));
const SoundDetail = lazy(() => import("@/pages/SoundDetail"));
const MusicPersonalityQuiz = lazy(() => import("@/pages/MusicPersonalityQuiz"));
const ReactionStreaks = lazy(() => import("@/pages/ReactionStreaks"));
const VYBERoulette = lazy(() => import("@/pages/VYBERoulette"));
const VYBESpaces = lazy(() => import("@/pages/VYBESpaces"));
const SpaceRoom = lazy(() => import("@/pages/SpaceRoom"));
// VybeDNA is lazy-loaded above
const TokenWallet = lazy(() => import("@/pages/TokenWallet"));
const FriendMap = lazy(() => import("@/pages/FriendMap"));
const TokenMarketplace = lazy(() => import("@/pages/TokenMarketplace"));
const PremiumSuccess = lazy(() => import("@/pages/PremiumSuccess"));
const ConnectDashboard = lazy(() => import("@/pages/ConnectDashboard"));
const StripeConnectReturn = lazy(() => import("@/pages/StripeConnectReturn"));
const StripeConnectRefresh = lazy(() => import("@/pages/StripeConnectRefresh"));
const ConnectStorefront = lazy(() => import("@/pages/ConnectStorefront"));
const ConnectSuccess = lazy(() => import("@/pages/ConnectSuccess"));
const Filters = lazy(() => import("@/pages/Filters"));
const LocalIndex = lazy(() => import("@/pages/LocalIndex"));
const LocalCity = lazy(() => import("@/pages/LocalCity"));
const BriefPage = lazy(() => import("@/pages/BriefPage"));
const SharedThemeLink = lazy(() => import("@/pages/SharedThemeLink"));
const NotificationDiagnostics = lazy(() => import("@/pages/NotificationDiagnostics"));

// Debug panels — lazy load both
const DebugPanel = lazy(() => import("@/components/debug/DebugPanel").then(m => ({ default: m.DebugPanel })));
const ProductionDebugPanel = lazy(() => import("@/components/debug/ProductionDebugPanel").then(m => ({ default: m.ProductionDebugPanel })));
import { useDebugPanel } from '@/contexts/DebugPanelContext';

/** Stable gradient shell — never flashes black while route chunks load. */
const PageFallback = memo(() => (
  <div className="page-shell vybe-loading-shell min-h-[100dvh] w-full flex items-center justify-center" role="status" aria-live="polite">
    <span className="sr-only">Loading page…</span>
    <div className="h-8 w-8 rounded-full border-[3px] border-primary/25 border-t-primary animate-spin" aria-hidden="true" />
  </div>
));

/**
 * Animated Routes component - provides smooth page transitions
 * Critical pages are eagerly loaded for instant navigation
 */
export function AnimatedRoutes() {
  const location = useLocation();
  const auth = useAuthOptional();
  const profile = auth?.profile ?? null;
  const debugPanel = useDebugPanel();
  const routeShellRef = useRef<HTMLDivElement>(null);
  const { isOpen: debugOpen, setIsOpen: setDebugOpen, isAdmin: isDebugAdmin } = debugPanel || { isOpen: false, setIsOpen: () => {}, isAdmin: false };
  
  useDebugCapture();
  usePageTitle();

  // Lightweight route crossfade — opacity only, GPU-composited.
  useEffect(() => {
    const shell = routeShellRef.current;
    if (!shell || shouldSkipRouteFade(location.pathname)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    shell.classList.add('vybe-route-fade');
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        shell.classList.remove('vybe-route-fade');
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [location.pathname]);

  // Recover scroll-hidden nav when returning to primary tabs from immersive routes.
  useRecoverBottomNavOnTabEnter(profile);

  const routeContent = (
    <ErrorBoundary
      scope={`route:${location.pathname}`}
      fallback={(reset) => (
        <AppErrorFallback
          title="This page couldn't load"
          description="Something went wrong here. Try again or head back home."
          onRetry={reset}
        />
      )}
    >
      <Suspense fallback={<PageFallback />}>
        <Routes location={location}>
            {/* Public routes - no authentication required */}
            <Route path="/" element={<RootGate />} />
            <Route path="/vybe-home" element={<PublicOnlyRoute><VybeHome /></PublicOnlyRoute>} />
            <Route path="/tour" element={<PublicOnlyRoute><VybeHome /></PublicOnlyRoute>} />
            {import.meta.env.DEV && (
              <>
                <Route path="/dev/mockup-compare" element={<DevMockupCompare />} />
                <Route path="/dev/auth-diagnostics" element={<AuthDiagnostics />} />
              </>
            )}
            {/* Auth entry — explicit Landing routes for sign-in / sign-up */}
            <Route path="/login" element={<Landing />} />
            <Route path="/signin" element={<Landing />} />
            <Route path="/sign-in" element={<Landing />} />
            <Route path="/signup" element={<Landing />} />
            <Route path="/sign-up" element={<Landing />} />
            <Route path="/auth" element={<Landing />} />
            <Route path="/oauth/auth" element={<Landing />} />
            <Route path="/auth/qr" element={<QRSignIn />} />
            <Route path="/auth/qr/claim" element={<QRSignInClaim />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/cookies" element={<CookiePolicy />} />
            <Route path="/child-safety" element={<ChildSafety />} />
            <Route path="/delete-account" element={<DeleteAccount />} />
            <Route path="/account-deletion" element={<DeleteAccount />} />
            <Route path="/features" element={<Features />} />
            <Route path="/developers" element={<RouteBoundary name="developers"><Developers /></RouteBoundary>} />
            <Route path="/safety" element={<Safety />} />
            <Route path="/faq" element={<FAQ />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<BlogPost />} />
            <Route path="/guidelines" element={<CommunityGuidelines />} />
            <Route path="/community-guidelines" element={<Navigate to="/guidelines" replace />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/local" element={<LocalIndex />} />
            <Route path="/local/:city" element={<LocalCity />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/auth/reset-password" element={<ResetPassword />} />
            <Route path="/unsubscribe" element={<Unsubscribe />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/spotify/callback" element={<SpotifyCallback />} />
            <Route path="/despia-push-demo" element={<DespiaPushDemo />} />
            <Route path="/theme/:id" element={<SharedThemeLink />} />
            <Route path="/invite/:identifier" element={<InviteRedeem />} />
            
            {/* CRITICAL ROUTES - Eagerly loaded, instant navigation */}
            <Route path="/home" element={<ProtectedRoute><RouteBoundary name="home"><Home /></RouteBoundary></ProtectedRoute>} />
            <Route path="/mini-apps" element={<RouteBoundary name="mini-apps"><MiniAppsEntry /></RouteBoundary>} />
            <Route path="/mini-apps/:appId" element={<RouteBoundary name="mini-apps"><MiniAppsEntry /></RouteBoundary>} />
            <Route path="/game-capture/:captureId" element={<ProtectedRoute><RouteBoundary name="game-capture"><GameCapture /></RouteBoundary></ProtectedRoute>} />
            <Route path="/connect/game" element={<ProtectedRoute><RouteBoundary name="connect-game"><ConnectGame /></RouteBoundary></ProtectedRoute>} />
            <Route path="/brief" element={<ProtectedRoute><BriefPage /></ProtectedRoute>} />
            <Route path="/brief/*" element={<Navigate to="/brief" replace />} />
            <Route path="/welcome" element={<ProtectedRoute><AppWelcome /></ProtectedRoute>} />
            <Route path="/vision" element={<ProtectedRoute><AppWelcome /></ProtectedRoute>} />
            <Route path="/clips" element={<ProtectedRoute><RouteBoundary name="clips"><Shorts /></RouteBoundary></ProtectedRoute>} />
            <Route path="/shorts" element={<Navigate to="/clips" replace />} />
            <Route path="/shorts/:postId" element={<ShortsPostRedirect />} />
            <Route path="/explore" element={<ProtectedRoute><RouteBoundary name="explore"><Explore /></RouteBoundary></ProtectedRoute>} />
            <Route path="/market" element={<ProtectedRoute><Market /></ProtectedRoute>} />
            <Route path="/messages/search" element={<ProtectedRoute><RouteBoundary name="messages"><MessagesSearchPage /></RouteBoundary></ProtectedRoute>} />
            <Route path="/messages/requests" element={<ProtectedRoute><RouteBoundary name="messages"><MessageRequestsPage /></RouteBoundary></ProtectedRoute>} />
            <Route path="/messages/new" element={<ProtectedRoute><NewMessage /></ProtectedRoute>} />
            {/* Single mount for inbox + thread — optional param avoids remounting on open/back. */}
            <Route path="/messages/:conversationId?" element={<ProtectedRoute><RouteBoundary name="messages"><Messages /></RouteBoundary></ProtectedRoute>} />
            <Route path="/notifications" element={<ProtectedRoute><RouteBoundary name="notifications"><Notifications /></RouteBoundary></ProtectedRoute>} />
            <Route path="/search" element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
            <Route path="/settings/notification-diagnostics" element={<ProtectedRoute><NotificationDiagnostics /></ProtectedRoute>} />
            <Route path="/u/:username" element={<ProtectedRoute><RouteBoundary name="profile"><Profile /></RouteBoundary></ProtectedRoute>} />
            <Route path="/friend/:username" element={<ProtectedRoute><RouteBoundary name="friend-profile"><FriendProfile /></RouteBoundary></ProtectedRoute>} />
            <Route path="/profile/:usernameOrId" element={<ProtectedRoute><RouteBoundary name="profile"><Profile /></RouteBoundary></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><RouteBoundary name="profile"><Profile /></RouteBoundary></ProtectedRoute>} />
            
            {/* Secondary routes - lazy loaded but prefetched */}
            <Route path="/upload" element={<ProtectedRoute><Upload /></ProtectedRoute>} />
            <Route path="/workout" element={<ProtectedRoute><RouteBoundary name="workout"><Workout /></RouteBoundary></ProtectedRoute>} />
            <Route path="/music-quiz" element={<ProtectedRoute><MusicPersonalityQuiz /></ProtectedRoute>} />
            <Route path="/p/:id" element={<ProtectedRoute><PostDetail /></ProtectedRoute>} />
            <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
            <Route path="/complete-profile" element={<Navigate to="/onboarding" replace />} />
            <Route path="/VYBE-AI" element={<ProtectedRoute><AIChat /></ProtectedRoute>} />
            <Route path="/messages/ai-autisy" element={<Navigate to="/VYBE-AI" replace />} />
            <Route path="/feedback" element={<ProtectedRoute><Feedback /></ProtectedRoute>} />
            <Route path="/market/new" element={<ProtectedRoute><CreateListing /></ProtectedRoute>} />
            <Route path="/market/:id" element={<ProtectedRoute><ListingDetail /></ProtectedRoute>} />
            <Route path="/events" element={<ProtectedRoute><Events /></ProtectedRoute>} />
            <Route path="/events/new" element={<ProtectedRoute><CreateEvent /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute><AdminDashboard /></ProtectedRoute>} />
            <Route path="/communities" element={<Navigate to="/community" replace />} />
            <Route path="/community" element={<ProtectedRoute><Community /></ProtectedRoute>} />
            <Route path="/watch" element={<ProtectedRoute><VideoBrowse /></ProtectedRoute>} />
            <Route path="/watch/:id" element={<ProtectedRoute><Watch /></ProtectedRoute>} />
            <Route path="/clips/:postId" element={<ProtectedRoute><RouteBoundary name="clip-detail"><ClipsViewer /></RouteBoundary></ProtectedRoute>} />
            <Route path="/invite-friends" element={<ProtectedRoute><InviteFriends /></ProtectedRoute>} />
            <Route path="/add-friend/:userId" element={<ProtectedRoute><AddFriend /></ProtectedRoute>} />
            <Route path="/friends/add" element={<ProtectedRoute><RouteBoundary name="friends-add"><AddFriendsPage /></RouteBoundary></ProtectedRoute>} />
            <Route path="/friend-drop/:dropId" element={<ProtectedRoute><FriendDropLink /></ProtectedRoute>} />
            <Route path="/admin/metrics" element={<ProtectedRoute><AdminMetrics /></ProtectedRoute>} />
            <Route path="/admin/settings" element={<ProtectedRoute><AdminSettings /></ProtectedRoute>} />
            <Route path="/admin/music-settings" element={<ProtectedRoute><AdminMusicSettings /></ProtectedRoute>} />
            <Route path="/admin/bugs" element={<ProtectedRoute><AdminBugReports /></ProtectedRoute>} />
            <Route path="/apply-moderator" element={<ProtectedRoute><ModeratorApplication /></ProtectedRoute>} />
            <Route path="/badges" element={<ProtectedRoute><BadgeLibrary /></ProtectedRoute>} />
            <Route path="/challenges" element={<ProtectedRoute><ChallengesHub /></ProtectedRoute>} />
            <Route path="/howudoin" element={<ProtectedRoute><HowUDoinHub /></ProtectedRoute>} />
            <Route path="/events/:id" element={<ProtectedRoute><RouteBoundary name="event"><EventDetail /></RouteBoundary></ProtectedRoute>} />
            <Route path="/leaderboard" element={<ProtectedRoute><Leaderboard /></ProtectedRoute>} />
            <Route path="/business" element={<ProtectedRoute><BusinessPortal /></ProtectedRoute>} />
            <Route path="/business/:slug" element={<ProtectedRoute><BusinessPortal /></ProtectedRoute>} />
            <Route path="/order-success" element={<OrderSuccess />} />
            <Route path="/order-cancelled" element={<OrderCancelled />} />
            <Route path="/creator" element={<ProtectedRoute><CreatorDashboard /></ProtectedRoute>} />
            <Route path="/ads" element={<ProtectedRoute><AdvertiserDashboard /></ProtectedRoute>} />
            <Route path="/business-plans" element={<ProtectedRoute><BusinessSubscriptions /></ProtectedRoute>} />
            <Route path="/roadmap" element={<ProtectedRoute><FeatureVoting /></ProtectedRoute>} />
            <Route path="/sounds" element={<ProtectedRoute><Sounds /></ProtectedRoute>} />
            <Route path="/sounds/:soundId" element={<ProtectedRoute><SoundDetail /></ProtectedRoute>} />
            <Route path="/streaks" element={<ProtectedRoute><ReactionStreaks /></ProtectedRoute>} />
            <Route path="/roulette" element={<ProtectedRoute><VYBERoulette /></ProtectedRoute>} />
            <Route path="/spaces" element={<ProtectedRoute><VYBESpaces /></ProtectedRoute>} />
            <Route path="/space/:spaceId" element={<ProtectedRoute><SpaceRoom /></ProtectedRoute>} />
            <Route path="/vybe-dna" element={<ProtectedRoute><VybeDNA /></ProtectedRoute>} />
            <Route path="/vybe-dna/autopilot" element={<ProtectedRoute><AutoPilotSettings /></ProtectedRoute>} />
            <Route path="/wallet" element={<ProtectedRoute><TokenWallet /></ProtectedRoute>} />
            <Route path="/marketplace" element={<ProtectedRoute><TokenMarketplace /></ProtectedRoute>} />
            <Route path="/premium-success" element={<ProtectedRoute><PremiumSuccess /></ProtectedRoute>} />
            <Route path="/filters" element={<ProtectedRoute><Filters /></ProtectedRoute>} />
            <Route path="/filters/:filterId" element={<ProtectedRoute><Filters /></ProtectedRoute>} />
            <Route path="/map" element={<ProtectedRoute><FriendMap /></ProtectedRoute>} />

            {/* Stripe Connect V2 routes */}
            <Route path="/stripe-connect/return" element={<ProtectedRoute><StripeConnectReturn /></ProtectedRoute>} />
            <Route path="/stripe-connect/refresh" element={<ProtectedRoute><StripeConnectRefresh /></ProtectedRoute>} />
            <Route path="/connect/dashboard" element={<ProtectedRoute><ConnectDashboard /></ProtectedRoute>} />
            <Route path="/connect/storefront/:accountId" element={<ConnectStorefront />} />
            <Route path="/connect/success" element={<ConnectSuccess />} />
            
            {/* Let /~oauth pass through to the cloud auth handler */}
            <Route path="/~oauth" element={null} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          {/* One-time crash report consent dialog */}
          <CrashReportConsent />
          {/* Dev-only debug panel */}
          {import.meta.env.DEV && (
            <Suspense fallback={null}>
              <DebugPanel />
            </Suspense>
          )}
          {/* Production debug panel — lazy loaded, admin-gated */}
          {isDebugAdmin && (
            <Suspense fallback={null}>
              <ProductionDebugPanel isOpen={debugOpen} onClose={() => setDebugOpen(false)} />
            </Suspense>
          )}
        </Suspense>
    </ErrorBoundary>
  );

  return (
    <div ref={routeShellRef} className="min-h-screen bg-transparent" data-route-shell>
      {routeContent}
    </div>
  );
}
