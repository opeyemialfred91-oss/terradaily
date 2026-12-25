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
    <div className="max-w-5xl mx-auto space-y-6 animate-terra-fade-in">
      {/* 1. Restrained Botanical Sanctuary Header */}
      <section
        aria-label="Sage Sanctuary"
        className="relative rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] overflow-hidden"
      >
        <img
          src={SAGE_FOREST_CANOPY_IMAGE.src}
          alt={SAGE_FOREST_CANOPY_IMAGE.alt}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-[0.14] dark:opacity-[0.18] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#FAF9F5] via-[#FAF9F5]/92 to-[#FAF9F5]/78 dark:from-[#132018] dark:via-[#132018]/92 dark:to-[#132018]/80 pointer-events-none"
        />

        <div className="relative z-10 px-5 py-6 sm:px-7 sm:py-7 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            {/* Sage Companion Portrait + Terra Daily Crest */}
            <div className="relative flex items-center shrink-0">
              <img
                src={SAGE_PORTRAIT_IMAGE.src}
                alt="Sage"
                referrerPolicy="no-referrer"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32]"
              />
              <img
                src="/assets/aistudio/terra_daily_new_logo_50c47092.png"
                alt="Terra Daily emblem"
                referrerPolicy="no-referrer"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-contain bg-[#FDFAF3] ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] -ml-4 self-end"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                <span>Terra Daily Sanctuary</span>
                <span aria-hidden="true">·</span>
                <span>Live Healthy · Live Better · Live Longer</span>
              </div>
              <h2 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-[1.75rem] font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                Ask Sage Anything
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {chatMessages.length > 0 && !showSavedChats && (
              <button
                type="button"
                onClick={onArchiveChat}
                className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
              className={`min-h-[44px] px-4 py-2 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                showSavedChats
                  ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                  : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8]'
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Saved Chats ({savedSessions.length})</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Specialist Focus Selector */}
      <div
        role="group"
        aria-label="Conversation focus"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {FOCUS_MODES.map((mode) => {
          const active = selectedFocus === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => setSelectedFocus(mode.id)}
              className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                active
                  ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611]'
                  : 'border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
              }`}
            >
              {mode.label}
            </button>
          );
        })}
      </div>

      {/* 3. Conversation Workspace */}
      <section
        aria-label="Sage Sanctuary conversation"
        className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] overflow-hidden"
      >
        {showSavedChats ? (
          <div className="p-4 sm:p-6 space-y-4 bg-[#F6F5EF] dark:bg-[#0D1611]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#DEDCCF] dark:border-[#24352B]">
              <div>
                <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                  Saved Sanctuary Conversations
                </h3>
                <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                  Revisit earlier talks anytime or continue them in the thread.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isOnline && sageAuthState === 'verified' && (
                  <button
                    type="button"
                    disabled={savedChatsRefreshing}
                    onClick={onRefreshSavedChats}
                    className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${savedChatsRefreshing ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{savedChatsRefreshing ? 'Refreshing...' : 'Refresh'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSavedChats(false)}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Back to Chat
                </button>
              </div>
            </div>

            {!isOnline ? (
              <div className="rounded-2xl border border-[#B6985A]/50 bg-[#FAF9F5] dark:bg-[#132018] p-4 flex items-start gap-3">
                <WifiOff
                  className="w-4 h-4 text-[#7E622B] dark:text-[#DBC189] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                  <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    Internet connection needed
                  </div>
                  <p className="mt-0.5">
                    Reconnect to load your saved Sage conversations.
                  </p>
                </div>
              </div>
            ) : sageAuthState !== 'verified' ? (
              <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                  Sign in with a verified account to view saved chats across visits.
                </span>
                {sageAuthState === 'signin' ? (
                  <button
                    type="button"
                    onClick={onRequireSignIn}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    Sign In
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRequireEmailVerification}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#7E622B] hover:bg-[#6A5122] dark:bg-[#C6A767] dark:hover:bg-[#D5B97C] text-[#F6F5EF] dark:text-[#1A160D] text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    Verify Email
                  </button>
                )}
              </div>
            ) : savedSessions.length === 0 ? (
              <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-6 text-center">
                <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
                  No saved conversations yet—your chats save automatically after 15 minutes or when you tap Save &amp; Close.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {savedSessions.map((session) => {
                  const isExpanded = expandedSessionId === session.sessionId;
                  return (
                    <div
                      key={session.sessionId}
                      className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] overflow-hidden"
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedSessionId(isExpanded ? null : session.sessionId)
                        }
                        className="w-full min-h-[54px] px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#ECEAE0]/55 dark:hover:bg-[#1E2C23]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA] font-mono tabular-nums">
                            <span className="font-semibold font-sans text-[#284B38] dark:text-[#A8C2AA]">
                              {formatDateShort(session.dateKey)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {session.startTimeLabel}
                              {session.endTimeLabel !== session.startTimeLabel
                                ? ` – ${session.endTimeLabel}`
                                : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{session.messages.length} msgs</span>
                          </div>
                          <div className="text-xs sm:text-sm text-[#343B35] dark:text-[#F2F0E8] truncate font-medium">
                            {session.preview}
                          </div>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] shrink-0" aria-hidden="true" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="border-t border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-4 space-y-2.5">
                          {session.messages.map((m) => (
                            <div
                              key={m.id}
                              className={`rounded-2xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                                m.role === 'user'
                                  ? 'ml-6 sm:ml-10 bg-[#284B38] dark:bg-[#1F3C2C] text-[#F6F5EF] rounded-tr-sm'
                                  : 'mr-4 sm:mr-8 border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] rounded-tl-sm'
                              }`}
                            >
                              <div
                                className={`text-[10px] mb-0.5 font-semibold tabular-nums ${
                                  m.role === 'user'
                                    ? 'text-[#DFEADF]/85'
                                    : 'text-[#525F54] dark:text-[#A9B7AA]'
                                }`}
                              >
                                {m.role === 'user' ? 'You' : 'Sage'} · {m.timestamp}
                              </div>
                              <div>{m.text}</div>
                            </div>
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
                              className="min-h-[44px] px-4 py-2 rounded-full border border-[#284B38]/35 dark:border-[#78977B]/45 bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#284B38] dark:text-[#A8C2AA] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                            >
                              Continue in Chat
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            {chatMessages.length > 0 && (
              <div className="px-4 sm:px-6 pt-3 pb-1 flex items-center justify-between gap-2 text-xs text-[#525F54] dark:text-[#A9B7AA] bg-[#F6F5EF] dark:bg-[#0D1611] border-b border-[#DEDCCF]/70 dark:border-[#24352B]">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Clock
                    className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                    aria-hidden="true"
                  />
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
                  className="min-h-[44px] px-3 rounded-full text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Keep Open
                </button>
              </div>
            )}

            {/* Calm Scrollable Conversation Canvas */}
            <div className="bg-[#F6F5EF] dark:bg-[#0D1611] px-4 sm:px-6 py-5 space-y-4 min-h-[290px] max-h-[520px] overflow-y-auto">
              {chatMessages.length === 0 ? (
                <div className="space-y-5">
                  <div className="flex items-start gap-3 max-w-[92%]">
                    <img
                      src={SAGE_PORTRAIT_IMAGE.src}
                      alt="Sage"
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0 mt-0.5"
                    />
                    <div className="rounded-2xl rounded-tl-sm border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3.5 sm:px-5 sm:py-4 text-xs sm:text-sm text-[#343B35] dark:text-[#F2F0E8] leading-relaxed">
                      <p>{getSageSanctuaryWelcome(telemetry.preferredName, telemetry.age)}</p>
                    </div>
                  </div>

                  {/* Topic Starter Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-0 sm:pl-12">
                    {topicStarters.map((starter) => (
                      <button
                        key={starter.id}
                        type="button"
                        disabled={chatLoading}
                        onClick={() => submitPrompt(starter.prompt)}
                        className="group min-h-[84px] text-left rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] hover:bg-[#ECEAE0]/45 dark:hover:bg-[#1E2C23] px-4 py-3.5 space-y-1 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        <div className="font-[family-name:var(--font-botanical)] text-sm sm:text-base font-medium text-[#343B35] dark:text-[#F2F0E8] group-hover:text-[#284B38] dark:group-hover:text-[#A8C2AA] transition-colors">
                          {starter.title}
                        </div>
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] line-clamp-2 leading-relaxed">
                          {starter.prompt}
                        </p>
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
                        <div className="max-w-[86%] sm:max-w-[76%] rounded-2xl rounded-tr-sm bg-[#284B38] dark:bg-[#1F3C2C] text-[#F6F5EF] px-4 py-3 text-xs sm:text-sm leading-relaxed">
                          {msg.attachmentLabel && (
                            <div className="mb-1 text-[11px] text-[#DFEADF] font-medium">
                              Photo attached · {msg.attachmentLabel}
                            </div>
                          )}
                          <div className="whitespace-pre-line">{msg.text}</div>
                          <div className="mt-1.5 text-[10px] text-[#DFEADF]/80 text-right font-mono tabular-nums">
                            {msg.timestamp}
                          </div>
                        </div>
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
                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0 mt-0.5"
                      />
                      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 sm:px-5 sm:py-3.5 text-xs sm:text-sm text-[#343B35] dark:text-[#F2F0E8] leading-relaxed">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] font-semibold tabular-nums">
                            {msg.agentLabel ? `Sage · ${msg.agentLabel}` : 'Sage'} · {msg.timestamp}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              void handleToggleSpeakReply(msg);
                            }}
                            disabled={isLoadingThisAudio}
                            aria-label={isPlayingThis ? 'Stop voice playback' : 'Listen to Sage reply'}
                            className="min-h-[44px] px-3.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                          >
                            {isLoadingThisAudio ? (
                              <SageLoadingMotion variant="compact" className="w-3.5 h-3.5" />
                            ) : isPlayingThis ? (
                              <Square className="w-3 h-3 text-[#8F3F3F] dark:text-[#E2A9A9]" aria-hidden="true" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                            )}
                            <span>
                              {isLoadingThisAudio ? 'Loading...' : isPlayingThis ? 'Stop' : 'Listen'}
                            </span>
                          </button>
                        </div>

                        <div className="whitespace-pre-line">{msg.text}</div>

                        {msg.proposedActions && msg.proposedActions.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-[#DEDCCF] dark:border-[#24352B] space-y-2">
                            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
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
                                    className={`min-h-[44px] px-4 py-2 rounded-full border text-left transition-colors inline-flex items-center gap-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                                      isDone
                                        ? 'border-[#78977B]/60 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                                        : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                                    }`}
                                    title={action.description || action.buttonLabel}
                                  >
                                    {isDone ? (
                                      <Check className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA] shrink-0" aria-hidden="true" />
                                    ) : (
                                      <Compass className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA] shrink-0" aria-hidden="true" />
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
                          <div className="mt-3 pt-2.5 border-t border-[#DEDCCF] dark:border-[#24352B] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                            <span className="font-semibold">Sources:</span>
                            {msg.sources.map((src, sIdx) => (
                              <a
                                key={`${src.uri}_${sIdx}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 py-1 text-[#284B38] dark:text-[#A8C2AA] hover:underline max-w-[210px] truncate"
                              >
                                <span className="truncate">{src.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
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
                    className="w-8 h-8 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0 mt-0.5"
                  />
                  <div className="rounded-2xl rounded-tl-sm border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3">
                    <SageLoadingMotion
                      variant="inline"
                      message="Please wait, Sage is gathering a simple answer..."
                    />
                  </div>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>

            {/* Notices / Errors / Photo Preview */}
            {(mediaNotice || chatError || attachedPhoto) && (
              <div className="px-4 sm:px-6 py-3 space-y-2.5 border-t border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018]">
                {mediaNotice && (
                  <div className="rounded-2xl border border-[#B6985A]/50 bg-[#F6F5EF] dark:bg-[#0D1611] px-4 py-2 text-xs text-[#7E622B] dark:text-[#DBC189] flex items-center justify-between gap-2">
                    <span>{mediaNotice}</span>
                    <button
                      type="button"
                      onClick={() => setMediaNotice(null)}
                      className="min-h-[44px] min-w-[44px] -mr-2 rounded-full inline-flex items-center justify-center hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      aria-label="Dismiss notice"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {chatError && (
                  <div className="rounded-2xl border border-[#B87B7B]/55 bg-[#F6F5EF] dark:bg-[#0D1611] px-4 py-3 text-xs text-[#8F3F3F] dark:text-[#E2A9A9] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <span role="alert">{chatError}</span>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {sageAuthState === 'signin' && (
                        <button
                          type="button"
                          onClick={onRequireSignIn}
                          className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          Sign In
                        </button>
                      )}
                      {sageAuthState === 'unverified' && (
                        <button
                          type="button"
                          onClick={onRequireEmailVerification}
                          className="min-h-[44px] px-4 py-2 rounded-full bg-[#7E622B] hover:bg-[#6A5122] dark:bg-[#C6A767] dark:hover:bg-[#D5B97C] text-[#F6F5EF] dark:text-[#1A160D] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          Verify Email
                        </button>
                      )}
                      {lastSentMessage && (
                        <button
                          type="button"
                          disabled={chatLoading}
                          onClick={() => onSendMessage(lastSentMessage, lastSentOptions)}
                          className="min-h-[44px] px-4 py-2 rounded-full border border-[#B87B7B]/55 font-semibold hover:bg-[#F4E8E8] dark:hover:bg-[#2D1F1F] disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {attachedPhoto && (
                  <div className="rounded-2xl border border-[#78977B]/50 bg-[#F6F5EF] dark:bg-[#0D1611] px-4 py-2 flex items-center justify-between gap-2 text-xs text-[#284B38] dark:text-[#A8C2AA]">
                    <div className="flex items-center gap-2 min-w-0">
                      <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate font-medium">
                        Photo ready: {attachedPhoto.name || 'Attached image'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedPhoto(null)}
                      className="min-h-[44px] min-w-[44px] -mr-2 rounded-full inline-flex items-center justify-center hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      aria-label="Remove attached photo"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Calm Bottom Composer */}
            <div className="p-3 sm:p-4 border-t border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018]">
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
                  className="min-h-[44px] min-w-[44px] rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-45 flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void handleToggleVoiceRecord();
                  }}
                  disabled={chatLoading || isTranscribing}
                  aria-label={isRecording ? 'Stop voice recording' : 'Record voice question'}
                  title={isRecording ? 'Stop recording' : 'Voice question'}
                  className={`min-h-[44px] min-w-[44px] rounded-full border flex items-center justify-center shrink-0 transition-colors disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                    isRecording
                      ? 'border-[#8F3F3F] bg-[#8F3F3F] text-[#F6F5EF]'
                      : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                  }`}
                >
                  {isTranscribing ? (
                    <SageLoadingMotion variant="compact" />
                  ) : isRecording ? (
                    <MicOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Mic className="w-4 h-4" aria-hidden="true" />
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
                  className="flex-1 min-w-0 min-h-[44px] px-4 py-2 text-xs sm:text-sm rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/75 dark:placeholder:text-[#A9B7AA]/75 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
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
                  className="min-h-[44px] min-w-[44px] px-4 sm:px-5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] disabled:opacity-45 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </div>
          </>
        )}
      </section>

      {/* 4. Quick Shortcuts to Any Terra Daily Space */}
      <section aria-label="Jump anywhere in Terra Daily" className="space-y-3 pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
            Jump Anywhere in Terra Daily
          </h3>
          <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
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
                className="min-h-[52px] px-3.5 py-2.5 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] hover:bg-[#ECEAE0]/55 dark:hover:bg-[#1E2C23] flex items-center gap-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <img
                  src={img.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
                />
                <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] truncate">
                  {dest.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Understated Friendly Care Note */}
      <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3.5 sm:px-5 flex items-start gap-3">
        <HeartPulse
          className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
          <span className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
            Friendly Care Note:{' '}
          </span>
          {getAgeAudienceTier(telemetry.age) === 'child'
            ? 'Sage loves answering everyday questions and helping you learn! For any body pain or feeling unwell, please always tell a parent, guardian, or doctor right away.'
            : 'Ask Sage freely about anything in Terra Daily or everyday life. For medical symptoms, pain, or health concerns, please always check in with a doctor or qualified healthcare professional.'}
        </p>
      </div>
    </div>
  );
}
