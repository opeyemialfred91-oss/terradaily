export type AiProviderId = 'gemini' | 'openai';

export interface AiCapabilities {
  structuredJson: boolean;
  chatWithTools: boolean;
  decisionClassification: boolean;
  audioTranscription: boolean;
  speechSynthesis: boolean;
  webSearch: boolean;
  urlContext: boolean;
}

export type NormalizedSchemaType =
  | 'object'
  | 'array'
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean';

export interface NormalizedJsonSchema {
  type: NormalizedSchemaType;
  description?: string;
  enum?: string[];
  properties?: Record<string, NormalizedJsonSchema>;
  required?: string[];
  items?: NormalizedJsonSchema;
  additionalProperties?: boolean;
}

export interface AiChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AiImageAttachment {
  mimeType: string;
  dataBase64: string;
}

export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: NormalizedJsonSchema;
}

export interface AiToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AiGroundingSource {
  title: string;
  uri: string;
}

export interface GenerateTextParams {
  prompt?: string;
  messages?: AiChatTurn[];
  attachment?: AiImageAttachment | null;
  systemInstruction?: string;
  model?: string;
  timeoutMs?: number;
  maxAttempts?: number;
}

export interface GenerateStructuredJsonParams {
  schemaName: string;
  schema: NormalizedJsonSchema;
  prompt?: string;
  messages?: AiChatTurn[];
  attachment?: AiImageAttachment | null;
  systemInstruction?: string;
  model?: string;
  timeoutMs?: number;
  maxAttempts?: number;
}

export interface GenerateChatWithToolsParams {
  messages: AiChatTurn[];
  attachment?: AiImageAttachment | null;
  systemInstruction: string;
  tools: AiToolDefinition[];
  enableWebSearch?: boolean;
  enableUrlContext?: boolean;
  strictCapabilities?: boolean;
  model?: string;
  timeoutMs?: number;
  maxSteps?: number;
  onToolCall: (call: AiToolCall) => Promise<Record<string, unknown>> | Record<string, unknown>;
}

export interface GenerateChatWithToolsResult {
  text: string;
  sources: AiGroundingSource[];
  webSearchUsed: boolean;
  urlContextUsed: boolean;
  model: string;
}

export interface TranscribeAudioParams {
  audioBase64: string;
  mimeType: string;
  prompt?: string;
  model?: string;
  timeoutMs?: number;
}

export interface TranscribeAudioResult {
  text: string;
  model: string;
}

export interface SynthesizeSpeechParams {
  text: string;
  style?: string;
  voiceName?: string;
  languageCode?: string;
  model?: string;
  timeoutMs?: number;
}

export interface SynthesizeSpeechResult {
  audioBase64: string;
  mimeType: string;
  model: string;
}

export interface LlmProvider {
  readonly id: AiProviderId;
  readonly capabilities: AiCapabilities;
  readonly defaultModel: string;
  generateText(params: GenerateTextParams): Promise<string>;
  generateStructuredJson<T extends Record<string, unknown> = Record<string, unknown>>(
    params: GenerateStructuredJsonParams
  ): Promise<T>;
  generateChatWithTools(params: GenerateChatWithToolsParams): Promise<GenerateChatWithToolsResult>;
  transcribeAudio(params: TranscribeAudioParams): Promise<TranscribeAudioResult>;
  synthesizeSpeech(params: SynthesizeSpeechParams): Promise<SynthesizeSpeechResult>;
}
