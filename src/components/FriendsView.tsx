import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Footprints,
  MonitorSmartphone,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatDuration } from '../lib/formatters';
import { ensureFreshVerifiedToken } from '../lib/firebase';
import { getIsoWeekKey } from '../lib/seedData';
import {
  acceptFriendRequest,
  createSharedGoal,
  deleteSharedGoal,
  deriveDefaultFriendCode,
  ensureMyFriendRegistration,
  fetchFriendsWorkspace,
  formatFriendlyFriendsError,
  FriendsWorkspaceData,
  lookupFriendTarget,
  removeOrDeclineFriendship,
  sendFriendRequest,
  syncMySharedMetrics,
  updateMySharedGoalProgress,
} from '../services/friendsService';
import {
  FriendProfile,
  FriendSharingPreferences,
  FriendshipRecord,
  SharedGoal,
  UserSettings,
} from '../types/telemetry';
import {
  ToolSpaceItem,
  ToolSpaceLauncherGrid,
  ToolSpaceShell,
} from './ToolSpaceGrid';
import { FriendsCircleSkeleton } from './LoadingSkeletons';
import { SageLoadingMotion } from './SageLoadingMotion';

export type FriendsToolSpace = 'feed' | 'goals' | 'find' | 'privacy';

interface FriendsViewProps {
  user: User | null;
  settings: UserSettings;
  dateKey: string;
  sharing: FriendSharingPreferences;
  myCaloriesTaken: number;
  myCaloriesBurnt: number;
  myMealHighlight: string;
  mySteps: number;
  myScreenMinutes: number;
  onUpdateSharing: (next: FriendSharingPreferences) => void;
  onRequireSignIn: () => void;
  onRequireEmailVerification: () => void;
}

const QUICK_CHEERS = ['Nice pace!', 'Keep pushing!', 'Hit 10k today!'];

export function FriendsView({
  user,
  settings,
  dateKey,
  sharing,
  myCaloriesTaken,
  myCaloriesBurnt,
  myMealHighlight,
  mySteps,
  myScreenMinutes,
  onUpdateSharing,
  onRequireSignIn,
  onRequireEmailVerification,
}: FriendsViewProps) {
  const [workspace, setWorkspace] = useState<FriendsWorkspaceData>({
    friendships: [],
    profilesByUid: {},
    metricsByUid: {},
    sharedGoals: [],
  });
  const [myProfile, setMyProfile] = useState<FriendProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [lookupInput, setLookupInput] = useState('');
  const [searchingUser, setSearchingUser] = useState(false);
  const [foundTarget, setFoundTarget] = useState<FriendProfile | null>(null);
  const [sendingRequest, setSendingRequest] = useState(false);

  const [selectedPairId, setSelectedPairId] = useState('');
  const [goalPeriodType, setGoalPeriodType] = useState<'week' | 'month' | 'year'>(
    'month'
  );
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [creatingGoal, setCreatingGoal] = useState(false);

  const [nudgeDrafts, setNudgeDrafts] = useState<Record<string, string>>({});
  const [progressDrafts, setProgressDrafts] = useState<Record<string, number>>(
    {}
  );
  const [confirmRemovePairId, setConfirmRemovePairId] = useState<string | null>(
    null
  );
  const [cheeringPairId, setCheeringPairId] = useState<string | null>(null);
  const [activeSpace, setActiveSpace] = useState<FriendsToolSpace | null>(null);

  const verifiedUid = user && user.emailVerified ? user.uid : null;
  const myDisplayLabel =
    settings.nickname.trim() || user?.displayName?.trim() || 'Terra Friend';

  const latestSyncInputRef = useRef({
    user,
    settings,
    sharing,
    dateKey,
    myCaloriesTaken,
    myCaloriesBurnt,
    mySteps,
    myScreenMinutes,
    myMealHighlight,
  });

  useEffect(() => {
    latestSyncInputRef.current = {
      user,
      settings,
      sharing,
      dateKey,
      myCaloriesTaken,
      myCaloriesBurnt,
      mySteps,
      myScreenMinutes,
      myMealHighlight,
    };
  }, [
    user,
    settings,
    sharing,
    dateKey,
    myCaloriesTaken,
    myCaloriesBurnt,
    mySteps,
    myScreenMinutes,
    myMealHighlight,
  ]);

  const loadWorkspace = useCallback(async () => {
    const snap = latestSyncInputRef.current;
    if (!verifiedUid || !snap.user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      await ensureFreshVerifiedToken(snap.user).catch(() => false);
      const reg = await ensureMyFriendRegistration({
        uid: verifiedUid,
        email: snap.user.email,
        displayName: snap.user.displayName,
        nickname: snap.settings.nickname,
        avatarColor: snap.settings.avatarColor,
        bio: snap.settings.bio,
        sharing: snap.sharing,
      });
      setMyProfile(reg);

      await syncMySharedMetrics({
        uid: verifiedUid,
        dateKey: snap.dateKey,
        sharing: snap.sharing,
        caloriesTaken: snap.myCaloriesTaken,
        caloriesBurnt: snap.myCaloriesBurnt,
        steps: snap.mySteps,
        stepGoal: snap.settings.dailyStepGoal,
        screenMinutes: snap.myScreenMinutes,
        mealHighlight: snap.myMealHighlight,
      });

      const data = await fetchFriendsWorkspace(verifiedUid);
      setWorkspace(data);
    } catch (err) {
      setErrorMsg(
        formatFriendlyFriendsError(
          err,
          'Unable to load Friends workspace right now.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [verifiedUid]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const acceptedFriendships = useMemo(
    () => workspace.friendships.filter((f) => f.status === 'accepted'),
    [workspace.friendships]
  );
  const incomingRequests = useMemo(
    () =>
      workspace.friendships.filter(
        (f) => f.status === 'pending' && f.recipientUid === verifiedUid
      ),
    [workspace.friendships, verifiedUid]
  );
  const outgoingRequests = useMemo(
    () =>
      workspace.friendships.filter(
        (f) => f.status === 'pending' && f.requesterUid === verifiedUid
      ),
    [workspace.friendships, verifiedUid]
  );

  const circleStats = useMemo(() => {
    let combinedSteps = sharing.shareSteps ? mySteps : 0;
    let activeSharers = 0;
    for (const friendship of acceptedFriendships) {
      const friendUid =
        friendship.participants[0] === verifiedUid
          ? friendship.participants[1]
          : friendship.participants[0];
      const profile = workspace.profilesByUid[friendUid];
      const metrics = workspace.metricsByUid[friendUid];
      if (profile?.shareSteps && metrics) {
        combinedSteps += metrics.steps;
      }
      if (
        profile?.shareSteps ||
        profile?.shareCalories ||
        profile?.shareScreenTime
      ) {
        activeSharers += 1;
      }
    }
    const activeGoalsCount = workspace.sharedGoals.filter(
      (g) => g.status === 'active'
    ).length;
    return {
      combinedSteps,
      activeSharers,
      activeGoalsCount,
    };
  }, [
    acceptedFriendships,
    verifiedUid,
    workspace.profilesByUid,
    workspace.metricsByUid,
    workspace.sharedGoals,
    sharing.shareSteps,
    mySteps,
  ]);

  useEffect(() => {
    if (
      acceptedFriendships.length > 0 &&
      !acceptedFriendships.some((f) => f.pairId === selectedPairId)
    ) {
      setSelectedPairId(acceptedFriendships[0].pairId);
    }
  }, [acceptedFriendships, selectedPairId]);

  const defaultPeriodKey = useMemo(() => {
    if (goalPeriodType === 'week') return getIsoWeekKey(new Date());
    if (goalPeriodType === 'year') return dateKey.slice(0, 4);
    return dateKey.slice(0, 7);
  }, [goalPeriodType, dateKey]);

  const myCode =
    myProfile?.friendCode ||
    (verifiedUid ? deriveDefaultFriendCode(verifiedUid) : 'TD-VERIFY');

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(myCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setStatusMsg(`Your Friend Code is ${myCode}`);
    }
  };

  const handleSearchFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedUid || !lookupInput.trim()) return;
    setSearchingUser(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setFoundTarget(null);
    try {
      const target = await lookupFriendTarget(verifiedUid, lookupInput);
      if (!target) {
        setStatusMsg(
          'No verified Terra Daily account matched that Friend Code or exact email yet. Ask your friend to sign in and verify their email once, then share their TD-... code.'
        );
      } else {
        setFoundTarget(target);
      }
    } catch (err) {
      setErrorMsg(formatFriendlyFriendsError(err, 'Friend lookup failed.'));
    } finally {
      setSearchingUser(false);
    }
  };

  const handleSendRequest = async () => {
    if (!verifiedUid || !foundTarget) return;
    setSendingRequest(true);
    setErrorMsg(null);
    try {
      await sendFriendRequest({
        myUid: verifiedUid,
        myName: myDisplayLabel,
        targetProfile: foundTarget,
      });
      setStatusMsg(
        `Friend request sent to ${foundTarget.displayName}. They will see it in Pending Friend Requests even if they are offline right now.`
      );
      setFoundTarget(null);
      setLookupInput('');
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(
        formatFriendlyFriendsError(err, 'Unable to send friend request.')
      );
    } finally {
      setSendingRequest(false);
    }
  };

  const handleAcceptRequest = async (pairId: string) => {
    setErrorMsg(null);
    try {
      await ensureFreshVerifiedToken().catch(() => false);
      await acceptFriendRequest(pairId, myDisplayLabel);
      setStatusMsg('Friend request accepted!');
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(
        formatFriendlyFriendsError(err, 'Unable to accept request.')
      );
    }
  };

  const handleRemoveFriendship = async (pairId: string) => {
    setErrorMsg(null);
    setConfirmRemovePairId(null);
    try {
      await ensureFreshVerifiedToken().catch(() => false);
      await removeOrDeclineFriendship(pairId);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(
        formatFriendlyFriendsError(err, 'Unable to update friendship.')
      );
    }
  };

  const handleCreateSharedGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedUid || !selectedPairId || !goalTitle.trim()) return;
    const friendship = acceptedFriendships.find(
      (f) => f.pairId === selectedPairId
    );
    if (!friendship) return;

    setCreatingGoal(true);
    setErrorMsg(null);
    try {
      await ensureFreshVerifiedToken().catch(() => false);
      await createSharedGoal({
        myUid: verifiedUid,
        friendshipPairId: friendship.pairId,
        participants: friendship.participants,
        title: goalTitle,
        periodType: goalPeriodType,
        periodKey: defaultPeriodKey,
        targetDescription: goalTarget,
      });
      setGoalTitle('');
      setGoalTarget('');
      setStatusMsg('Shared goal added for both of you!');
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(
        formatFriendlyFriendsError(err, 'Unable to create shared goal.')
      );
    } finally {
      setCreatingGoal(false);
    }
  };

  const handleUpdateSharedProgress = async (
    goal: SharedGoal,
    myProgressPct: number,
    status?: 'active' | 'completed'
  ) => {
    if (!verifiedUid) return;
    setErrorMsg(null);
    const amILow = verifiedUid === goal.participants[0];
    const previousGoals = workspace.sharedGoals;
    setWorkspace((prev) => ({
      ...prev,
      sharedGoals: prev.sharedGoals.map((g) => {
        if (g.goalId !== goal.goalId) return g;
        return {
          ...g,
          progressLow: amILow ? myProgressPct : g.progressLow,
          progressHigh: amILow ? g.progressHigh : myProgressPct,
          status: status ?? g.status,
        };
      }),
    }));
    try {
      await ensureFreshVerifiedToken().catch(() => false);
      await updateMySharedGoalProgress({
        myUid: verifiedUid,
        goal,
        myProgressPct,
        status,
      });
    } catch (err) {
      setWorkspace((prev) => ({ ...prev, sharedGoals: previousGoals }));
      setErrorMsg(
        formatFriendlyFriendsError(err, 'Unable to update shared goal.')
      );
    }
  };

  const handleSendNudge = async (goal: SharedGoal) => {
    if (!verifiedUid) return;
    const msg = (nudgeDrafts[goal.goalId] || '').trim();
    if (!msg) return;
    setErrorMsg(null);
    try {
      await ensureFreshVerifiedToken().catch(() => false);
      await updateMySharedGoalProgress({
        myUid: verifiedUid,
        goal,
        nudgeMessage: `${myDisplayLabel}: ${msg}`,
      });
      setNudgeDrafts((prev) => ({ ...prev, [goal.goalId]: '' }));
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(formatFriendlyFriendsError(err, 'Unable to send nudge.'));
    }
  };

  const handleQuickCheer = async (
    friendship: FriendshipRecord,
    friendName: string,
    cheerText: string
  ) => {
    if (!verifiedUid) return;
    setErrorMsg(null);
    setCheeringPairId(friendship.pairId);
    try {
      await ensureFreshVerifiedToken().catch(() => false);
      const existingGoal =
        workspace.sharedGoals.find(
          (g) =>
            g.friendshipPairId === friendship.pairId && g.status === 'active'
        ) ??
        workspace.sharedGoals.find(
          (g) => g.friendshipPairId === friendship.pairId
        );

      const targetGoal =
        existingGoal ??
        (await createSharedGoal({
          myUid: verifiedUid,
          friendshipPairId: friendship.pairId,
          participants: friendship.participants,
          title: 'Daily Steps & Wellness Cheer',
          periodType: 'week',
          periodKey: getIsoWeekKey(new Date()),
          targetDescription: 'Keep each other moving and accountable this week.',
        }));

      await updateMySharedGoalProgress({
        myUid: verifiedUid,
        goal: targetGoal,
        nudgeMessage: `${myDisplayLabel}: ${cheerText}`,
      });
      setStatusMsg(`Sent "${cheerText}" to ${friendName}!`);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(formatFriendlyFriendsError(err, 'Unable to send cheer.'));
    } finally {
      setCheeringPairId(null);
    }
  };

  const handleDeleteSharedGoal = async (goalId: string) => {
    setErrorMsg(null);
    try {
      await ensureFreshVerifiedToken().catch(() => false);
      await deleteSharedGoal(goalId);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(
        formatFriendlyFriendsError(err, 'Unable to delete shared goal.')
      );
    }
  };

  if (!user || !user.emailVerified) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
            Friends &amp; Shared Accountability
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Connect with friends, plan weekly, monthly, or yearly goals together, and optionally share your calories, steps, or screen balance to keep each other moving.
          </p>
        </div>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-6 sm:p-8 max-w-2xl space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-emerald-500 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                {!user
                  ? 'Sign in to add friends & share goals'
                  : 'Verify your email to unlock Friends'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {!user
                  ? 'Friends uses verified Terra Daily accounts so requests stay consensual and private metrics are only visible when both people accept and opt in.'
                  : 'Please verify your email address in Cloud Sync / Settings so your Friend Code and private sharing controls can sync safely.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            {!user ? (
              <button
                type="button"
                onClick={onRequireSignIn}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                Sign In or Create Account
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequireEmailVerification}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                Open Email Verification
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  const sharedCount = [
    sharing.shareCalories,
    sharing.shareSteps,
    sharing.shareScreenTime,
  ].filter(Boolean).length;

  const toolSpaces = useMemo<ToolSpaceItem<FriendsToolSpace>[]>(
    () => [
      {
        id: 'feed',
        title: 'Accountability Circle',
        description:
          'Check friends’ steps, calories, and screen balance, or send quick cheers.',
        artwork: 'circle_feed',
        statText: `${acceptedFriendships.length} friends`,
        tone: 'emerald',
      },
      {
        id: 'goals',
        title: 'Shared Goals',
        description:
          'Plan weekly, monthly, or yearly challenges together and send nudges.',
        artwork: 'circle_goals',
        statText: `${circleStats.activeGoalsCount} running`,
        tone: 'indigo',
      },
      {
        id: 'find',
        title: 'Find & Requests',
        description:
          'Look up a friend by Friend Code or email and manage invitations.',
        artwork: 'circle_find',
        statText: `${incomingRequests.length} incoming`,
        tone: 'amber',
      },
      {
        id: 'privacy',
        title: 'Sharing & Friend Code',
        description:
          'Copy your Friend Code and pick which metrics accepted friends can view.',
        artwork: 'circle_privacy',
        statText: `${sharedCount}/3 shared`,
        tone: 'sky',
      },
    ],
    [
      acceptedFriendships.length,
      circleStats.activeGoalsCount,
      incomingRequests.length,
      sharedCount,
    ]
  );

  const activeSpaceMeta =
    toolSpaces.find((space) => space.id === activeSpace) ?? null;

  const alertBanners = (
    <>
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dismiss error"
            className="p-1 rounded hover:bg-rose-500/15"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Dismiss status message"
            className="p-1 rounded hover:bg-emerald-500/15"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-6">
      {!activeSpaceMeta ? (
        <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            Friends, Motivation &amp; Shared Goals
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Team up with friends, cheer each other on with live progress rings, and chase weekly, monthly, or yearly challenges side by side.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadWorkspace()}
          disabled={loading}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 self-start sm:self-auto transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Refreshing...' : 'Refresh Circle'}</span>
        </button>
      </div>

      {loading && acceptedFriendships.length === 0 ? (
        <div className="space-y-3">
          <SageLoadingMotion
            variant="inline"
            message="Loading your Friends Circle..."
          />
          <FriendsCircleSkeleton />
        </div>
      ) : loading ? (
        <SageLoadingMotion
          variant="inline"
          message="Refreshing your Friends Circle..."
        />
      ) : null}

      {/* Motivation Circle Pulse Strip */}
      <section className="rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-sky-500/8 to-indigo-500/10 backdrop-blur-md p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Motivation Circle</span>
            </div>
            <div className="mt-1 font-display text-2xl font-extrabold text-slate-900 dark:text-slate-50 tabular-nums">
              {acceptedFriendships.length} active{' '}
              {acceptedFriendships.length === 1 ? 'friend' : 'friends'}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {circleStats.activeSharers > 0
                ? `${circleStats.activeSharers} sharing live telemetry today`
                : 'Invite friends or opt in below to spark live check-ins'}
            </p>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
              Combined Circle Steps Today
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              {circleStats.combinedSteps.toLocaleString()}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Your steps + friends sharing step progress
            </p>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              Shared Challenges
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              {circleStats.activeGoalsCount} running
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {workspace.sharedGoals.length} total plans created together
            </p>
          </div>
        </div>
      </section>

      {alertBanners}

      <ToolSpaceLauncherGrid
        heading="Friends Circle Spaces"
        subheading="Open any space below to check on friends, plan shared goals, add someone new, or adjust sharing."
        items={toolSpaces}
        onSelect={(id) => setActiveSpace(id)}
      />
        </>
      ) : (
        <ToolSpaceShell
          activeTool={activeSpaceMeta}
          items={toolSpaces}
          parentTab="friends"
          onSelectTool={(id) => setActiveSpace(id)}
          onBack={() => setActiveSpace(null)}
          backLabel="Back to Circle Summary"
        >
          {alertBanners}

          {activeSpaceMeta.id === 'privacy' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <div
                style={{ backgroundColor: settings.avatarColor || '#10B981' }}
                className="w-11 h-11 rounded-full text-white font-display font-bold text-base flex items-center justify-center shrink-0"
              >
                {myDisplayLabel.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 truncate">
                  {myDisplayLabel}
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Your Transparency &amp; Friend Code
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Share this code with friends
              </div>
              <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {myCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 shrink-0"
            >
              {copiedCode ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              {sharing.shareCalories || sharing.shareSteps || sharing.shareScreenTime ? (
                <Eye className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>What Accepted Friends Can See Today</span>
            </div>

            <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Calorie Intake &amp; Burn
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  {sharing.shareCalories
                    ? `Visible: ${myCaloriesTaken} kcal in · ${myCaloriesBurnt} kcal out`
                    : 'Private (hidden from friends)'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={sharing.shareCalories}
                onChange={(e) =>
                  onUpdateSharing({
                    ...sharing,
                    shareCalories: e.target.checked,
                  })
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
            </label>

            <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Daily Steps &amp; Goal Progress
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  {sharing.shareSteps
                    ? `Visible: ${mySteps.toLocaleString()} / ${settings.dailyStepGoal.toLocaleString()} steps`
                    : 'Private (hidden from friends)'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={sharing.shareSteps}
                onChange={(e) =>
                  onUpdateSharing({
                    ...sharing,
                    shareSteps: e.target.checked,
                  })
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
            </label>

            <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Daily Screen Time
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  {sharing.shareScreenTime
                    ? `Visible: ${formatDuration(myScreenMinutes)} logged`
                    : 'Private (hidden from friends)'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={sharing.shareScreenTime}
                onChange={(e) =>
                  onUpdateSharing({
                    ...sharing,
                    shareScreenTime: e.target.checked,
                  })
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
            </label>
          </div>
        </section>
          )}

          {activeSpaceMeta.id === 'find' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-500" />
              <span>Find &amp; Add Friends</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Enter a friend&apos;s Terra Daily Friend Code (e.g., TD-AB12CD) or exact verified email. Requests work even if they are offline—once they accept, you&apos;re connected.
            </p>
          </div>

          <form onSubmit={handleSearchFriend} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Enter Friend Code (TD-...) or exact email"
                aria-label="Friend code or email"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={searchingUser || !lookupInput.trim()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50 shrink-0"
            >
              {searchingUser ? 'Looking up...' : 'Find User'}
            </button>
          </form>

          {foundTarget && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  style={{ backgroundColor: foundTarget.avatarColor || '#10B981' }}
                  className="w-9 h-9 rounded-full text-white font-display font-bold text-xs flex items-center justify-center shrink-0"
                >
                  {foundTarget.displayName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {foundTarget.displayName}{' '}
                    <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                      · {foundTarget.friendCode}
                    </span>
                  </div>
                  {foundTarget.bio && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      {foundTarget.bio}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSendRequest()}
                disabled={sendingRequest}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {sendingRequest ? 'Sending...' : 'Send Friend Request'}
              </button>
            </div>
          )}

          {/* Incoming & Outgoing Requests */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span>Pending Friend Requests</span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {incomingRequests.length} incoming · {outgoingRequests.length} sent
              </span>
            </div>

            {incomingRequests.length === 0 && outgoingRequests.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No pending requests right now. Share your Friend Code or search above to connect with friends.
              </p>
            ) : (
              <div className="space-y-2">
                {incomingRequests.map((req) => (
                  <div
                    key={req.pairId}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {req.requesterName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Wants to connect &amp; plan goals with you
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleAcceptRequest(req.pairId)}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveFriendship(req.pairId)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}

                {outgoingRequests.map((req) => (
                  <div
                    key={req.pairId}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {req.recipientName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Invitation sent · waiting for acceptance
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveFriendship(req.pairId)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500 shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
          )}

          {activeSpaceMeta.id === 'feed' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-500" />
              <span>Your Accountability Circle</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Live progress rings, calorie balance, screen balance, and 1-tap cheers for friends who opt in.
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {acceptedFriendships.length} friend{acceptedFriendships.length === 1 ? '' : 's'}
          </span>
        </div>

        {acceptedFriendships.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No accepted friends yet. Send or accept a friend request above to start sharing progress and planning goals together.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {acceptedFriendships.map((friendship) => {
              const friendUid =
                friendship.participants[0] === verifiedUid
                  ? friendship.participants[1]
                  : friendship.participants[0];
              const profile = workspace.profilesByUid[friendUid];
              const metrics = workspace.metricsByUid[friendUid];
              const friendName =
                profile?.displayName ||
                (friendship.requesterUid === friendUid
                  ? friendship.requesterName
                  : friendship.recipientName);
              const friendStepPct =
                profile?.shareSteps && metrics && metrics.stepGoal > 0
                  ? Math.min(
                      100,
                      Math.round((metrics.steps / metrics.stepGoal) * 100)
                    )
                  : 0;
              const ringCircumference = 2 * Math.PI * 19;
              const ringOffset =
                ringCircumference - (friendStepPct / 100) * ringCircumference;
              const burnPct =
                profile?.shareCalories && metrics
                  ? Math.min(
                      100,
                      Math.round(
                        (metrics.caloriesBurnt /
                          Math.max(1, metrics.caloriesTaken || 2000)) *
                          100
                      )
                    )
                  : 0;
              const screenBalancePct =
                profile?.shareScreenTime && metrics
                  ? Math.min(100, Math.round((metrics.screenMinutes / 240) * 100))
                  : 0;
              const isCheering = cheeringPairId === friendship.pairId;

              return (
                <article
                  key={friendship.pairId}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 p-4 sm:p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        style={{
                          backgroundColor: profile?.avatarColor || '#0EA5E9',
                        }}
                        className="w-11 h-11 rounded-full text-white font-display font-bold text-sm flex items-center justify-center shrink-0"
                      >
                        {friendName.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 truncate">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="truncate">{friendName}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {profile?.friendCode || deriveDefaultFriendCode(friendUid)}
                          {metrics?.dateKey ? ` · ${metrics.dateKey}` : ''}
                        </div>
                        {profile?.bio && (
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
                            {profile.bio}
                          </p>
                        )}
                      </div>
                    </div>

                    {confirmRemovePairId === friendship.pairId ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleRemoveFriendship(friendship.pairId)
                          }
                          className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemovePairId(null)}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
                        >
                          Keep
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemovePairId(friendship.pairId)}
                        className="text-[11px] font-medium text-slate-400 hover:text-rose-500 shrink-0"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  {/* Opt-In Telemetry Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {/* Calories */}
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-3 flex flex-col justify-between">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5 text-amber-500" />
                        <span>Calories</span>
                      </div>
                      {profile?.shareCalories && metrics ? (
                        <div className="mt-2 space-y-1.5">
                          <div className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100">
                            {metrics.caloriesTaken.toLocaleString()} in ·{' '}
                            {metrics.caloriesBurnt.toLocaleString()} out
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              style={{ width: `${burnPct}%` }}
                              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500"
                            />
                          </div>
                          {metrics.mealHighlight && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {metrics.mealHighlight}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-2 text-[11px] text-slate-400">
                          Hidden by privacy
                        </div>
                      )}
                    </div>

                    {/* Steps with Radial Progress Ring */}
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <Footprints className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Steps</span>
                        </div>
                        {profile?.shareSteps && metrics ? (
                          <div className="mt-1.5">
                            <div className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100">
                              {metrics.steps.toLocaleString()}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              of {(metrics.stepGoal / 1000).toFixed(0)}k goal
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 text-[11px] text-slate-400">
                            Hidden by privacy
                          </div>
                        )}
                      </div>

                      {profile?.shareSteps && metrics && (
                        <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
                          <svg
                            viewBox="0 0 48 48"
                            className="w-11 h-11 -rotate-90"
                            aria-hidden="true"
                          >
                            <circle
                              cx="24"
                              cy="24"
                              r="19"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="4"
                              className="text-slate-100 dark:text-slate-800"
                            />
                            <circle
                              cx="24"
                              cy="24"
                              r="19"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="4"
                              strokeLinecap="round"
                              strokeDasharray={ringCircumference}
                              strokeDashoffset={ringOffset}
                              className="text-emerald-500 transition-all duration-500"
                            />
                          </svg>
                          <span className="absolute font-mono tabular-nums text-[10px] font-bold text-slate-900 dark:text-slate-100">
                            {friendStepPct}%
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Screen Balance */}
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-3 flex flex-col justify-between">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <MonitorSmartphone className="w-3.5 h-3.5 text-sky-500" />
                        <span>Screen Time</span>
                      </div>
                      {profile?.shareScreenTime && metrics ? (
                        <div className="mt-2 space-y-1.5">
                          <div className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100">
                            {formatDuration(metrics.screenMinutes)}
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              style={{ width: `${screenBalancePct}%` }}
                              className={`h-full rounded-full ${
                                metrics.screenMinutes > 240
                                  ? 'bg-rose-500'
                                  : 'bg-sky-500'
                              }`}
                            />
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {metrics.screenMinutes <= 240 ? 'Balanced' : 'Heavy screen day'}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-2 text-[11px] text-slate-400">
                          Hidden by privacy
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Cheers + Plan Goal Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {QUICK_CHEERS.map((cheer) => (
                        <button
                          key={cheer}
                          type="button"
                          disabled={isCheering}
                          onClick={() =>
                            void handleQuickCheer(friendship, friendName, cheer)
                          }
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/8 hover:bg-emerald-500/18 disabled:opacity-50 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors"
                        >
                          {cheer}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPairId(friendship.pairId);
                        setActiveSpace('goals');
                      }}
                      className="min-h-[34px] px-3 py-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 transition-colors shrink-0"
                    >
                      <Target className="w-3.5 h-3.5" />
                      <span>Plan Shared Goal</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
          )}

          {activeSpaceMeta.id === 'goals' && (
            <section
              id="shared-goals-board"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5"
            >
        <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Target className="w-4 h-4 text-indigo-500" />
            <span>Shared Goals With Friends</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Team up on a weekly, monthly, or yearly challenge, track your progress side-by-side, and send encouragement nudges.
          </p>
        </div>

        {acceptedFriendships.length > 0 && (
          <form onSubmit={handleCreateSharedGoal} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <select
                value={selectedPairId}
                onChange={(e) => setSelectedPairId(e.target.value)}
                aria-label="Choose friend for shared goal"
                className="sm:col-span-3 min-h-[42px] px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {acceptedFriendships.map((f) => {
                  const friendUid =
                    f.participants[0] === verifiedUid
                      ? f.participants[1]
                      : f.participants[0];
                  const name =
                    workspace.profilesByUid[friendUid]?.displayName ||
                    (f.requesterUid === friendUid
                      ? f.requesterName
                      : f.recipientName);
                  return (
                    <option key={f.pairId} value={f.pairId}>
                      With {name}
                    </option>
                  );
                })}
              </select>

              <select
                value={goalPeriodType}
                onChange={(e) =>
                  setGoalPeriodType(
                    e.target.value as 'week' | 'month' | 'year'
                  )
                }
                aria-label="Shared goal period"
                className="sm:col-span-2 min-h-[42px] px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
              </select>

              <input
                type="text"
                required
                maxLength={140}
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="Shared goal (e.g., Stay under 2,200 kcal & hit 10k steps)"
                aria-label="Shared goal title"
                className="sm:col-span-7 min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                maxLength={240}
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder={`Target details for ${defaultPeriodKey} (optional)`}
                aria-label="Shared goal target details"
                className="flex-1 min-h-[40px] px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={creatingGoal || !goalTitle.trim()}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{creatingGoal ? 'Creating...' : 'Create Shared Goal'}</span>
              </button>
            </div>
          </form>
        )}

        {workspace.sharedGoals.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {acceptedFriendships.length === 0
              ? 'Add at least one friend above to start planning shared goals together.'
              : 'No shared goals yet. Create one above to stay accountable together.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {workspace.sharedGoals.map((goal) => {
              const amILow = verifiedUid === goal.participants[0];
              const friendUid = amILow
                ? goal.participants[1]
                : goal.participants[0];
              const friendName =
                workspace.profilesByUid[friendUid]?.displayName || 'Friend';
              const myProgress = amILow ? goal.progressLow : goal.progressHigh;
              const friendProgress = amILow
                ? goal.progressHigh
                : goal.progressLow;
              const displayedMyProgress =
                progressDrafts[goal.goalId] ?? myProgress;
              const leaderLabel =
                displayedMyProgress === friendProgress
                  ? 'Neck and neck'
                  : displayedMyProgress > friendProgress
                  ? 'You lead'
                  : `${friendName} leads`;

              const commitSharedProgress = () => {
                const draftVal = progressDrafts[goal.goalId];
                if (draftVal === undefined) return;
                setProgressDrafts((prev) => {
                  const next = { ...prev };
                  delete next[goal.goalId];
                  return next;
                });
                if (draftVal === myProgress) return;
                void handleUpdateSharedProgress(
                  goal,
                  draftVal,
                  draftVal >= 100 && friendProgress >= 100
                    ? 'completed'
                    : 'active'
                );
              };

              return (
                <article
                  key={goal.goalId}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 p-4 sm:p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        With {friendName} · {goal.periodType.toUpperCase()} ·{' '}
                        {goal.periodKey} ·{' '}
                        <span
                          className={
                            goal.status === 'completed'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-indigo-600 dark:text-indigo-400 font-semibold'
                          }
                        >
                          {goal.status === 'completed' ? 'Completed' : leaderLabel}
                        </span>
                      </div>
                      <h3 className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                        {goal.title}
                      </h3>
                      {goal.targetDescription && (
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {goal.targetDescription}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSharedGoal(goal.goalId)}
                      aria-label={`Delete shared goal ${goal.title}`}
                      className="min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* You vs Friend Visual Race Bars */}
                  <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/85 dark:bg-slate-950/60 p-3 space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          You
                        </span>
                        <span className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                          {displayedMyProgress}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mb-1.5">
                        <div
                          style={{ width: `${displayedMyProgress}%` }}
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-all"
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={displayedMyProgress}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setProgressDrafts((prev) => ({
                            ...prev,
                            [goal.goalId]: val,
                          }));
                        }}
                        onPointerUp={commitSharedProgress}
                        onTouchEnd={commitSharedProgress}
                        onKeyUp={commitSharedProgress}
                        onBlur={commitSharedProgress}
                        aria-label={`Your progress for ${goal.title}`}
                        className="w-full accent-indigo-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-slate-600 dark:text-slate-400">
                          {friendName}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                          {friendProgress}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${friendProgress}%` }}
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  {goal.lastNudgeMessage && (
                    <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-900 dark:text-indigo-200">
                      {goal.lastNudgeMessage}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                    <input
                      type="text"
                      maxLength={200}
                      value={nudgeDrafts[goal.goalId] || ''}
                      onChange={(e) =>
                        setNudgeDrafts((prev) => ({
                          ...prev,
                          [goal.goalId]: e.target.value,
                        }))
                      }
                      placeholder={`Push ${friendName} on...`}
                      aria-label={`Send encouragement note to ${friendName}`}
                      className="flex-1 min-h-[36px] px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSendNudge(goal)}
                      disabled={!(nudgeDrafts[goal.goalId] || '').trim()}
                      className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0"
                    >
                      <Send className="w-3 h-3" />
                      <span>Nudge</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
          )}
        </ToolSpaceShell>
      )}
    </div>
  );
}
