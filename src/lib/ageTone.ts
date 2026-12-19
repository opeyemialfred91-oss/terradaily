export type AgeAudienceTier = 'child' | 'teen' | 'adult' | 'older_adult';

export function getAgeAudienceTier(age?: number | null): AgeAudienceTier {
  if (typeof age !== 'number' || !Number.isFinite(age) || age <= 0) {
    return 'adult';
  }
  if (age <= 12) return 'child';
  if (age <= 17) return 'teen';
  if (age >= 60) return 'older_adult';
  return 'adult';
}

export function getAgeToneGuidanceForPrompt(age?: number | null): string {
  const tier = getAgeAudienceTier(age);
  const ageNote = typeof age === 'number' && age > 0 ? ` (user age: ${Math.round(age)})` : '';
  switch (tier) {
    case 'child':
      return `USER AGE AUDIENCE${ageNote}: Speaking to a child. Talk like a kind, gentle parent, teacher, or family doctor. Use very simple everyday words and short cheerful sentences. Avoid clinical or adult jargon completely, and gently remind them they can share anything unusual with a parent, guardian, or trusted adult.`;
    case 'teen':
      return `USER AGE AUDIENCE${ageNote}: Speaking to a teen. Talk like an encouraging, caring coach, older sibling, or friendly doctor. Keep things straightforward, relatable, and upbeat—never preach or lecture with dry textbook words.`;
    case 'older_adult':
      return `USER AGE AUDIENCE${ageNote}: Speaking to an older adult. Talk like a deeply respectful, warm, attentive family doctor or trusted carer. Keep guidance clear, gentle, easy to scan, and practical—focus on comfort, safe movement, steady fluids, and checking in with a doctor if anything feels off.`;
    default:
      return `USER AGE AUDIENCE${ageNote}: Speaking to an adult. Talk like a warm, caring family doctor or trusted friend—direct, clear, kind, and practical, translating health insights into simple everyday steps anyone can understand.`;
  }
}

export function getSageWelcomeMessage(preferredName: string, age?: number | null): string {
  const name = preferredName || 'friend';
  const tier = getAgeAudienceTier(age);
  switch (tier) {
    case 'child':
      return `Hi ${name}! How are you feeling today? You can tell me how your body feels, show me a meal, or ask me anything—just like talking to a helper!`;
    case 'teen':
      return `Hey ${name}, how are you feeling today? Ask me anything about your food, energy, sleep, or day, or snap a meal photo anytime.`;
    case 'older_adult':
      return `Hello ${name}, how are you feeling today? Ask me anything in plain words—about how you feel, your meals, water, or your day—and I’m right here to help.`;
    default:
      return `Hi ${name}, how are you feeling today? Ask me anything directly, send a meal photo, or tap a quick topic below.`;
  }
}

export function getSageQuickPrompts(age?: number | null): string[] {
  const tier = getAgeAudienceTier(age);
  if (tier === 'child') {
    return [
      'How am I doing today?',
      'Have I had enough water today?',
      'Give me a fun health tip',
      'Help me feel energized for play',
      'Tell me a cool fact about the body',
    ];
  }
  if (tier === 'teen') {
    return [
      'How am I doing today?',
      'Did I eat and drink enough today?',
      'Give me a quick energy reset',
      'Help me turn on step tracking',
      'Share an interesting sleep or food fact',
    ];
  }
  if (tier === 'older_adult') {
    return [
      'How is my health looking today?',
      'Check if I drank enough fluids today',
      'Give me gentle movement and rest advice',
      'Help me turn on my daily step tracking',
      'Do a calm symptom and comfort check-in',
    ];
  }
  return [
    'How am I doing overall today?',
    'Do a caring symptom & comfort check-in',
    'Am I drinking and eating well today?',
    'Help me turn on my daily sensors',
    'Explain something helpful about sleep or food',
  ];
}

export function getAgeSimpleHydrationEmptyNote(age?: number | null): string {
  const tier = getAgeAudienceTier(age);
  if (tier === 'child') {
    return 'Nothing logged yet today—each time you drink water or a beverage, add it here so Sage can help keep you hydrated and feeling strong.';
  }
  if (tier === 'older_adult') {
    return 'No drinks logged yet today. Recording each glass and the time helps Sage make sure you stay comfortably hydrated all day.';
  }
  return 'Log each drink and its time so Sage can gently watch your hydration and energy balance throughout the day.';
}

export interface SanctuaryTopicStarter {
  id: string;
  category: 'app' | 'world' | 'life' | 'health';
  title: string;
  prompt: string;
}

export function getSageSanctuaryWelcome(preferredName: string, age?: number | null): string {
  const name = preferredName || 'friend';
  const tier = getAgeAudienceTier(age);
  switch (tier) {
    case 'child':
      return `Welcome to the Forest Sanctuary, ${name}! Here you can ask me anything at all—how Terra Daily works, fun questions about nature, science, school, food, or how you feel today. I will always explain things simply!`;
    case 'teen':
      return `Welcome to the Sanctuary, ${name}! Ask me anything—from how to use 3D Maps, Lamy, and Plans & Goals to everyday questions about school, tech, recipes, habits, or the world.`;
    case 'older_adult':
      return `Welcome to Sage’s Forest Sanctuary, ${name}. Feel free to ask about anything in Terra Daily or anything else on your mind—recipes, travel, daily routines, learning, or how you’re feeling—and I’ll answer clearly and warmly.`;
    default:
      return `Welcome to Sage’s Forest Sanctuary, ${name}. This space isn’t limited to health—ask about anything in Terra Daily, everyday life, learning, food, planning, or any curiosity on your mind.`;
  }
}

export function getSageSanctuaryTopics(age?: number | null): SanctuaryTopicStarter[] {
  const tier = getAgeAudienceTier(age);
  if (tier === 'child') {
    return [
      {
        id: 'app-tour',
        category: 'app',
        title: 'Show me around Terra Daily',
        prompt: 'Explain in a fun, simple way what every tool in Terra Daily does.',
      },
      {
        id: 'maps-lamy',
        category: 'app',
        title: 'Who is Lamy on Maps?',
        prompt: 'How do 3D Maps and Lamy help me find my way safely?',
      },
      {
        id: 'nature-wonder',
        category: 'world',
        title: 'Ask about nature & science',
        prompt: 'Tell me an amazing, easy-to-picture story about how trees and forests help the Earth breathe.',
      },
      {
        id: 'day-plan',
        category: 'life',
        title: 'Plan a happy day',
        prompt: 'Help me plan a fun, balanced afternoon with play, reading, and rest.',
      },
    ];
  }
  if (tier === 'older_adult') {
    return [
      {
        id: 'app-tour',
        category: 'app',
        title: 'Help with Terra Daily tools',
        prompt: 'Walk me gently through the most helpful tools in Terra Daily and how to use them.',
      },
      {
        id: 'maps-lamy',
        category: 'app',
        title: 'How Lamy & 3D Maps work',
        prompt: 'Explain clearly how to use 3D Maps and Lamy’s voice directions.',
      },
      {
        id: 'tea-cooking',
        category: 'life',
        title: 'Everyday meals & kitchen ideas',
        prompt: 'Suggest 3 comforting, simple, nourishing meals or herbal drinks I can make easily today.',
      },
      {
        id: 'curious-world',
        category: 'world',
        title: 'Explore a calm topic together',
        prompt: 'Share something thoughtful and uplifting about how time in green spaces supports longevity.',
      },
    ];
  }
  return [
    {
      id: 'app-tour',
      category: 'app',
      title: 'How Terra Daily works together',
      prompt: 'Give me a simple overview of how all the tools in Terra Daily work and how to get the most out of them.',
    },
    {
      id: 'maps-lamy',
      category: 'app',
      title: 'Using 3D Maps, Lamy & Plans',
      prompt: 'Explain how Lamy works in 3D Maps and how Plans & Goals alarms help me stay on track.',
    },
    {
      id: 'world-learn',
      category: 'world',
      title: 'Ask anything about the world',
      prompt: 'Explain an interesting everyday science or nature idea in plain, memorable words.',
    },
    {
      id: 'life-balance',
      category: 'life',
      title: 'Routines, cooking & calm focus',
      prompt: 'Help me organize a calmer, clearer routine for the rest of today—food, focus, and rest.',
    },
  ];
}
