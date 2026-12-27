import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDownRight,
  ArrowUpRight,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  HeartPulse,
  History,
  MessageSquarePlus,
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
  getSageQuickPrompts,
  getSageWelcomeMessage,
} from '../lib/ageTone';
import { formatDateShort, formatDuration } from '../lib/formatters';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import {
  SageChatRequestOptions,
  speakSageReply,
  transcribeSageAudio,
} from '../services/advisorService';
import {
  AdvisorChatMessage,
  HealthAdvisorAnalysis,
  HealthAdvisorTelemetry,
  SageChatAttachment,
  SageProposedAction,
  SavedSageChatSession,
} from '../types/telemetry';
import type { SageReportFreshness } from '../lib/sageReportFreshness';
import { SageLoadingMotion } from './SageLoadingMotion';

interface HealthAdvisorPanelProps {
  telemetry: HealthAdvisorTelemetry;
  analysis: HealthAdvisorAnalysis | null;
  reportFreshness?: SageReportFreshness;
  analyzing: boolean;
  analyzeError: string | null;
  chatMessages: AdvisorChatMessage[];
  savedSessions?: SavedSageChatSession[];
  isOnline?: boolean;
  savedChatsRefreshing?: boolean;
  chatLoading: boolean;
  chatError: string | null;
  sageAuthState?: 'verified' | 'signin' | 'unverified';
  onRequireSignIn?: () => void;
  onRequireEmailVerification?: () => void;
  onRunAnalysis: () => void;
  onSendMessage: (text: string, options?: SageChatRequestOptions) => void;
  onExecuteSageAction?: (action: SageProposedAction) => void;
  onClearChatError?: () => void;
  onArchiveChat?: () => void;
  onRefreshSavedChats?: () => void;
  displayMode?: 'full' | 'summary' | 'chat';
  onOpenChatSpace?: () => void;
}

type FocusAgentOption = {
  id: string;
  label: string;
};

const SPECIALIST_MODES: FocusAgentOption[] = [
  { id: 'auto', label: 'Auto Triage' },
  { id: 'health_clinician', label: 'Health & Vitals' },
  { id: 'nutrition_fitness', label: 'Meals & Steps' },
  { id: 'app_operator', label: 'App Actions' },
  { id: 'general_advisor', label: 'Ask Anything' },
];

const DEFAULT_QUICK_PROMPTS = getSageQuickPrompts();

const SAGE_AVATAR_SRC = SAGE_PORTRAIT_IMAGE.src;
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

export function HealthAdvisorPanel({
  telemetry,
  analysis,
  reportFreshness,
  analyzing,
  analyzeError,
  chatMessages,
  savedSessions = [],
  isOnline = true,
  savedChatsRefreshing = false,
  chatLoading,
  chatError,
  sageAuthState = 'verified',
  onRequireSignIn,
  onRequireEmailVerification,
  onRunAnalysis,
  onSendMessage,
  onExecuteSageAction,
  onClearChatError,
  onArchiveChat,
  onRefreshSavedChats,
  displayMode = 'full',
  onOpenChatSpace,
}: HealthAdvisorPanelProps) {
  const [draft, setDraft] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<string>('auto');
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
  const [importantUpdateOpen, setImportantUpdateOpen] = useState(false);
  const importantUpdateRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (!importantUpdateOpen) return;
    const handlePointerDownOutside = (event: PointerEvent) => {
      const container = importantUpdateRef.current;
      if (container && !container.contains(event.target as Node)) {
        setImportantUpdateOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [importantUpdateOpen]);

  const lastMessageMs = useMemo(() => {
    if (chatMessages.length === 0) return 0;
    const last = chatMessages[chatMessages.length - 1];
    return last?.createdAtMs ?? 0;
  }, [chatMessages]);

  const effectiveAnchorMs = Math.max(lastMessageMs, keepOpenUntilOffsetMs);
  const autoCloseMs = FIXED_SAGE_AUTO_CLOSE_MINUTES * 60_000;
  const remainingIdleMs =
    chatMessages.length > 0 && effectiveAnchorMs > 0
      ? Math.max(0, effectiveAnchorMs + autoCloseMs - nowMs)
      : autoCloseMs;

  useEffect(() => {
    if (chatMessages.length === 0) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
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
      onArchiveChat?.();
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

  const hasFlags = telemetry.flaggedMetrics.length > 0;
  const effectiveHr = telemetry.liveHeartRate ?? telemetry.avgHeartRate;

  const submitPrompt = (text: string, customAttachment?: SageChatAttachment | null) => {
    const trimmed = text.trim();
    const photo = customAttachment !== undefined ? customAttachment : attachedPhoto;
    if ((!trimmed && !photo) || chatLoading) return;
    const finalText = trimmed || 'Please take a look at this photo and help me with it.';
    const opts: SageChatRequestOptions = {
      ...(selectedAgent !== 'auto' ? { preferredAgent: selectedAgent } : {}),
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

  const handleSymptomQuickReply = (question: string, answer: 'Yes' | 'No') => {
    if (chatLoading) return;
    const text =
      answer === 'Yes'
        ? `Yes, I have noticed symptoms related to this: "${question}" What should I watch out for or adjust?`
        : `No, I am not experiencing symptoms for "${question}".`;
    const opts: SageChatRequestOptions = { preferredAgent: 'health_clinician' };
    setLastSentMessage(text);
    setLastSentOptions(opts);
    onSendMessage(text, opts);
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMediaNotice('Please select an image file (JPG, PNG, or WebP).');
      return;
    }
    try {
      setMediaNotice(null);
      const compressed = await compressImageFileForSage(file);
      if (!compressed.dataBase64 || compressed.dataBase64.length > 5_200_000) {
        setMediaNotice('That photo is too large to upload. Try a smaller image.');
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
      setMediaNotice('Voice recording is not supported on this browser.');
      return;
    }

    if (sageAuthState === 'signin') {
      onRequireSignIn?.();
      return;
    }
    if (sageAuthState === 'unverified') {
      onRequireEmailVerification?.();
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
          setMediaNotice('Recording was too short—tap the mic and speak for a second or two.');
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
              err instanceof Error
                ? err.message
                : 'Could not transcribe that voice recording.'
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
      setMediaNotice(
        'Microphone access was blocked or unavailable. Allow mic permission in browser settings or type below.'
      );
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
      onRequireSignIn?.();
      return;
    }
    if (sageAuthState === 'unverified') {
      onRequireEmailVerification?.();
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
    if (!onExecuteSageAction) return;
    onExecuteSageAction(action);
    setExecutedActionIds((prev) => ({ ...prev, [action.id]: true }));
  };

  const statusLabel = analysis
    ? analysis.overallStatus === 'flagged'
      ? 'Measurements Flagged'
      : analysis.overallStatus === 'attention'
      ? 'Needs Attention'
      : 'Balanced Pattern'
    : hasFlags
    ? `${telemetry.flaggedMetrics.length} Metric Alert${
        telemetry.flaggedMetrics.length > 1 ? 's' : ''
      } Detected`
    : 'Ready to Analyze';

  const showSummaryArea = displayMode === 'full' || displayMode === 'summary';
  const showChatArea = displayMode === 'full' || displayMode === 'chat';

  return (
    <section
      id="ai-health-advisor"
      aria-label="Sage — Center of Operation and Health Companion"
      className={
        displayMode === 'summary'
          ? 'space-y-4'
          : 'rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-6'
      }
    >
      {/* Header */}
      <div
        className={
          displayMode === 'summary'
            ? 'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5'
            : 'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]'
        }
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-2">
              <img
                src={SAGE_AVATAR_SRC}
                alt="Sage"
                className="w-7 h-7 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
              />
              <span>Sage</span>
            </h2>
            <span className="text-[#8D9A8E]" aria-hidden="true">·</span>
            <span className="text-[#525F54] dark:text-[#A9B7AA] font-medium">
              {displayMode === 'summary' ? 'Wellness Check-Up' : 'Center of Operation & Health Companion'}
            </span>
            <span className="text-[#8D9A8E]" aria-hidden="true">·</span>
            <span
              className={`font-semibold ${
                analysis?.overallStatus === 'flagged' || (!analysis && hasFlags)
                  ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                  : analysis?.overallStatus === 'attention'
                  ? 'text-[#7E622B] dark:text-[#DBC189]'
                  : 'text-[#284B38] dark:text-[#A8C2AA]'
              }`}
            >
              {statusLabel}
            </span>
          </div>
          {displayMode === 'summary' && !analysis && !hasFlags && !analyzing && (
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
              No urgent alerts right now. Run a check-up anytime or open Sage Chat for questions.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          {displayMode === 'summary' && onOpenChatSpace && (
            <button
              type="button"
              onClick={onOpenChatSpace}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <span>Open Sage Chat</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
          <button
            type="button"
            onClick={onRunAnalysis}
            disabled={analyzing}
            className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-60 text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold flex items-center justify-center gap-2 transition-colors shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            {analyzing ? (
              <>
                <SageLoadingMotion variant="compact" />
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <img
                  src={SAGE_AVATAR_SRC}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-4 h-4 rounded-full object-cover ring-1 ring-white/50 shrink-0"
                />
                <span>{analysis ? 'Re-Analyze' : 'Run Check-Up'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {analyzing && (
        <SageLoadingMotion
          variant="panel"
          message="Please wait, Sage is analyzing your Terra Daily space"
          submessage="Reviewing nutrition, fluids, sleep, activity, and goals together."
        />
      )}

      {/* Live Telemetry Snapshot Fed to AI (hidden in summary mode to avoid duplicating Daily Glance) */}
      {displayMode === 'full' && (
        <div
          aria-label="Current health telemetry snapshot"
          className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 border-y border-[#DEDCCF] dark:border-[#24352B] py-4 lg:divide-x lg:divide-[#DEDCCF] dark:lg:divide-[#24352B]"
        >
          <div className="lg:pr-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
              BMI &amp; WHR
            </div>
            <div className="mt-1 font-mono tabular-nums text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
              {telemetry.bmi > 0 ? telemetry.bmi.toFixed(1) : '--'} ·{' '}
              {telemetry.whr > 0 ? telemetry.whr.toFixed(2) : '--'}
            </div>
            <div className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
              {telemetry.bmiCategory} · {telemetry.whrRisk}
            </div>
          </div>

          <div className="lg:px-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
              Calories (In / Out)
            </div>
            <div className="mt-1 font-mono tabular-nums text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
              {telemetry.caloriesTaken.toLocaleString()} /{' '}
              {telemetry.totalCaloriesBurnt.toLocaleString()}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
              Net {telemetry.netCalories > 0 ? `+${telemetry.netCalories}` : telemetry.netCalories} kcal
            </div>
          </div>

          <div className="lg:px-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
              Steps &amp; Heart Rate
            </div>
            <div className="mt-1 font-mono tabular-nums text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
              {telemetry.totalSteps.toLocaleString()} ·{' '}
              {effectiveHr > 0 ? `${effectiveHr} bpm` : '-- bpm'}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
              Goal {telemetry.dailyStepGoal.toLocaleString()} · Rest{' '}
              {telemetry.restingHeartRate > 0 ? telemetry.restingHeartRate : '--'}
            </div>
          </div>

          <div className="lg:pl-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
              24h Screen &amp; Data
            </div>
            <div className="mt-1 font-mono tabular-nums text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
              {formatDuration(telemetry.totalScreenMinutes)}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
              {telemetry.totalMobileDataMb} MB cellular
            </div>
          </div>
        </div>
      )}

      {/* Expandable "Important Update from Sage!" Space (closes on outside click) */}
      {showSummaryArea && (analysis || hasFlags) && (() => {
        const isBadHealthSign = analysis
          ? analysis.overallStatus === 'flagged' ||
            analysis.overallStatus === 'attention' ||
            analysis.detectedFlags.some(
              (f) => f.severity === 'urgent' || f.severity === 'warning'
            ) ||
            hasFlags
          : hasFlags;

        const containerTone = isBadHealthSign
          ? 'border-[#B87B7B]/55 dark:border-[#B87B7B]/40 bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8]'
          : 'border-[#78977B]/55 dark:border-[#78977B]/45 bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8]';

        const headerHoverTone = 'hover:bg-[#ECEAE0]/55 dark:hover:bg-[#1E2C23]/60';

        const iconTone = isBadHealthSign
          ? 'bg-[#F4E8E8] dark:bg-[#2D1F1F] text-[#8F3F3F] dark:text-[#E2A9A9]'
          : 'bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]';

        const labelTone = isBadHealthSign
          ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
          : 'text-[#284B38] dark:text-[#A8C2AA]';

        const innerSurfaceTone =
          'border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611]';

        const previewLine = analysis
          ? reportFreshness?.status === 'stale_telemetry' && reportFreshness.reason
            ? reportFreshness.reason
            : analysis.headline
          : reportFreshness?.reason
          ? reportFreshness.reason
          : telemetry.flaggedMetrics[0] || 'A gentle note from Sage for your review';

        return (
          <div
            ref={importantUpdateRef}
            className={`rounded-2xl border transition-colors overflow-hidden ${containerTone}`}
          >
            <button
              type="button"
              aria-expanded={importantUpdateOpen}
              onClick={() => setImportantUpdateOpen((prev) => !prev)}
              className={`w-full min-h-[56px] px-4 py-3 sm:px-5 flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${headerHoverTone}`}
            >
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${iconTone}`}
                >
                  {isBadHealthSign ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <HeartPulse className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold tracking-tight text-[#343B35] dark:text-[#F2F0E8]">
                      Important Update from Sage
                    </span>
                    <span className={`text-[11px] font-semibold uppercase tracking-[0.06em] ${labelTone}`}>
                      {isBadHealthSign ? 'Heads-Up' : 'On Track'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] line-clamp-1">
                    {previewLine}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] shrink-0">
                <span className="hidden sm:inline">
                  {importantUpdateOpen ? 'Close' : 'View'}
                </span>
                {importantUpdateOpen ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </div>
            </button>

            {importantUpdateOpen && (
              <div className="px-4 pb-5 pt-3 sm:px-5 space-y-4 border-t border-[#DEDCCF] dark:border-[#24352B]">
                {hasFlags && (
                  <div
                    className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${innerSurfaceTone}`}
                  >
                    <AlertTriangle className="w-4 h-4 text-[#8F3F3F] dark:text-[#E2A9A9] shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs flex-1">
                      <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                        Things Sage noticed for you today
                      </div>
                      <p className="text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                        {telemetry.flaggedMetrics.join('. ')}.
                      </p>
                    </div>
                  </div>
                )}

                {analysis ? (
                  <div className="space-y-4">
                    {reportFreshness && reportFreshness.status !== 'fresh' && reportFreshness.reason && (
                      <div className="rounded-xl border border-[#B6985A]/55 bg-[#F6F5EF] dark:bg-[#0D1611] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                        <span className="text-[#7E622B] dark:text-[#DBC189] font-medium">
                          {reportFreshness.reason}
                        </span>
                        <button
                          type="button"
                          onClick={onRunAnalysis}
                          disabled={analyzing}
                          className="min-h-[36px] px-3.5 rounded-full bg-[#284B38] dark:bg-[#78977B] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                          <span>Refresh Update</span>
                        </button>
                      </div>
                    )}
                    <div className={`rounded-xl border p-4 space-y-1.5 ${innerSurfaceTone}`}>
                      <h3 className="font-[family-name:var(--font-botanical)] text-base font-medium text-[#343B35] dark:text-[#F2F0E8]">
                        {analysis.headline}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#DDE3DC] leading-relaxed">
                        {analysis.summary}
                      </p>
                    </div>

                    {analysis.detectedFlags.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {analysis.detectedFlags.map((flag, idx) => {
                          const borderTone =
                            flag.severity === 'urgent'
                              ? 'border-[#B87B7B]/55 bg-[#F6F5EF] dark:bg-[#0D1611]'
                              : flag.severity === 'warning'
                              ? 'border-[#B6985A]/55 bg-[#F6F5EF] dark:bg-[#0D1611]'
                              : 'border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611]';
                          const flagLabelTone =
                            flag.severity === 'urgent'
                              ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                              : flag.severity === 'warning'
                              ? 'text-[#7E622B] dark:text-[#DBC189]'
                              : 'text-[#284B38] dark:text-[#A8C2AA]';
                          return (
                            <div
                              key={`${flag.metric}_${idx}`}
                              className={`rounded-xl border p-3.5 space-y-1 ${borderTone}`}
                            >
                              <div className={`text-xs font-semibold ${flagLabelTone}`}>
                                {flag.metric}
                              </div>
                              <p className="text-xs text-[#525F54] dark:text-[#DDE3DC] leading-relaxed">
                                {flag.observation}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Do More vs Do Less */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className={`rounded-xl border p-4 space-y-2.5 ${innerSurfaceTone}`}>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                          <ArrowUpRight className="w-4 h-4 shrink-0" />
                          <span>What You Should Do More</span>
                        </div>
                        <ul className="space-y-2 text-xs text-[#343B35] dark:text-[#DDE3DC]">
                          {analysis.doMore.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-2 leading-relaxed">
                              <span className="text-[#284B38] dark:text-[#91AD94] font-bold mt-0.5">+</span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className={`rounded-xl border p-4 space-y-2.5 ${innerSurfaceTone}`}>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#7E622B] dark:text-[#DBC189]">
                          <ArrowDownRight className="w-4 h-4 shrink-0" />
                          <span>What You Should Do Less</span>
                        </div>
                        <ul className="space-y-2 text-xs text-[#343B35] dark:text-[#DDE3DC]">
                          {analysis.doLess.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-2 leading-relaxed">
                              <span className="text-[#7E622B] dark:text-[#DBC189] font-bold mt-0.5">-</span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${innerSurfaceTone}`}>
                    <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      {reportFreshness?.reason ||
                        'Run a full Sage check-up to get tailored What You Should Do More & Do Less advice here.'}
                    </span>
                    <button
                      type="button"
                      onClick={onRunAnalysis}
                      disabled={analyzing}
                      className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      <img
                        src={SAGE_AVATAR_SRC}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-4 h-4 rounded-full object-cover ring-1 ring-white/50 shrink-0"
                      />
                      <span>Analyze Now</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {analyzeError && (
        <div
          role="alert"
          className="rounded-2xl border border-[#B87B7B]/55 bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#8F3F3F] dark:text-[#E2A9A9]"
        >
          <span>{analyzeError}</span>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            {sageAuthState === 'signin' && onRequireSignIn && (
              <button
                type="button"
                onClick={onRequireSignIn}
                className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                Sign In
              </button>
            )}
            {sageAuthState === 'unverified' && onRequireEmailVerification && (
              <button
                type="button"
                onClick={onRequireEmailVerification}
                className="min-h-[44px] px-4 py-2 rounded-full bg-[#7E622B] hover:bg-[#6A5122] dark:bg-[#C6A767] dark:hover:bg-[#D5B97C] text-[#F6F5EF] dark:text-[#1A160D] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                Verify Email
              </button>
            )}
            <button
              type="button"
              onClick={onRunAnalysis}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[#B87B7B]/55 font-semibold hover:bg-[#F4E8E8] dark:hover:bg-[#2D1F1F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              Retry Check
            </button>
          </div>
        </div>
      )}

      {/* Follow-up Symptom Questions */}
      {showChatArea && analysis && analysis.symptomFollowUpQuestions.length > 0 && (
        <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#343B35] dark:text-[#F2F0E8]">
            <MessageSquarePlus
              className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
              aria-hidden="true"
            />
            <span className="font-[family-name:var(--font-botanical)] text-base">
              Symptom Check-In
            </span>
            <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              · Tap to answer Sage
            </span>
          </div>
          <div className="space-y-2.5">
            {analysis.symptomFollowUpQuestions.map((question, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <p className="text-xs sm:text-sm text-[#343B35] dark:text-[#DDE3DC] leading-relaxed">
                  {question}
                </p>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={chatLoading}
                    onClick={() => handleSymptomQuickReply(question, 'Yes')}
                    className="min-h-[44px] px-4 py-2 rounded-full border border-[#B6985A]/55 bg-[#F9F6EE] dark:bg-[#231D12] text-xs font-semibold text-[#7E622B] dark:text-[#DBC189] hover:bg-[#F0E8D4] dark:hover:bg-[#2E2618] disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    Yes, I feel this
                  </button>
                  <button
                    type="button"
                    disabled={chatLoading}
                    onClick={() => handleSymptomQuickReply(question, 'No')}
                    className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    No
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Messenger Chatbox */}
      {showChatArea && (
        <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] overflow-hidden">
          {/* Chat Header with Permanent Sage Portrait */}
          <div className="px-4 py-3.5 sm:px-5 border-b border-[#DEDCCF] dark:border-[#24352B] flex flex-wrap items-center justify-between gap-3 bg-[#FAF9F5] dark:bg-[#132018]">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={SAGE_AVATAR_SRC}
                alt="Sage"
                className="w-10 h-10 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
              />

              <div className="min-w-0">
                <div className="font-[family-name:var(--font-botanical)] text-base font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                  Sage
                </div>
                <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                  {chatLoading
                    ? 'Composing reply…'
                    : SPECIALIST_MODES.find((m) => m.id === selectedAgent)?.label ??
                      'Wellness Companion'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {chatMessages.length > 0 && onArchiveChat && !showSavedChats && (
                <button
                  type="button"
                  onClick={onArchiveChat}
                  className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Save &amp; Close</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const nextOpen = !showSavedChats;
                  setShowSavedChats(nextOpen);
                  if (nextOpen && isOnline && sageAuthState === 'verified') {
                    onRefreshSavedChats?.();
                  }
                }}
                className={`min-h-[44px] px-4 py-2 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                  showSavedChats
                    ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                    : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Saved Chats ({savedSessions.length})</span>
              </button>
            </div>
          </div>

          {/* Specialist Focus Strip */}
          {!showSavedChats && (
            <div className="px-4 py-2.5 sm:px-5 border-b border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF]/80 dark:bg-[#0D1611]/70 flex items-center gap-2 overflow-x-auto">
              {SPECIALIST_MODES.map((mode) => {
                const active = selectedAgent === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setSelectedAgent(mode.id)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                      active
                        ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611]'
                        : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          )}

          {showSavedChats ? (
            <div className="p-4 sm:p-5 space-y-4 bg-[#F6F5EF] dark:bg-[#0D1611]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <h3 className="font-[family-name:var(--font-botanical)] text-base font-medium text-[#343B35] dark:text-[#F2F0E8]">
                  Saved Conversations
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {isOnline && sageAuthState === 'verified' && (
                    <button
                      type="button"
                      disabled={savedChatsRefreshing}
                      onClick={() => onRefreshSavedChats?.()}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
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
                <div className="rounded-2xl border border-[#B6985A]/50 bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3.5 flex items-start gap-3 text-xs text-[#7E622B] dark:text-[#DBC189]">
                  <WifiOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                      Internet connection required
                    </div>
                    <p className="mt-0.5 text-[#525F54] dark:text-[#A9B7AA]">
                      Connect back online to browse your saved chat history.
                    </p>
                  </div>
                </div>
              ) : sageAuthState !== 'verified' ? (
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                  <span>
                    Sign in with a verified account to view saved chats across sessions.
                  </span>
                  {sageAuthState === 'signin' && onRequireSignIn && (
                    <button
                      type="button"
                      onClick={onRequireSignIn}
                      className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      Sign In
                    </button>
                  )}
                  {sageAuthState === 'unverified' && onRequireEmailVerification && (
                    <button
                      type="button"
                      onClick={onRequireEmailVerification}
                      className="min-h-[44px] px-4 py-2 rounded-full bg-[#7E622B] hover:bg-[#6A5122] dark:bg-[#C6A767] dark:hover:bg-[#D5B97C] text-[#F6F5EF] dark:text-[#1A160D] font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      Verify Email
                    </button>
                  )}
                </div>
              ) : savedSessions.length === 0 ? (
                <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] py-6 text-center">
                  No saved conversations yet.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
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
                              <span className="text-[#284B38] dark:text-[#A8C2AA] font-semibold font-sans">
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
                            <div className="text-xs text-[#343B35] dark:text-[#F2F0E8] truncate">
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
                          <div className="border-t border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5 space-y-2.5">
                            {session.messages.map((m) => (
                              <div
                                key={m.id}
                                className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                                  m.role === 'user'
                                    ? 'ml-8 bg-[#284B38] dark:bg-[#1F3C2C] text-[#F6F5EF] rounded-tr-sm'
                                    : 'mr-6 border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] rounded-tl-sm'
                                }`}
                              >
                                <div
                                  className={`text-[10px] mb-0.5 font-medium tabular-nums ${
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
                                    `Following up on our saved chat (${formatDateShort(
                                      session.dateKey
                                    )}): "${session.preview}" — `
                                  );
                                  setShowSavedChats(false);
                                }}
                                className="min-h-[44px] px-4 py-2 rounded-full border border-[#284B38]/35 dark:border-[#78977B]/45 bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#A8C2AA] text-xs font-semibold hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                              >
                                Follow Up in Chat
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
              {/* Message Thread Canvas */}
              <div className="bg-[#F6F5EF] dark:bg-[#0D1611] px-4 sm:px-5 py-5 space-y-4 min-h-[260px] max-h-[440px] overflow-y-auto">
                {chatMessages.length > 0 && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#525F54] dark:text-[#A9B7AA] px-1">
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Clock
                        className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                        aria-hidden="true"
                      />
                      {chatLoading
                        ? 'Sage replying'
                        : draft.trim().length > 0 || isRecording || isTranscribing
                        ? 'Composing'
                        : `Idle ${formatIdleCountdown(remainingIdleMs)}`}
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

                {chatMessages.length === 0 ? (
                  <div className="space-y-4">
                    <div className="flex items-start gap-3 max-w-[90%]">
                      <img
                        src={SAGE_AVATAR_SRC}
                        alt="Sage"
                        className="w-8 h-8 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0 mt-0.5"
                      />
                      <div className="rounded-2xl rounded-tl-sm border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 text-xs sm:text-sm text-[#343B35] dark:text-[#F2F0E8] leading-relaxed">
                        <p>
                          {getSageWelcomeMessage(telemetry.preferredName, telemetry.age)}
                        </p>
                      </div>
                    </div>

                    <div className="pl-0 sm:pl-11 flex flex-wrap gap-2">
                      {(telemetry.age ? getSageQuickPrompts(telemetry.age) : DEFAULT_QUICK_PROMPTS).map((qp) => (
                        <button
                          key={qp}
                          type="button"
                          disabled={chatLoading}
                          onClick={() => submitPrompt(qp)}
                          className="min-h-[44px] px-4 py-2 rounded-2xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B] hover:bg-[#ECEAE0]/60 dark:hover:bg-[#1E2C23] transition-colors disabled:opacity-50 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          {qp}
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
                          <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tr-sm bg-[#284B38] dark:bg-[#1F3C2C] text-[#F6F5EF] px-4 py-3 text-xs sm:text-sm leading-relaxed">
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
                      <div key={msg.id} className="flex items-start gap-2.5 sm:gap-3 max-w-[94%] sm:max-w-[86%]">
                        <img
                          src={SAGE_AVATAR_SRC}
                          alt="Sage"
                          className="w-8 h-8 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0 mt-0.5"
                        />
                        <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 text-xs sm:text-sm text-[#343B35] dark:text-[#F2F0E8] leading-relaxed">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] font-medium tabular-nums">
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
                                Suggested Actions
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
                                        <img
                                          src={SAGE_AVATAR_SRC}
                                          alt=""
                                          referrerPolicy="no-referrer"
                                          className="w-4 h-4 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
                                        />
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
                    <div className="rounded-2xl rounded-tl-sm border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3">
                      <SageLoadingMotion
                        variant="inline"
                        message="Please wait, Sage is preparing your reply..."
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Notices / Errors / Photo Preview */}
              {(mediaNotice || chatError || attachedPhoto) && (
                <div className="px-4 sm:px-5 py-3 space-y-2.5 border-t border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018]">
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
                    <div
                      role="alert"
                      className="rounded-2xl border border-[#B87B7B]/55 bg-[#F6F5EF] dark:bg-[#0D1611] px-4 py-3 text-xs text-[#8F3F3F] dark:text-[#E2A9A9] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <span>{chatError}</span>
                      <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
                        {sageAuthState === 'signin' && onRequireSignIn && (
                          <button
                            type="button"
                            onClick={onRequireSignIn}
                            className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                          >
                            Sign In
                          </button>
                        )}
                        {sageAuthState === 'unverified' && onRequireEmailVerification && (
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
                          Photo ready: {attachedPhoto.name || 'Meal or wellness snapshot'}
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

              {/* Messenger Bottom Composer */}
              <form
                onSubmit={handleChatSubmit}
                className="p-3 sm:p-4 border-t border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] flex items-center gap-2"
              >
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
                  aria-label="Attach meal or health photo"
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
                  aria-label={isRecording ? 'Stop voice recording' : 'Record voice message'}
                  title={isRecording ? 'Stop recording' : 'Voice message'}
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
                      onClearChatError?.();
                    }
                  }}
                  placeholder={
                    isRecording
                      ? 'Listening...'
                      : isTranscribing
                      ? 'Transcribing voice...'
                      : 'Message Sage...'
                  }
                  aria-label="Message Sage"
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
                  aria-label="Send message to Sage"
                  className="min-h-[44px] min-w-[44px] px-4 sm:px-5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] disabled:opacity-45 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Persistent Health Professional Reminder */}
      {showChatArea && (
        <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3.5 flex items-start gap-3">
          <HeartPulse
            className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
            <span className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
              Friendly Care Note:{' '}
            </span>
            {analysis?.professionalReminder ??
              (getAgeAudienceTier(telemetry.age) === 'child'
                ? 'Sage is here to share helpful wellness tips, not replace a doctor. Please always tell a parent, guardian, or doctor right away if anything hurts or feels unusual.'
                : 'Sage shares everyday wellness guidance and does not replace a doctor. Please check in with a doctor or healthcare professional anytime something feels strange, painful, or does not get better.')}
          </p>
        </div>
      )}
    </section>
  );
}
