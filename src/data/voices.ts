import type { ScriptLanguage } from '../types/studio';

export type VoiceCategory = 'Man' | 'Girl' | 'Child';

export interface VoicePersona {
  id: string;
  name: string;
  category: VoiceCategory;
  description: string;
  /** Pitch multiplier for browser Web Speech & local synthesis */
  pitch: number;
  /** Default rate multiplier */
  rate: number;
  /** Base acoustic frequency (Hz) for offline timing guide */
  baseFreqHz: number;
  /** Preferred Gemini prebuilt voice */
  geminiVoice: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  /** Expressive voice design direction sent to Gemini 3.8 TTS */
  geminiStyle: string;
  /** Preferred edge-tts voices by language */
  edgeVoice: Record<ScriptLanguage, string>;
  /** espeak-ng voice variant suffix */
  espeakVariant: string;
}

export const VOICE_CATEGORIES: Array<'All' | VoiceCategory> = [
  'All',
  'Man',
  'Girl',
  'Child',
];

export const VOICE_PERSONAS: VoicePersona[] = [
  {
    id: 'man_deep',
    name: 'Arjun · Deep Documentary',
    category: 'Man',
    description: 'Grounded, calm male baritone suited for history, science, and explainers.',
    pitch: 0.9,
    rate: 0.96,
    baseFreqHz: 118,
    geminiVoice: 'Charon',
    geminiStyle: 'Deep, grounded adult male documentary narrator with calm authority and crisp diction',
    edgeVoice: {
      English: 'en-GB-RyanNeural - en-GB (Male)',
      Hindi: 'hi-IN-MadhurNeural - hi-IN (Male)',
      Hinglish: 'en-US-AndrewMultilingualNeural - en-US (Male)',
    },
    espeakVariant: 'm3',
  },
  {
    id: 'man_energetic',
    name: 'Kabir · Energetic Host',
    category: 'Man',
    description: 'Upbeat young male creator voice with punchy short-form pacing.',
    pitch: 0.97,
    rate: 1.04,
    baseFreqHz: 148,
    geminiVoice: 'Puck',
    geminiStyle: 'Energetic, friendly young adult male short-form video host with lively cadence',
    edgeVoice: {
      English: 'en-US-AndrewMultilingualNeural - en-US (Male)',
      Hindi: 'hi-IN-MadhurNeural - hi-IN (Male)',
      Hinglish: 'en-IN-PrabhatNeural - en-IN (Male)',
    },
    espeakVariant: 'm2',
  },
  {
    id: 'girl_bright',
    name: 'Meera · Bright Narrator',
    category: 'Girl',
    description: 'Clear, expressive young woman voice for fast hooks and modern topics.',
    pitch: 1.08,
    rate: 1.02,
    baseFreqHz: 235,
    geminiVoice: 'Kore',
    geminiStyle: 'Bright, clear young woman narrator with engaging, articulate short-form delivery',
    edgeVoice: {
      English: 'en-US-AvaMultilingualNeural - en-US (Female)',
      Hindi: 'hi-IN-SwaraNeural - hi-IN (Female)',
      Hinglish: 'en-IN-NeerjaExpressiveNeural - en-IN (Female)',
    },
    espeakVariant: 'f3',
  },
  {
    id: 'girl_warm',
    name: 'Ananya · Warm Storyteller',
    category: 'Girl',
    description: 'Smooth, conversational female tone ideal for psychology and lifestyle stories.',
    pitch: 1.03,
    rate: 0.97,
    baseFreqHz: 208,
    geminiVoice: 'Zephyr',
    geminiStyle: 'Warm, conversational young female storyteller with natural breathing and calm warmth',
    edgeVoice: {
      English: 'en-US-AriaNeural - en-US (Female)',
      Hindi: 'hi-IN-SwaraNeural - hi-IN (Female)',
      Hinglish: 'en-IN-NeerjaNeural - en-IN (Female)',
    },
    espeakVariant: 'f2',
  },
  {
    id: 'child_curious',
    name: 'Riya · Curious Child',
    category: 'Child',
    description: 'Playful, enthusiastic child voice for fun facts and wonder-filled hooks.',
    pitch: 1.12,
    rate: 1.04,
    baseFreqHz: 315,
    geminiVoice: 'Puck',
    geminiStyle: 'Playful, curious 9-year-old child voice with bright youthful timbre and genuine excitement',
    edgeVoice: {
      English: 'en-US-AnaNeural - en-US (Female)',
      Hindi: 'hi-IN-SwaraNeural - hi-IN (Female)',
      Hinglish: 'en-US-AnaNeural - en-US (Female)',
    },
    espeakVariant: 'f5',
  },
  {
    id: 'child_gentle',
    name: 'Aarav · Storybook Child',
    category: 'Child',
    description: 'Soft, innocent young child voice for gentle storytelling and fables.',
    pitch: 1.06,
    rate: 0.98,
    baseFreqHz: 288,
    geminiVoice: 'Zephyr',
    geminiStyle: 'Gentle, innocent 8-year-old child voice telling a short wonder-filled story softly and clearly',
    edgeVoice: {
      English: 'en-US-AnaNeural - en-US (Female)',
      Hindi: 'hi-IN-SwaraNeural - hi-IN (Female)',
      Hinglish: 'en-US-AnaNeural - en-US (Female)',
    },
    espeakVariant: 'f4',
  },
];

export const VOICE_DEMO_LINES: Record<ScriptLanguage, Record<VoiceCategory, string>> = {
  English: {
    Man: 'Most people walk right past this hidden detail every single day—once you notice it, you never unsee it.',
    Girl: 'Wait a second—here is the clever engineering trick hiding inside something you use every morning.',
    Child: 'Whoa, did you know an insect with no calculator solved a prime-number puzzle millions of years ago?',
  },
  Hindi: {
    Man: 'ज्यादातर लोग इस छोटी-सी बात को रोज़ नज़रअंदाज़ कर देते हैं, लेकिन इसके पीछे कमाल का विज्ञान छिपा है।',
    Girl: 'एक सेकंड रुकिए—जिस चीज़ को आप रोज़ इस्तेमाल करते हैं, उसके पीछे की असली कहानी आपको चौंका देगी।',
    Child: 'अरे वाह! क्या आपको पता है एक छोटा-सा कीड़ा बिना कैलकुलेटर के गणित का बड़ा रहस्य जानता है?',
  },
  Hinglish: {
    Man: 'Mostly log is hidden detail ko roz ignore kar dete hain—par ek baar samajh gaye toh aap kabhi nahi bhoologe.',
    Girl: 'Ek second ruko—jo cheez aap daily use karte ho, uske peeche ka smart trick aapko zaroor surprise karega.',
    Child: 'Whoa, kya aapko pata hai ek chhota sa bug bina maths padhe prime numbers count kar leta hai?',
  },
};

export function getVoicePersonaById(id: string): VoicePersona {
  return VOICE_PERSONAS.find((v) => v.id === id) || VOICE_PERSONAS[0];
}
