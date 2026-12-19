import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  ExternalLink,
  HeartPulse,
  History,
  Home,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  getAgeAudienceTier,
  getSageSanctuaryTopics,
  getSageSanctuaryWelcome,
} from '../lib/ageTone';
import { formatDateShort } from '../lib/formatters';
import {
  SAGE_FOREST_CANOPY_IMAGE,
  SAGE_PORTRAIT_IMAGE,
  TOOL_IMAGES,
} from '../lib/toolImages';
import {
  SageChatRequestOptions,
  speakSageReply,
  transcribeSageAudio,
} from '../services/advisorService';
import {
  AdvisorChatMessage,
  HealthAdvisorTelemetry,
  NavTab,
  SageChatAttachment,
  SageProposedAction,
  SavedSageChatSession,
} from '../types/telemetry';
import { BotanicalVineFrame } from './BotanicalVineFrame';
import { SageLoadingMotion } from './SageLoadingMotion';

interface SageSanctuaryViewProps {
  telemetry: HealthAdvisorTelemetry;
  chatMessages: AdvisorChatMessage[];
  savedSessions: SavedSageChatSession[];
  isOnline: boolean;
  savedChatsRefreshing: boolean;
  chatLoading: boolean;
  chatError: string | null;
  sageAuthState: 'verified' | 'signin' | 'unverified';
  onRequireSignIn: () => void;
  onRequireEmailVerification: () => void;
  onSendMessage: (text: string, options?: SageChatRequestOptions) => void;
  onExecuteSageAction: (action: SageProposedAction) => void;
  onClearChatError: () => void;
  onArchiveChat: () => void;
  onRefreshSavedChats: () => void;
  onNavigateTab: (tab: NavTab) => void;
}

const FOCUS_MODES = [
  { id: 'auto', label: 'Ask Anything' },
  { id: 'app_operator', label: 'App Help' },
  { id: 'general_advisor', label: 'World & Ideas' },
  { id: 'planner_coach', label: 'Plans & Goals' },
  { id: 'health_clinician', label: 'Health & Body' },
] as const;

const QUICK_TRAIL_DESTINATIONS: { id: NavTab; label: string }[] = [
  { id: 'home', label: 'Home Hub' },
  { id: 'health', label: 'Health & Body' },
  { id: 'maps', label: '3D Maps & Lamy' },
  { id: 'planner', label: 'Plans & Goals' },
  { id: 'weather', label: 'Weather & Gear' },
  { id: 'guide', label: 'App Guide' },
];

const FIXED_SAGE_AUTO_CLOSE_MINUTES = 15;

function formatIdleCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

async function compressImageFileForSage(file: File): Promise<SageChatAttachment> {
  const readRawBase64 = (): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const idx = result.indexOf(',');
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read the selected photo.'));
      reader.readAsDataURL(file);
    });

  if (file.size <= 1_400_000 && /^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
    const dataBase64 = await readRawBase64();
    return {
      mimeType: file.type === 'image/jpg' ? 'image/jpeg' : file.type,
      dataBase64,
      name: file.name,
    };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || maxSide) * scale));
        const targetH = Math.max(1, Math.round((img.height || maxSide) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          void readRawBase64()
            .then((dataBase64) =>
              resolve({
                mimeType: file.type || 'image/jpeg',
                dataBase64,
                name: file.name,
              })
            )
            .catch(reject);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        URL.revokeObjectURL(objectUrl);
        resolve({
          mimeType: 'image/jpeg',
          dataBase64: dataUrl.split(',')[1] ?? '',
          name: file.name,
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      void readRawBase64()
        .then((dataBase64) =>
          resolve({
            mimeType: file.type || 'image/jpeg',
            dataBase64,
            name: file.name,
          })
        )
        .catch(reject);
    };
    img.src = objectUrl;
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read voice recording.'));
    reader.readAsDataURL(blob);
  });
}

export function SageSanctuaryView({
  telemetry,
  chatMessages,
  savedSessions,
  isOnline,
  savedChatsRefreshing,
  chatLoading,
  chatError,
  sageAuthState,
  onRequireSignIn,
  onRequireEmailVerification,
  onSendMessage,
  onExecuteSageAction,
  onClearChatError,
  onArchiveChat,
  onRefreshSavedChats,
  onNavigateTab,
}: SageSanctuaryViewProps) {
  const [draft, setDraft] = useState('');
  const [selectedFocus, setSelectedFocus] = useState<string>('auto');
  const [attachedPhoto, setAttachedPhoto] = useState<SageChatAttachment | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [lastSentMessage, setLastSentMessage] = useState<string | null>(null);
  const [lastSentOptions, setLastSentOptions] = useState<SageChatRequestOptions | undefined>(
    undefined
  );
  const [showSavedChats, setShowSavedChats] = useState(false);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [keepOpenUntilOffsetMs, setKeepOpenUntilOffsetMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [executedActionIds, setExecutedActionIds] = useState<Record<string, boolean>>({});
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingAudioMsgId, setLoadingAudioMsgId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());

  const lastMessageMs = useMemo(() => {
    if (chatMessages.length === 0) return 0;
    return chatMessages[chatMessages.length - 1]?.createdAtMs ?? 0;
  }, [chatMessages]);

  const effectiveAnchorMs = Math.max(lastMessageMs, keepOpenUntilOffsetMs);
  const autoCloseMs = FIXED_SAGE_AUTO_CLOSE_MINUTES * 60_000;
  const remainingIdleMs =
    chatMessages.length > 0 && effectiveAnchorMs > 0
      ? Math.max(0, effectiveAnchorMs + autoCloseMs - nowMs)
      : autoCloseMs;

  useEffect(() => {
    if (chatMessages.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [chatMessages.length]);

  useEffect(() => {
    if (
      chatMessages.length > 0 &&
      !chatLoading &&
      !isRecording &&
      !isTranscribing &&
      draft.trim().length === 0 &&
      !attachedPhoto &&
      effectiveAnchorMs > 0 &&
      nowMs - effectiveAnchorMs >= autoCloseMs
    ) {
      onArchiveChat();
    }
  }, [
    chatMessages.length,
    chatLoading,
    isRecording,
    isTranscribing,
    draft,
    attachedPhoto,
    effectiveAnchorMs,
    nowMs,
    autoCloseMs,
    onArchiveChat,
  ]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [chatMessages.length, chatLoading]);

  useEffect(() => {
    return () => {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const topicStarters = useMemo(
    () => getSageSanctuaryTopics(telemetry.age),
    [telemetry.age]
  );

  const submitPrompt = (text: string, customAttachment?: SageChatAttachment | null) => {
    const trimmed = text.trim();
    const photo = customAttachment !== undefined ? customAttachment : attachedPhoto;
    if ((!trimmed && !photo) || chatLoading) return;
    const finalText = trimmed || 'Please take a look at this photo and help me with it.';
    const opts: SageChatRequestOptions = {
      chatScope: 'sanctuary',
      ...(selectedFocus !== 'auto' ? { preferredAgent: selectedFocus } : {}),
      ...(photo ? { attachment: photo } : {}),
    };
    setLastSentMessage(finalText);
    setLastSentOptions(opts);
    setMediaNotice(null);
    onSendMessage(finalText, opts);
    setDraft('');
    setAttachedPhoto(null);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitPrompt(draft);
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMediaNotice('Please choose a JPG, PNG, or WebP photo.');
      return;
    }
    try {
      setMediaNotice(null);
      const compressed = await compressImageFileForSage(file);
      if (!compressed.dataBase64 || compressed.dataBase64.length > 5_200_000) {
        setMediaNotice('That photo is too large. Please try a smaller image.');
        return;
      }
      setAttachedPhoto(compressed);
      setKeepOpenUntilOffsetMs(Date.now());
      setNowMs(Date.now());
    } catch (err) {
      setMediaNotice(
        err instanceof Error ? err.message : 'Unable to attach that photo right now.'
      );
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (isTranscribing || chatLoading) return;

    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMediaNotice('Voice recording is not supported in this browser.');
      return;
    }

    if (sageAuthState === 'signin') {
      onRequireSignIn();
      return;
    }
    if (sageAuthState === 'unverified') {
      onRequireEmailVerification();
      return;
    }

    try {
      setMediaNotice(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg',
      ];
      const supportedMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const mimeType = recorder.mimeType || supportedMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        if (blob.size < 250) {
          setMediaNotice('Recording was too short—tap the mic and speak clearly for a moment.');
          return;
        }
        setIsTranscribing(true);
        void (async () => {
          try {
            const audioBase64 = await blobToBase64(blob);
            const transcribed = await transcribeSageAudio({ audioBase64, mimeType });
            setDraft((prev) => (prev.trim() ? `${prev.trim()} ${transcribed}` : transcribed));
            setKeepOpenUntilOffsetMs(Date.now());
            setNowMs(Date.now());
          } catch (err) {
            setMediaNotice(
              err instanceof Error ? err.message : 'Could not transcribe that voice note.'
            );
          } finally {
            setIsTranscribing(false);
          }
        })();
      };

      recorder.start();
      setIsRecording(true);
      setKeepOpenUntilOffsetMs(Date.now());
      setNowMs(Date.now());
    } catch {
      setMediaNotice('Microphone permission was blocked. Allow mic access or type below.');
      setIsRecording(false);
    }
  };

  const handleToggleSpeakReply = async (msg: AdvisorChatMessage) => {
    if (speakingMessageId === msg.id && activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      setSpeakingMessageId(null);
      return;
    }

    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
      setSpeakingMessageId(null);
    }

    if (sageAuthState === 'signin') {
      onRequireSignIn();
      return;
    }
    if (sageAuthState === 'unverified') {
      onRequireEmailVerification();
      return;
    }

    try {
      setMediaNotice(null);
      let dataUrl = audioCacheRef.current.get(msg.id);
      if (!dataUrl) {
        setLoadingAudioMsgId(msg.id);
        const speech = await speakSageReply({ text: msg.text });
        dataUrl = `data:${speech.mimeType};base64,${speech.audioBase64}`;
        audioCacheRef.current.set(msg.id, dataUrl);
      }

      const audio = new Audio(dataUrl);
      activeAudioRef.current = audio;
      setSpeakingMessageId(msg.id);
      audio.onended = () => {
        if (activeAudioRef.current === audio) {
          activeAudioRef.current = null;
          setSpeakingMessageId(null);
        }
      };
      audio.onerror = () => {
        if (activeAudioRef.current === audio) {
          activeAudioRef.current = null;
          setSpeakingMessageId(null);
        }
        setMediaNotice('Audio playback was blocked by your browser.');
      };
      await audio.play();
    } catch (err) {
      setSpeakingMessageId(null);
      setMediaNotice(
        err instanceof Error ? err.message : 'Unable to play Sage voice right now.'
      );
    } finally {
      setLoadingAudioMsgId(null);
    }
  };

  const handleTapProposedAction = (action: SageProposedAction) => {
    onExecuteSageAction(action);
    setExecutedActionIds((prev) => ({ ...prev, [action.id]: true }));
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 animate-fun-step">
      {/* 1. Forest Canopy Sanctuary Header Blending Terra Daily Logo Meaning */}
      <BotanicalVineFrame variant="hero" className="relative">
        <div className="relative overflow-hidden">
          <img
            src={SAGE_FOREST_CANOPY_IMAGE.src}
            alt={SAGE_FOREST_CANOPY_IMAGE.alt}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#06180D]/95 via-[#0A2717]/88 to-[#0B2E19]/78"
          />

          <div className="relative z-10 px-5 py-6 sm:px-7 sm:py-7 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              {/* Terra Daily Crest + Sage Companion Portrait */}
              <div className="relative flex items-center shrink-0">
                <img
                  src={SAGE_PORTRAIT_IMAGE.src}
                  alt="Sage"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover ring-2 ring-amber-300/80 shadow-lg"
                />
                <img
                  src="/assets/aistudio/Terra_Daily_124c8731.png"
                  alt="Terra Daily emblem"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover bg-[#FAF8F3] ring-2 ring-amber-400/90 shadow-md -ml-4 self-end"
                />
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-amber-200/95 font-medium">
                  <span>Terra Daily Forest Sanctuary</span>
                  <span aria-hidden="true">·</span>
                  <span>Live Healthy · Live Better · Live Longer</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                  Ask Sage Anything
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {chatMessages.length > 0 && !showSavedChats && (
                <button
                  type="button"
                  onClick={onArchiveChat}
                  className="min-h-[42px] px-3.5 py-2 rounded-2xl border border-amber-300/45 bg-[#0A2917]/85 hover:bg-[#113D23] text-amber-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Save &amp; Close</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const nextOpen = !showSavedChats;
                  setShowSavedChats(nextOpen);
                  if (nextOpen && isOnline && sageAuthState === 'verified') {
                    onRefreshSavedChats();
                  }
                }}
                className={`min-h-[42px] px-4 py-2 rounded-2xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  showSavedChats
                    ? 'border-amber-300 bg-amber-400 text-slate-950'
                    : 'border-amber-300/50 bg-[#0F3820]/90 hover:bg-[#164A2B] text-white'
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                <span>Saved Chats ({savedSessions.length})</span>
              </button>
            </div>
          </div>
        </div>
      </BotanicalVineFrame>

      {/* 2. Topic Focus & App Trail Controls */}
      <BotanicalVineFrame variant="subtle" innerClassName="px-4 py-3 sm:px-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
            {FOCUS_MODES.map((mode) => {
              const active = selectedFocus === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setSelectedFocus(mode.id)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-emerald-700 text-white dark:bg-amber-400 dark:text-slate-950 shadow-xs'
                      : 'text-emerald-900 dark:text-emerald-100 hover:bg-emerald-600/12 dark:hover:bg-emerald-800/40'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('home')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-2xl border border-[#6BA27A]/50 dark:border-amber-400/35 bg-white/75 dark:bg-[#0B2818]/80 hover:bg-emerald-500/12 text-xs font-semibold text-emerald-900 dark:text-amber-100 inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap shrink-0 transition-colors"
          >
            <Home className="w-3.5 h-3.5 text-emerald-600 dark:text-amber-300" />
            <span>Back to Home</span>
          </button>
        </div>
      </BotanicalVineFrame>

      {/* 3. Woven Vine Conversation Thread */}
      <BotanicalVineFrame variant="thread" innerClassName="p-4 sm:p-6 space-y-4">
        {showSavedChats ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-emerald-700/15 dark:border-emerald-700/40">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-amber-100">
                  Saved Sanctuary Conversations
                </h3>
                <p className="text-xs text-slate-600 dark:text-emerald-200/80">
                  Revisit earlier talks anytime or continue them in the forest thread.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isOnline && sageAuthState === 'verified' && (
                  <button
                    type="button"
                    disabled={savedChatsRefreshing}
                    onClick={onRefreshSavedChats}
                    className="min-h-[38px] px-3 py-1.5 rounded-2xl border border-emerald-600/35 bg-white/80 dark:bg-[#0D2B1B] text-xs font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${savedChatsRefreshing ? 'animate-spin' : ''}`}
                    />
                    <span>{savedChatsRefreshing ? 'Refreshing...' : 'Refresh'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSavedChats(false)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-2xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                >
                  Back to Chat
                </button>
              </div>
            </div>

            {!isOnline ? (
              <BotanicalVineFrame variant="subtle" innerClassName="p-4 flex items-start gap-3">
                <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 dark:text-emerald-100">
                  <div className="font-semibold">Internet connection needed</div>
                  <p className="mt-0.5 opacity-85">
                    Reconnect to load your saved Sage conversations.
                  </p>
                </div>
              </BotanicalVineFrame>
            ) : sageAuthState !== 'verified' ? (
              <BotanicalVineFrame
                variant="subtle"
                innerClassName="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <span className="text-xs text-slate-700 dark:text-emerald-100">
                  Sign in with a verified account to view saved chats across visits.
                </span>
                {sageAuthState === 'signin' ? (
                  <button
                    type="button"
                    onClick={onRequireSignIn}
                    className="min-h-[40px] px-4 py-1.5 rounded-2xl bg-emerald-700 text-white text-xs font-semibold shrink-0"
                  >
                    Sign In
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRequireEmailVerification}
                    className="min-h-[40px] px-4 py-1.5 rounded-2xl bg-amber-500 text-slate-950 text-xs font-semibold shrink-0"
                  >
                    Verify Email
                  </button>
                )}
              </BotanicalVineFrame>
            ) : savedSessions.length === 0 ? (
              <BotanicalVineFrame variant="subtle" innerClassName="p-6 text-center">
                <p className="text-xs sm:text-sm text-slate-600 dark:text-emerald-100/80">
                  No saved conversations yet—your chats save automatically after 15 minutes or when you tap Save &amp; Close.
                </p>
              </BotanicalVineFrame>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {savedSessions.map((session) => {
                  const isExpanded = expandedSessionId === session.sessionId;
                  return (
                    <BotanicalVineFrame key={session.sessionId} variant="subtle">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSessionId(isExpanded ? null : session.sessionId)
                        }
                        className="w-full min-h-[54px] px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-emerald-500/8 transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-emerald-700 dark:text-amber-200/90 tabular-nums">
                            <span className="font-semibold">{formatDateShort(session.dateKey)}</span>
                            <span>·</span>
                            <span>
                              {session.startTimeLabel}
                              {session.endTimeLabel !== session.startTimeLabel
                                ? ` – ${session.endTimeLabel}`
                                : ''}
                            </span>
                            <span>·</span>
                            <span>{session.messages.length} msgs</span>
                          </div>
                          <div className="text-xs sm:text-sm text-slate-800 dark:text-emerald-50 truncate font-medium">
                            {session.preview}
                          </div>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-emerald-600 dark:text-amber-300 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-emerald-600 dark:text-amber-300 shrink-0" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="border-t border-emerald-700/15 dark:border-emerald-700/40 p-4 space-y-2.5">
                          {session.messages.map((m) => (
                            <BotanicalVineFrame
                              key={m.id}
                              variant={m.role === 'user' ? 'user-msg' : 'sage-msg'}
                              className={m.role === 'user' ? 'ml-6 sm:ml-10' : 'mr-4 sm:mr-8'}
                              innerClassName="px-4 py-2.5 text-xs leading-relaxed whitespace-pre-line"
                            >
                              <div className="text-[10px] opacity-80 mb-0.5 font-semibold">
                                {m.role === 'user' ? 'You' : 'Sage'} · {m.timestamp}
                              </div>
                              <div>{m.text}</div>
                            </BotanicalVineFrame>
                          ))}
                          <div className="pt-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setDraft(
                                  `Continuing from our saved chat (${formatDateShort(
                                    session.dateKey
                                  )}): "${session.preview}" — `
                                );
                                setShowSavedChats(false);
                              }}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-2xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors"
                            >
                              Continue in Chat
                            </button>
                          </div>
                        </div>
                      )}
                    </BotanicalVineFrame>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            {chatMessages.length > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200/85 px-1">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-amber-300 shrink-0" />
                  {chatLoading
                    ? 'Sage is replying'
                    : draft.trim().length > 0 || isRecording || isTranscribing
                    ? 'Writing...'
                    : `Auto-saves in ${formatIdleCountdown(remainingIdleMs)}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const now = Date.now();
                    setKeepOpenUntilOffsetMs(now);
                    setNowMs(now);
                  }}
                  className="text-xs font-semibold text-emerald-700 dark:text-amber-300 hover:underline"
                >
                  Keep Open
                </button>
              </div>
            )}

            {/* Spacious Scrollable Conversation Feed */}
            <div className="space-y-4 min-h-[290px] max-h-[520px] overflow-y-auto pr-1">
              {chatMessages.length === 0 ? (
                <div className="space-y-5">
                  <div className="flex items-start gap-3 max-w-[92%]">
                    <img
                      src={SAGE_PORTRAIT_IMAGE.src}
                      alt="Sage"
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover ring-2 ring-amber-400/60 shrink-0 mt-1"
                    />
                    <BotanicalVineFrame
                      variant="sage-msg"
                      innerClassName="px-4 py-3.5 sm:px-5 sm:py-4 text-xs sm:text-sm text-slate-800 dark:text-emerald-50 leading-relaxed"
                    >
                      <p>{getSageSanctuaryWelcome(telemetry.preferredName, telemetry.age)}</p>
                    </BotanicalVineFrame>
                  </div>

                  {/* Topic Starter Vine Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-0 sm:pl-12">
                    {topicStarters.map((starter) => (
                      <button
                        key={starter.id}
                        type="button"
                        disabled={chatLoading}
                        onClick={() => submitPrompt(starter.prompt)}
                        className="text-left group disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-[22px]"
                      >
                        <BotanicalVineFrame
                          variant="starter"
                          innerClassName="px-4 py-3.5 space-y-1"
                        >
                          <div className="font-display text-xs sm:text-sm font-bold text-emerald-900 dark:text-amber-100 group-hover:text-emerald-700 dark:group-hover:text-amber-200 transition-colors">
                            {starter.title}
                          </div>
                          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-emerald-200/80 line-clamp-2 leading-relaxed">
                            {starter.prompt}
                          </p>
                        </BotanicalVineFrame>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                chatMessages.map((msg) => {
                  const isPlayingThis = speakingMessageId === msg.id;
                  const isLoadingThisAudio = loadingAudioMsgId === msg.id;
                  const isUser = msg.role === 'user';

                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <BotanicalVineFrame
                          variant="user-msg"
                          className="max-w-[86%] sm:max-w-[76%]"
                          innerClassName="px-4 py-3 text-xs sm:text-sm leading-relaxed"
                        >
                          {msg.attachmentLabel && (
                            <div className="mb-1 text-[11px] text-amber-200 font-medium">
                              Photo attached · {msg.attachmentLabel}
                            </div>
                          )}
                          <div className="whitespace-pre-line">{msg.text}</div>
                          <div className="mt-1.5 text-[10px] text-emerald-100/80 text-right tabular-nums">
                            {msg.timestamp}
                          </div>
                        </BotanicalVineFrame>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.id}
                      className="flex items-start gap-2.5 sm:gap-3 max-w-[94%] sm:max-w-[86%]"
                    >
                      <img
                        src={SAGE_PORTRAIT_IMAGE.src}
                        alt="Sage"
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover ring-2 ring-amber-400/55 shrink-0 mt-1"
                      />
                      <BotanicalVineFrame
                        variant="sage-msg"
                        className="min-w-0 flex-1"
                        innerClassName="px-4 py-3 sm:px-5 sm:py-3.5 text-xs sm:text-sm text-slate-800 dark:text-emerald-50 leading-relaxed"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-[11px] text-emerald-700 dark:text-amber-200/90 font-semibold tabular-nums">
                            {msg.agentLabel ? `Sage · ${msg.agentLabel}` : 'Sage'} · {msg.timestamp}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              void handleToggleSpeakReply(msg);
                            }}
                            disabled={isLoadingThisAudio}
                            aria-label={isPlayingThis ? 'Stop voice playback' : 'Listen to Sage reply'}
                            className="min-h-[30px] px-2.5 py-1 rounded-xl border border-emerald-600/30 dark:border-amber-300/30 bg-white/80 dark:bg-[#092013] text-[11px] font-semibold text-emerald-800 dark:text-amber-100 hover:bg-emerald-500/12 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                          >
                            {isLoadingThisAudio ? (
                              <SageLoadingMotion variant="compact" className="w-3.5 h-3.5" />
                            ) : isPlayingThis ? (
                              <Square className="w-3 h-3 text-rose-500" />
                            ) : (
                              <Volume2 className="w-3 h-3 text-emerald-600 dark:text-amber-300" />
                            )}
                            <span>
                              {isLoadingThisAudio ? 'Loading...' : isPlayingThis ? 'Stop' : 'Listen'}
                            </span>
                          </button>
                        </div>

                        <div className="whitespace-pre-line">{msg.text}</div>

                        {msg.proposedActions && msg.proposedActions.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-emerald-700/15 dark:border-emerald-700/40 space-y-2">
                            <div className="text-[11px] font-semibold text-emerald-800 dark:text-amber-200">
                              Quick Actions
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {msg.proposedActions.map((action) => {
                                const isDone = Boolean(executedActionIds[action.id]);
                                return (
                                  <button
                                    key={action.id}
                                    type="button"
                                    onClick={() => handleTapProposedAction(action)}
                                    className={`min-h-[38px] px-3.5 py-1.5 rounded-2xl border text-left transition-colors inline-flex items-center gap-1.5 text-xs font-semibold ${
                                      isDone
                                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : 'border-emerald-600/35 dark:border-amber-300/35 bg-white/90 dark:bg-[#092013] text-emerald-950 dark:text-amber-100 hover:bg-emerald-500/12'
                                    }`}
                                    title={action.description || action.buttonLabel}
                                  >
                                    {isDone ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    ) : (
                                      <Compass className="w-3.5 h-3.5 text-emerald-600 dark:text-amber-300 shrink-0" />
                                    )}
                                    <span>
                                      {isDone ? `${action.buttonLabel} · Done` : action.buttonLabel}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {msg.sources && msg.sources.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-emerald-700/15 dark:border-emerald-700/40 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-emerald-700 dark:text-amber-200/85">
                            <span className="font-semibold">Sources:</span>
                            {msg.sources.map((src, sIdx) => (
                              <a
                                key={`${src.uri}_${sIdx}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 hover:underline max-w-[210px] truncate"
                              >
                                <span className="truncate">{src.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        )}
                      </BotanicalVineFrame>
                    </div>
                  );
                })
              )}

              {chatLoading && (
                <div className="flex items-start gap-2.5 max-w-[88%]">
                  <img
                    src={SAGE_PORTRAIT_IMAGE.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover ring-2 ring-amber-400/55 shrink-0 mt-1"
                  />
                  <BotanicalVineFrame
                    variant="sage-msg"
                    innerClassName="px-4 py-3"
                  >
                    <SageLoadingMotion
                      variant="inline"
                      message="Please wait, Sage is gathering a simple answer..."
                    />
                  </BotanicalVineFrame>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>

            {/* Notices / Errors / Photo Preview */}
            {(mediaNotice || chatError || attachedPhoto) && (
              <div className="space-y-2.5">
                {mediaNotice && (
                  <BotanicalVineFrame
                    variant="subtle"
                    innerClassName="px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
                  >
                    <span>{mediaNotice}</span>
                    <button
                      type="button"
                      onClick={() => setMediaNotice(null)}
                      className="p-1 hover:opacity-75"
                      aria-label="Dismiss notice"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </BotanicalVineFrame>
                )}

                {chatError && (
                  <BotanicalVineFrame
                    variant="subtle"
                    innerClassName="px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <span role="alert">{chatError}</span>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {sageAuthState === 'signin' && (
                        <button
                          type="button"
                          onClick={onRequireSignIn}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-2xl bg-emerald-700 hover:bg-emerald-600 text-white font-semibold"
                        >
                          Sign In
                        </button>
                      )}
                      {sageAuthState === 'unverified' && (
                        <button
                          type="button"
                          onClick={onRequireEmailVerification}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold"
                        >
                          Verify Email
                        </button>
                      )}
                      {lastSentMessage && (
                        <button
                          type="button"
                          disabled={chatLoading}
                          onClick={() => onSendMessage(lastSentMessage, lastSentOptions)}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-2xl border border-rose-500/45 font-semibold hover:bg-rose-500/15 disabled:opacity-50 inline-flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  </BotanicalVineFrame>
                )}

                {attachedPhoto && (
                  <BotanicalVineFrame
                    variant="subtle"
                    innerClassName="px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-100"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Camera className="w-4 h-4 shrink-0 text-emerald-600 dark:text-amber-300" />
                      <span className="truncate font-medium">
                        Photo ready: {attachedPhoto.name || 'Attached image'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedPhoto(null)}
                      className="p-1 rounded hover:bg-emerald-500/20"
                      aria-label="Remove attached photo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </BotanicalVineFrame>
                )}
              </div>
            )}

            {/* Vine-Woven Bottom Composer */}
            <BotanicalVineFrame variant="composer" innerClassName="p-2.5 sm:p-3">
              <form onSubmit={handleChatSubmit} className="flex items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    void handlePhotoChange(e);
                  }}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={chatLoading || isRecording || isTranscribing}
                  aria-label="Attach photo"
                  title="Attach photo"
                  className="min-h-[44px] min-w-[44px] rounded-full border border-emerald-600/30 dark:border-amber-300/30 bg-white/90 dark:bg-[#0D2B1B] text-emerald-800 dark:text-amber-100 hover:bg-emerald-500/12 disabled:opacity-45 flex items-center justify-center shrink-0 transition-colors"
                >
                  <Camera className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void handleToggleVoiceRecord();
                  }}
                  disabled={chatLoading || isTranscribing}
                  aria-label={isRecording ? 'Stop voice recording' : 'Record voice question'}
                  title={isRecording ? 'Stop recording' : 'Voice question'}
                  className={`min-h-[44px] min-w-[44px] rounded-full border flex items-center justify-center shrink-0 transition-colors disabled:opacity-45 ${
                    isRecording
                      ? 'border-rose-500 bg-rose-600 text-white'
                      : 'border-emerald-600/30 dark:border-amber-300/30 bg-white/90 dark:bg-[#0D2B1B] text-emerald-800 dark:text-amber-100 hover:bg-emerald-500/12'
                  }`}
                >
                  {isTranscribing ? (
                    <SageLoadingMotion variant="compact" />
                  ) : isRecording ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>

                <input
                  type="text"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setKeepOpenUntilOffsetMs(Date.now());
                    setNowMs(Date.now());
                    if (chatError) {
                      onClearChatError();
                    }
                  }}
                  placeholder={
                    isRecording
                      ? 'Listening...'
                      : isTranscribing
                      ? 'Transcribing voice...'
                      : 'Ask Sage about Terra Daily or anything on your mind...'
                  }
                  aria-label="Ask Sage anything"
                  className="flex-1 min-h-[44px] px-4 py-2 text-xs sm:text-sm rounded-full border border-emerald-600/30 dark:border-amber-300/25 bg-white/95 dark:bg-[#071A0F] text-slate-900 dark:text-emerald-50 placeholder:text-slate-500 dark:placeholder:text-emerald-300/60 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />

                <button
                  type="submit"
                  disabled={
                    chatLoading ||
                    isRecording ||
                    isTranscribing ||
                    (!draft.trim() && !attachedPhoto)
                  }
                  aria-label="Send question to Sage"
                  className="min-h-[44px] px-4 sm:px-5 rounded-full bg-emerald-700 hover:bg-emerald-600 text-white disabled:opacity-45 font-display text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border border-amber-300/40 transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </BotanicalVineFrame>
          </>
        )}
      </BotanicalVineFrame>

      {/* 4. Forest Trail Quick Shortcuts to Any Terra Daily Space */}
      <BotanicalVineFrame variant="subtle" innerClassName="p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-display text-sm font-bold text-emerald-950 dark:text-amber-100">
            Jump Anywhere in Terra Daily
          </div>
          <span className="text-xs text-slate-600 dark:text-emerald-200/75">
            Tap any tool to explore directly
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {QUICK_TRAIL_DESTINATIONS.map((dest) => {
            const img = TOOL_IMAGES[dest.id];
            return (
              <button
                key={dest.id}
                type="button"
                onClick={() => onNavigateTab(dest.id)}
                className="min-h-[46px] px-3 py-2 rounded-2xl border border-[#6DA77E]/45 dark:border-amber-300/30 bg-white/85 dark:bg-[#0D2B1B]/90 hover:border-amber-500/70 hover:bg-emerald-500/10 flex items-center gap-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <img
                  src={img.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-lg object-cover ring-1 ring-amber-500/35 shrink-0"
                />
                <span className="font-display text-xs font-semibold text-emerald-950 dark:text-emerald-50 truncate">
                  {dest.label}
                </span>
              </button>
            );
          })}
        </div>
      </BotanicalVineFrame>

      {/* 5. Gentle Caring Note */}
      <BotanicalVineFrame variant="subtle" innerClassName="px-4 py-3.5 sm:px-5 flex items-start gap-3">
        <HeartPulse className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 dark:text-emerald-100/90 leading-relaxed">
          <span className="font-semibold">Friendly Care Note: </span>
          {getAgeAudienceTier(telemetry.age) === 'child'
            ? 'Sage loves answering everyday questions and helping you learn! For any body pain or feeling unwell, please always tell a parent, guardian, or doctor right away.'
            : 'Ask Sage freely about anything in Terra Daily or everyday life. For medical symptoms, pain, or health concerns, please always check in with a doctor or qualified healthcare professional.'}
        </p>
      </BotanicalVineFrame>
    </div>
  );
}
