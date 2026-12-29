import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  ensureFreshVerifiedToken,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { isOfflineOrTransientSyncError } from './firestoreRetryPolicy';
import { formatDateKey } from '../lib/seedData';
import {
  FriendProfile,
  FriendSharingPreferences,
  FriendshipRecord,
  SharedFriendMetrics,
  SharedGoal,
} from '../types/telemetry';

export function formatFriendlyFriendsError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw) as {
      error?: string;
      authInfo?: { emailVerified?: boolean | null };
    };
    if (parsed.authInfo?.emailVerified === false) {
      return 'Verify your email address in Cloud Sync / Settings first, then refresh Friends.';
    }
    if (parsed.error) {
      if (parsed.error.toLowerCase().includes('permission')) {
        return 'Missing or insufficient permissions for Friends. Make sure your email is verified and tap Refresh Friends.';
      }
      return parsed.error;
    }
  } catch {
    // Non-JSON message
  }
  return raw || fallback;
}

export function canonicalPairId(uidA: string, uidB: string): {
  uidLow: string;
  uidHigh: string;
  pairId: string;
  participants: [string, string];
} {
  const [uidLow, uidHigh] = uidA < uidB ? [uidA, uidB] : [uidB, uidA];
  return {
    uidLow,
    uidHigh,
    pairId: `${uidLow}_${uidHigh}`,
    participants: [uidLow, uidHigh],
  };
}

export function deriveDefaultFriendCode(uid: string): string {
  const clean = uid
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 8)
    .toUpperCase()
    .padEnd(6, 'X');
  return `TD-${clean}`.slice(0, 24);
}

export async function sha256Hex(raw: string): Promise<string> {
  const normalized = raw.trim().toLowerCase();
  const bytes = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function cleanFriendCode(code: string, uid: string): string {
  const upper = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (upper.length >= 4 && upper.length <= 24) return upper;
  return deriveDefaultFriendCode(uid);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export async function ensureMyFriendRegistration(params: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  nickname?: string;
  avatarColor?: string;
  bio?: string;
  sharing: FriendSharingPreferences;
}): Promise<FriendProfile> {
  const { uid, email, displayName, nickname, avatarColor, bio, sharing } = params;
  await ensureFreshVerifiedToken().catch(() => false);

  const safeDisplayName =
    (nickname || displayName || 'Terra Friend').trim().slice(0, 64) || 'Terra Friend';
  const safeNickname = (nickname || '').trim().slice(0, 40);
  const safeAvatar =
    avatarColor && avatarColor.trim().length >= 4 && avatarColor.trim().length <= 16
      ? avatarColor.trim()
      : '#10B981';
  const safeBio = (bio || '').trim().slice(0, 200);
  let friendCode = deriveDefaultFriendCode(uid);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Failed to get document because the client is offline.');
  }

  const profileRef = doc(db, 'friendProfiles', uid);
  const profilePath = `friendProfiles/${uid}`;
  let existingSnap;
  try {
    existingSnap = await getDoc(profileRef);
  } catch (error) {
    if (isOfflineOrTransientSyncError(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, profilePath);
  }
  try {
    if (!existingSnap.exists()) {
      await setDoc(profileRef, {
        uid,
        displayName: safeDisplayName,
        nickname: safeNickname,
        avatarColor: safeAvatar,
        friendCode,
        bio: safeBio,
        shareCalories: Boolean(sharing.shareCalories),
        shareSteps: Boolean(sharing.shareSteps),
        shareScreenTime: Boolean(sharing.shareScreenTime),
        updatedAt: serverTimestamp(),
      });
    } else {
      friendCode = cleanFriendCode(
        String(existingSnap.data()?.friendCode || friendCode),
        uid
      );
      await updateDoc(profileRef, {
        displayName: safeDisplayName,
        nickname: safeNickname,
        avatarColor: safeAvatar,
        friendCode,
        bio: safeBio,
        shareCalories: Boolean(sharing.shareCalories),
        shareSteps: Boolean(sharing.shareSteps),
        shareScreenTime: Boolean(sharing.shareScreenTime),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineOrTransientSyncError(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  // Register friend code lookup index (recover cleanly if rare collision exists)
  let activeCode = friendCode;
  const codeRef = doc(db, 'friendCodes', activeCode);
  const codePath = `friendCodes/${activeCode}`;
  let codeSnap;
  try {
    codeSnap = await getDoc(codeRef);
  } catch (error) {
    if (isOfflineOrTransientSyncError(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, codePath);
  }
  try {
    if (!codeSnap.exists()) {
      await setDoc(codeRef, {
        code: activeCode,
        uid,
        displayName: safeDisplayName,
        updatedAt: serverTimestamp(),
      });
    } else if (codeSnap.data()?.uid === uid) {
      await updateDoc(codeRef, {
        displayName: safeDisplayName,
        updatedAt: serverTimestamp(),
      });
    } else {
      const fallbackSuffix = uid.replace(/[^a-zA-Z0-9]/g, '').slice(-3).toUpperCase() || '01';
      const fallbackCode = `${activeCode.slice(0, 19)}${fallbackSuffix}`;
      const fallbackSnap = await getDoc(doc(db, 'friendCodes', fallbackCode));
      if (!fallbackSnap.exists() || fallbackSnap.data()?.uid === uid) {
        await setDoc(doc(db, 'friendCodes', fallbackCode), {
          code: fallbackCode,
          uid,
          displayName: safeDisplayName,
          updatedAt: serverTimestamp(),
        });
        await updateDoc(profileRef, {
          friendCode: fallbackCode,
          updatedAt: serverTimestamp(),
        });
        activeCode = fallbackCode;
      }
    }
  } catch (error) {
    if (isOfflineOrTransientSyncError(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, codePath);
  }

  // Register zero-PII SHA-256 email hash index so friends can also search by exact email.
  // Non-fatal if an older/uncleaned account previously held this email hash; Friend Code still works.
  if (email && email.includes('@')) {
    try {
      const emailHash = await sha256Hex(email);
      const emailRef = doc(db, 'friendEmailIndex', emailHash);
      const emailSnap = await getDoc(emailRef);
      if (!emailSnap.exists()) {
        await setDoc(emailRef, {
          emailHash,
          uid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal: Friend Code lookup remains active
    }
  }

  return {
    uid,
    displayName: safeDisplayName,
    nickname: safeNickname,
    avatarColor: safeAvatar,
    friendCode: activeCode,
    bio: safeBio,
    shareCalories: Boolean(sharing.shareCalories),
    shareSteps: Boolean(sharing.shareSteps),
    shareScreenTime: Boolean(sharing.shareScreenTime),
  };
}

export async function syncMySharedMetrics(params: {
  uid: string;
  dateKey: string;
  sharing: FriendSharingPreferences;
  caloriesTaken: number;
  caloriesBurnt: number;
  steps: number;
  stepGoal: number;
  screenMinutes: number;
  mealHighlight: string;
}): Promise<void> {
  const {
    uid,
    dateKey,
    sharing,
    caloriesTaken,
    caloriesBurnt,
    steps,
    stepGoal,
    screenMinutes,
    mealHighlight,
  } = params;

  await ensureFreshVerifiedToken().catch(() => false);

  const safeDateKey = /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
    ? dateKey
    : formatDateKey(new Date());

  const metricRef = doc(db, 'friendProfiles', uid, 'sharedMetrics', 'latest');
  const metricPath = `friendProfiles/${uid}/sharedMetrics/latest`;

  const payload = {
    ownerId: uid,
    dateKey: safeDateKey,
    caloriesTaken: sharing.shareCalories
      ? Math.round(clamp(caloriesTaken, 0, 50000))
      : 0,
    caloriesBurnt: sharing.shareCalories
      ? Math.round(clamp(caloriesBurnt, 0, 50000))
      : 0,
    steps: sharing.shareSteps ? Math.round(clamp(steps, 0, 250000)) : 0,
    stepGoal: Math.round(clamp(stepGoal, 1000, 100000)),
    screenMinutes: sharing.shareScreenTime
      ? Math.round(clamp(screenMinutes, 0, 1440))
      : 0,
    mealHighlight: sharing.shareCalories ? mealHighlight.trim().slice(0, 140) : '',
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(metricRef);
    if (!snap.exists()) {
      await setDoc(metricRef, payload);
    } else {
      await updateDoc(metricRef, {
        dateKey: payload.dateKey,
        caloriesTaken: payload.caloriesTaken,
        caloriesBurnt: payload.caloriesBurnt,
        steps: payload.steps,
        stepGoal: payload.stepGoal,
        screenMinutes: payload.screenMinutes,
        mealHighlight: payload.mealHighlight,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, metricPath);
  }
}

export async function lookupFriendTarget(
  myUid: string,
  rawQuery: string
): Promise<FriendProfile | null> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;

  await ensureFreshVerifiedToken().catch(() => false);

  let targetUid: string | null = null;

  if (trimmed.includes('@')) {
    const emailHash = await sha256Hex(trimmed);
    const emailSnap = await getDoc(doc(db, 'friendEmailIndex', emailHash));
    if (emailSnap.exists()) {
      const uidVal = emailSnap.data()?.uid;
      if (typeof uidVal === 'string') targetUid = uidVal;
    }
  } else {
    const candidateCode = trimmed.replace(/\s+/g, '').toUpperCase();
    if (/^[A-Z0-9_-]{4,24}$/.test(candidateCode)) {
      const codeSnap = await getDoc(doc(db, 'friendCodes', candidateCode));
      if (codeSnap.exists()) {
        const uidVal = codeSnap.data()?.uid;
        if (typeof uidVal === 'string') targetUid = uidVal;
      }
    }
    if (!targetUid && /^[a-zA-Z0-9_-]{8,128}$/.test(trimmed)) {
      targetUid = trimmed;
    }
  }

  if (!targetUid) return null;
  if (targetUid === myUid) {
    throw new Error('That friend code belongs to your own Terra Daily account.');
  }

  const profSnap = await getDoc(doc(db, 'friendProfiles', targetUid));
  if (!profSnap.exists()) return null;
  const d = profSnap.data();
  return {
    uid: d.uid,
    displayName: d.displayName || 'Terra Friend',
    nickname: typeof d.nickname === 'string' ? d.nickname : '',
    avatarColor: typeof d.avatarColor === 'string' ? d.avatarColor : '#10B981',
    friendCode: typeof d.friendCode === 'string' ? d.friendCode : deriveDefaultFriendCode(d.uid),
    bio: typeof d.bio === 'string' ? d.bio : '',
    shareCalories: Boolean(d.shareCalories),
    shareSteps: Boolean(d.shareSteps),
    shareScreenTime: Boolean(d.shareScreenTime),
  };
}

export async function sendFriendRequest(params: {
  myUid: string;
  myName: string;
  targetProfile: FriendProfile;
}): Promise<FriendshipRecord> {
  const { myUid, myName, targetProfile } = params;
  await ensureFreshVerifiedToken().catch(() => false);

  const { uidLow, uidHigh, pairId, participants } = canonicalPairId(
    myUid,
    targetProfile.uid
  );
  const ref = doc(db, 'friendships', pairId);
  const path = `friendships/${pairId}`;

  const existing = await getDoc(ref);
  if (existing.exists()) {
    const status = existing.data()?.status;
    if (status === 'accepted') {
      throw new Error(`You and ${targetProfile.displayName} are already friends.`);
    }
    if (existing.data()?.requesterUid && existing.data()?.requesterUid !== myUid) {
      throw new Error(
        `${targetProfile.displayName} already sent you a friend request! Check Pending Friend Requests below and tap Accept.`
      );
    }
    throw new Error(`A friend request with ${targetProfile.displayName} is already pending.`);
  }

  const requesterName = (myName || 'Terra Friend').trim().slice(0, 64) || 'Terra Friend';
  const recipientName =
    (targetProfile.displayName || 'Terra Friend').trim().slice(0, 64) || 'Terra Friend';

  try {
    await setDoc(ref, {
      pairId,
      uidLow,
      uidHigh,
      participants,
      requesterUid: myUid,
      recipientUid: targetProfile.uid,
      requesterName,
      recipientName,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    pairId,
    uidLow,
    uidHigh,
    participants,
    requesterUid: myUid,
    recipientUid: targetProfile.uid,
    requesterName,
    recipientName,
    status: 'pending',
  };
}

export async function acceptFriendRequest(
  pairId: string,
  recipientName: string
): Promise<void> {
  const path = `friendships/${pairId}`;
  const safeName = (recipientName || 'Terra Friend').trim().slice(0, 64) || 'Terra Friend';
  try {
    await updateDoc(doc(db, 'friendships', pairId), {
      status: 'accepted',
      recipientName: safeName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeOrDeclineFriendship(pairId: string): Promise<void> {
  const path = `friendships/${pairId}`;
  try {
    await deleteDoc(doc(db, 'friendships', pairId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface FriendsWorkspaceData {
  friendships: FriendshipRecord[];
  profilesByUid: Record<string, FriendProfile>;
  metricsByUid: Record<string, SharedFriendMetrics>;
  sharedGoals: SharedGoal[];
}

export async function fetchFriendsWorkspace(
  myUid: string
): Promise<FriendsWorkspaceData> {
  const friendships: FriendshipRecord[] = [];
  const friendshipsPath = 'friendships';
  try {
    const fQuery = query(
      collection(db, friendshipsPath),
      where('participants', 'array-contains', myUid),
      limit(50)
    );
    const fSnap = await getDocs(fQuery);
    fSnap.forEach((docSnap) => {
      const d = docSnap.data();
      if (!Array.isArray(d.participants) || d.participants.length !== 2) return;
      friendships.push({
        pairId: d.pairId,
        uidLow: d.uidLow,
        uidHigh: d.uidHigh,
        participants: [d.participants[0], d.participants[1]],
        requesterUid: d.requesterUid,
        recipientUid: d.recipientUid,
        requesterName: d.requesterName || 'Friend',
        recipientName: d.recipientName || 'Friend',
        status: d.status === 'accepted' ? 'accepted' : 'pending',
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, friendshipsPath);
  }

  const profilesByUid: Record<string, FriendProfile> = {};
  const metricsByUid: Record<string, SharedFriendMetrics> = {};

  const friendUids = Array.from(
    new Set(
      friendships.map((f) =>
        f.participants[0] === myUid ? f.participants[1] : f.participants[0]
      )
    )
  );

  await Promise.all(
    friendUids.map(async (friendUid) => {
      try {
        const profSnap = await getDoc(doc(db, 'friendProfiles', friendUid));
        if (profSnap.exists()) {
          const d = profSnap.data();
          profilesByUid[friendUid] = {
            uid: d.uid,
            displayName: d.displayName || 'Terra Friend',
            nickname: typeof d.nickname === 'string' ? d.nickname : '',
            avatarColor: typeof d.avatarColor === 'string' ? d.avatarColor : '#10B981',
            friendCode:
              typeof d.friendCode === 'string'
                ? d.friendCode
                : deriveDefaultFriendCode(friendUid),
            bio: typeof d.bio === 'string' ? d.bio : '',
            shareCalories: Boolean(d.shareCalories),
            shareSteps: Boolean(d.shareSteps),
            shareScreenTime: Boolean(d.shareScreenTime),
          };
        }
      } catch {
        // Ignore unavailable individual profile
      }

      const isAccepted = friendships.some(
        (f) =>
          f.status === 'accepted' &&
          f.participants.includes(friendUid)
      );
      if (isAccepted) {
        try {
          const metricSnap = await getDoc(
            doc(db, 'friendProfiles', friendUid, 'sharedMetrics', 'latest')
          );
          if (metricSnap.exists()) {
            const m = metricSnap.data();
            metricsByUid[friendUid] = {
              ownerId: m.ownerId,
              dateKey: m.dateKey,
              caloriesTaken: Number(m.caloriesTaken || 0),
              caloriesBurnt: Number(m.caloriesBurnt || 0),
              steps: Number(m.steps || 0),
              stepGoal: Number(m.stepGoal || 10000),
              screenMinutes: Number(m.screenMinutes || 0),
              mealHighlight:
                typeof m.mealHighlight === 'string' ? m.mealHighlight : '',
            };
          }
        } catch {
          // Friend has not yet synced shared metrics
        }
      }
    })
  );

  const sharedGoals: SharedGoal[] = [];
  const goalsPath = 'sharedGoals';
  try {
    const gQuery = query(
      collection(db, goalsPath),
      where('participants', 'array-contains', myUid),
      limit(60)
    );
    const gSnap = await getDocs(gQuery);
    gSnap.forEach((docSnap) => {
      const g = docSnap.data();
      if (!Array.isArray(g.participants) || g.participants.length !== 2) return;
      sharedGoals.push({
        goalId: g.goalId,
        friendshipPairId: g.friendshipPairId,
        participants: [g.participants[0], g.participants[1]],
        creatorUid: g.creatorUid,
        title: g.title || 'Shared Goal',
        periodType:
          g.periodType === 'week' || g.periodType === 'year'
            ? g.periodType
            : 'month',
        periodKey: g.periodKey || '',
        targetDescription: g.targetDescription || '',
        progressLow: Number(g.progressLow || 0),
        progressHigh: Number(g.progressHigh || 0),
        status: g.status === 'completed' ? 'completed' : 'active',
        lastNudgeMessage:
          typeof g.lastNudgeMessage === 'string' ? g.lastNudgeMessage : '',
        lastNudgeBy: typeof g.lastNudgeBy === 'string' ? g.lastNudgeBy : '',
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, goalsPath);
  }

  return { friendships, profilesByUid, metricsByUid, sharedGoals };
}

export async function createSharedGoal(params: {
  myUid: string;
  friendshipPairId: string;
  participants: [string, string];
  title: string;
  periodType: 'week' | 'month' | 'year';
  periodKey: string;
  targetDescription: string;
}): Promise<SharedGoal> {
  const goalId = `sg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const sortedPair =
    params.participants[0] < params.participants[1]
      ? ([params.participants[0], params.participants[1]] as [string, string])
      : ([params.participants[1], params.participants[0]] as [string, string]);

  const docData = {
    goalId,
    friendshipPairId: params.friendshipPairId,
    participants: sortedPair,
    creatorUid: params.myUid,
    title: params.title.trim().slice(0, 140) || 'Shared Goal',
    periodType: params.periodType,
    periodKey: params.periodKey.trim().slice(0, 16) || String(new Date().getFullYear()),
    targetDescription: params.targetDescription.trim().slice(0, 240),
    progressLow: 0,
    progressHigh: 0,
    status: 'active' as const,
    lastNudgeMessage: '',
    lastNudgeBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'sharedGoals', goalId), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sharedGoals/${goalId}`);
  }

  return {
    goalId: docData.goalId,
    friendshipPairId: docData.friendshipPairId,
    participants: docData.participants,
    creatorUid: docData.creatorUid,
    title: docData.title,
    periodType: docData.periodType,
    periodKey: docData.periodKey,
    targetDescription: docData.targetDescription,
    progressLow: 0,
    progressHigh: 0,
    status: 'active',
    lastNudgeMessage: '',
    lastNudgeBy: '',
  };
}

export async function updateMySharedGoalProgress(params: {
  myUid: string;
  goal: SharedGoal;
  myProgressPct?: number;
  status?: 'active' | 'completed';
  nudgeMessage?: string;
}): Promise<void> {
  const { myUid, goal, myProgressPct, status, nudgeMessage } = params;
  const isLow = myUid === goal.participants[0];
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof myProgressPct === 'number') {
    const clamped = Math.round(clamp(myProgressPct, 0, 100));
    if (isLow) updatePayload.progressLow = clamped;
    else updatePayload.progressHigh = clamped;
  }

  if (status) {
    updatePayload.status = status;
  }

  if (typeof nudgeMessage === 'string' && nudgeMessage.trim()) {
    updatePayload.lastNudgeMessage = nudgeMessage.trim().slice(0, 240);
    updatePayload.lastNudgeBy = myUid;
  }

  try {
    await updateDoc(doc(db, 'sharedGoals', goal.goalId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sharedGoals/${goal.goalId}`);
  }
}

export async function deleteSharedGoal(goalId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sharedGoals', goalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sharedGoals/${goalId}`);
  }
}
