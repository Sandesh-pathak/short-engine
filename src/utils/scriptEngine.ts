import type {
  PublishMetadata,
  ScriptLanguage,
  ScriptSegment,
  SegmentLabel,
} from '../types/studio';
import {
  findCatalogTopic,
  getLocalizedTopicContent,
} from '../data/topicLocalizations';

const LABEL_SEQUENCE: SegmentLabel[] = [
  'Hook',
  'Setup',
  'Development',
  'Turn',
  'Payoff',
  'Callback',
  'CTA',
];

export const DEFAULT_CTA_BY_LANGUAGE: Record<ScriptLanguage, string> = {
  English:
    'If this surprised you, tap like, subscribe for more sharp stories, share it with one curious friend, and tell me in the comments what topic we should unpack next.',
  Hindi:
    'अगर यह जानकारी आपको दिलचस्प लगी, तो वीडियो को लाइक करें, चैनल को सब्सक्राइब करें, अपने दोस्तों के साथ शेयर करें और कमेंट में बताएं कि अगला टॉपिक कौन सा होना चाहिए।',
  Hinglish:
    'Agar yeh story aapko interesting lagi, toh video ko like karo, channel subscribe karo, apne ek curious dost ke saath share karo, aur comment mein batao next kaunsa topic cover karein!',
};

/**
 * Extracts a clean, compact subject phrase from a custom English question-style topic
 * so it never reads like a pasted English headline inside a Hinglish/Hindi sentence.
 */
function extractShortSubject(rawTopic: string): string {
  const cleaned = rawTopic
    .trim()
    .replace(/[?!.]+$/, '')
    .replace(
      /^(why|how|what actually happens when|what happens when|the secret behind|the hidden reason behind|the real reason behind|the tactical mystery behind|the deeper symbolism behind)\s+/i,
      ''
    )
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 5) return cleaned || rawTopic.trim();
  return words.slice(0, 5).join(' ');
}

/**
 * Heuristic check to detect whether a custom angle is a full English sentence
 * (no Devanagari and no common Hinglish function words).
 */
function looksLikePureEnglishSentence(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/[\u0900-\u097F]/.test(trimmed)) return false;
  const hinglishMarkers = /\b(hai|hain|tha|thi|the|aur|mein|ke|ki|ka|se|par|pe|yeh|woh|kya|kyun|kaise|nahi|bhi|jab|tab|toh|apne|aap|isse|iske|jaata|jaati|hota|hoti|karte|karta|liye|peeche)\b/i;
  if (hinglishMarkers.test(trimmed)) return false;
  return trimmed.split(/\s+/).length >= 6;
}

/**
 * Zero-cost local short-form script generator supporting English, Hindi, and Hinglish.
 * Builds a structured 7-beat narrative (Hook -> Setup -> Development -> Turn -> Payoff -> Callback -> CTA).
 */
export function generateLocalScriptDraft(params: {
  topicId?: string;
  topic: string;
  angle?: string;
  hookIdea?: string;
  language: ScriptLanguage;
  tone: string;
  targetSeconds?: number;
  customCta?: string;
}): {
  script: string;
  cta: string;
  localizedTopic: string;
  localizedAngle: string;
  segments: Array<{ label: SegmentLabel; text: string; visualCue: string }>;
  publish: PublishMetadata;
} {
  const isLongVideo = (params.targetSeconds ?? 60) >= 120;
  const catalogMatch = findCatalogTopic({ id: params.topicId, title: params.topic });
  const localizedCatalog = catalogMatch
    ? getLocalizedTopicContent(catalogMatch, params.language)
    : null;

  const topic =
    localizedCatalog?.title ||
    params.topic.trim() ||
    (params.language === 'Hindi'
      ? 'रोज़मर्रा की एक अनजानी कहानी'
      : params.language === 'Hinglish'
        ? 'Ek Chhupi Hui Real Story'
        : 'An Everyday Hidden Mechanism');

  const rawAngle = localizedCatalog?.angle || params.angle?.trim() || '';
  const localizedHook = localizedCatalog?.hookIdea || params.hookIdea?.trim() || '';
  const cta = params.customCta?.trim() || DEFAULT_CTA_BY_LANGUAGE[params.language];
  const shortSubject = extractShortSubject(topic);

  let segments: Array<{ label: SegmentLabel; text: string; visualCue: string }>;
  let finalAngle = rawAngle;

  if (params.language === 'Hindi') {
    const isNativeHindiTopic = Boolean(localizedCatalog) || /[\u0900-\u097F]/.test(topic);
    const isNativeHindiAngle = Boolean(localizedCatalog) || /[\u0900-\u097F]/.test(rawAngle);
    finalAngle = isNativeHindiAngle
      ? rawAngle
      : 'इसके पीछे एक बेहद स्मार्ट सोच और सटीक तकनीक काम करती है, जिस पर ज़्यादातर लोग कभी ध्यान नहीं देते।';

    const hookText = localizedCatalog?.hookIdea
      ? localizedCatalog.hookIdea
      : isNativeHindiTopic
        ? `क्या आपने कभी सोचा है कि ${topic} के पीछे असली कहानी क्या है?`
        : `ज़्यादातर लोग ${shortSubject} के पीछे छिपी असली कहानी नहीं जानते—और एक बार इसे जान लेने के बाद आपका नज़रिया बदल जाएगा।`;

    const callbackText = isNativeHindiTopic
      ? `तो अगली बार जब ${topic} का ज़िक्र आए, तो आपको तुरंत इसके पीछे का असली कारण याद आ जाएगा।`
      : `तो अगली बार जब भी आपके सामने ${shortSubject} आए, तो आपको तुरंत इसके पीछे का असली राज़ याद आ जाएगा।`;

    segments = [
      {
        label: 'Hook',
        text: hookText,
        visualCue: `प्रभावशाली ओपनिंग फ़्रेम: ${topic}`,
      },
      {
        label: 'Setup',
        text: `ऊपर से देखने में यह बिल्कुल सामान्य बात लगती है, जिसे ज़्यादातर लोग एक सेकंड में नज़रअंदाज़ कर देते हैं।`,
        visualCue: 'संदर्भ स्थापित करने वाला स्पष्ट दृश्य',
      },
      {
        label: 'Development',
        text: `असली वजह यह है कि ${finalAngle} शुरुआत में यह छोटी-सी बात लगती है, लेकिन इसका असर बहुत गहरा होता है।`,
        visualCue: 'मुख्य तकनीक या कहानी का नज़दीकी दृश्य',
      },
      {
        label: 'Turn',
        text: `और असली मोड़ तब आता है जब हम इसके दूसरे पहलू को देखते हैं—जो चीज़ सामान्य लगती थी, वही सबसे बड़ा गेम-चेंजर निकलती है।`,
        visualCue: 'कहानी के मोड़ को उभारने वाला हाई-कॉन्ट्रास्ट फ़्रेम',
      },
      {
        label: 'Payoff',
        text: `यही कारण है कि आज भी विशेषज्ञ इसे बेहतरीन उदाहरण मानते हैं—छोटा विचार, लेकिन गहरा और टिकाऊ नतीजा।`,
        visualCue: 'मुख्य सीख दिखाने वाला साफ़ टेक्स्ट कार्ड',
      },
      {
        label: 'Callback',
        text: callbackText,
        visualCue: 'पहले दृश्य से जुड़ता हुआ समापन फ़्रेम',
      },
      {
        label: 'CTA',
        text: cta,
        visualCue: 'लाइक, सब्सक्राइब, शेयर और कमेंट के लिए अंतिम कार्ड',
      },
    ];
  } else if (params.language === 'Hinglish') {
    const isHinglishFriendlyTopic =
      Boolean(localizedCatalog) || !looksLikePureEnglishSentence(topic);
    const isHinglishFriendlyAngle =
      Boolean(localizedCatalog) || (Boolean(rawAngle) && !looksLikePureEnglishSentence(rawAngle));

    finalAngle = isHinglishFriendlyAngle
      ? rawAngle
      : `Iske peeche ek smart design aur sharp thinking kaam karti hai jo har chhoti detail ko control karti hai.`;

    const hookText = localizedCatalog?.hookIdea
      ? localizedCatalog.hookIdea
      : isHinglishFriendlyTopic
        ? `Ek second ruko—kya aapko pata hai ${topic} ke peeche ki asli kahani kya hai?`
        : `Ek second ruko—${shortSubject} ke peeche ek aisi real story chhupi hai jo 99% log miss kar dete hain.`;

    const callbackText = isHinglishFriendlyTopic
      ? `Ab next time jab bhi ${topic} ka zikr aaye, toh aapko iske peeche ka asli secret turant yaad aa jayega.`
      : `Ab next time jab bhi ${shortSubject} aapke saamne aaye, toh aap wahi hidden detail sabse pehle notice karoge.`;

    segments = [
      {
        label: 'Hook',
        text: hookText,
        visualCue: `Punchy opener introducing: ${topic}`,
      },
      {
        label: 'Setup',
        text: `Upar se dekhne mein yeh bilkul normal lagta hai, jise zyada tar log ek second mein scroll karke ignore kar dete hain.`,
        visualCue: 'Fast editorial establishing shot setting context',
      },
      {
        label: 'Development',
        text: `Asli baat yeh hai: ${finalAngle} Pehle dekhne mein yeh chhota sa point lagta hai, lekin iska actual impact bahut bada hota hai.`,
        visualCue: 'Focused visual breakdown highlighting the main detail',
      },
      {
        label: 'Turn',
        text: `Aur asli twist yahan aata hai—jo cheez sabko coincidence ya simple lagti thi, woh actually poori planning aur smart logic ka natija thi.`,
        visualCue: 'High-contrast frame shift emphasizing the twist',
      },
      {
        label: 'Payoff',
        text: `Isi liye yeh idea aaj bhi itna powerful hai: jab aap asli problem ko smart tareeke se solve karte ho, toh result khud bolta hai.`,
        visualCue: 'Key takeaway card with crisp typography',
      },
      {
        label: 'Callback',
        text: callbackText,
        visualCue: 'Closing frame echoing the opening scene',
      },
      {
        label: 'CTA',
        text: cta,
        visualCue: 'End card prompting like, subscribe, share, and comment',
      },
    ];
  } else {
    finalAngle =
      rawAngle ||
      'There is a surprising design decision hidden right in plain sight that most people walk past every day.';

    const hookText = localizedHook
      ? localizedHook
      : `Most people miss the real reason behind ${topic}—and once you hear it, you cannot unsee it.`;

    segments = [
      {
        label: 'Hook',
        text: hookText,
        visualCue: `High-contrast opener framing: ${topic}`,
      },
      {
        label: 'Setup',
        text: `On the surface it looks completely ordinary, the kind of detail you scroll past in half a second.`,
        visualCue: 'Establishing editorial frame introducing everyday context',
      },
      {
        label: 'Development',
        text: `Here is what is actually happening: ${finalAngle} Every piece of that setup was solving a surprisingly tough constraint.`,
        visualCue: 'Focused detail panel illustrating the core mechanism',
      },
      {
        label: 'Turn',
        text: `Here is the twist nobody expects: what looked like a minor quirk turned out to be the exact reason the entire thing worked.`,
        visualCue: 'Visual pacing shift emphasizing the narrative turn',
      },
      {
        label: 'Payoff',
        text: `That is the real takeaway—great breakthroughs rarely come from brute force; they come from reframing the constraint.`,
        visualCue: 'Crisp typographic takeaway card',
      },
      {
        label: 'Callback',
        text: `So the next time ${shortSubject} crosses your path, you will immediately spot the hidden trick behind it.`,
        visualCue: 'Visual callback tying back to scene 1',
      },
      {
        label: 'CTA',
        text: cta,
        visualCue: 'Clean closing CTA card encouraging like, subscribe, share, and comment',
      },
    ];
  }

  if (isLongVideo) {
    // Expand Development and Payoff beats for 2-10 minute video pacing
    segments = segments.map((seg) => {
      if (seg.label === 'Development') {
        const extra =
          params.language === 'Hindi'
            ? ' जब हम इसे चरण-दर-चरण समझते हैं, तो हर छोटे निर्णय और ऐतिहासिक संदर्भ की भूमिका साफ़ दिखाई देती है। यही विस्तार इस विषय को केवल एक तथ्य नहीं, बल्कि एक पूरी और रोचक कहानी बना देता है।'
            : params.language === 'Hinglish'
              ? ' Jab hum ise step-by-step aur real-world examples ke saath samajhte hain, toh har chhote decision ke peeche ka asli logic bilkul clear ho jaata hai. Isi depth ki wajah se yeh sirf ek fact nahi, balki ek complete aur unforgettable breakdown ban jaata hai.'
              : ' When we unpack this step by step with concrete context and real-world examples, every seemingly minor constraint fits together into a much bigger system that rewards careful observation.';
        return { ...seg, text: `${seg.text}${extra}` };
      }
      if (seg.label === 'Payoff') {
        const extra =
          params.language === 'Hindi'
            ? ' अगली बार जब भी आप किसी जटिल प्रणाली या कहानी को देखें, तो इस मूल सिद्धांत को ज़रूर याद रखें—क्योंकि बड़ी सफलताएँ हमेशा स्पष्ट सोच से शुरू होती हैं।'
            : params.language === 'Hinglish'
              ? ' Agli baar jab bhi aap kisi badi problem ya system ko dekhein, toh is core principle ko yaad rakhna—kyunki bade breakthroughs hamesha smart framing aur clarity se aate hain.'
              : ' The next time you evaluate a complex system or long-running story, look for this exact underlying principle—because lasting breakthroughs almost always start with seeing the real constraint clearly.';
        return { ...seg, text: `${seg.text}${extra}` };
      }
      return seg;
    });
  }

  const script = segments.map((s) => `[${s.label}]\n${s.text}`).join('\n\n');
  const publish = buildLocalPublishMetadata(
    topic,
    finalAngle,
    params.language,
    params.targetSeconds
  );

  return {
    script,
    cta,
    localizedTopic: topic,
    localizedAngle: finalAngle,
    segments,
    publish,
  };
}

/**
 * Automatically parses any script (tagged or free-form paragraphs/sentences) into
 * structured short-form segments: Hook, Setup, Development, Turn, Payoff, Callback, CTA.
 */
export function parseScriptIntoSegments(
  rawScript: string,
  existingSegments: ScriptSegment[] = []
): ScriptSegment[] {
  const trimmed = rawScript.trim();
  if (!trimmed) return [];

  // Check if the script has explicit [Label] markers
  const tagRegex = /\[(Hook|Setup|Development|Turn|Payoff|Callback|CTA)\]\s*\n?([\s\S]*?)(?=\[(?:Hook|Setup|Development|Turn|Payoff|Callback|CTA)\]|$)/gi;
  const taggedMatches = Array.from(trimmed.matchAll(tagRegex));

  let rawBlocks: Array<{ label?: SegmentLabel; text: string }> = [];

  if (taggedMatches.length >= 2) {
    rawBlocks = taggedMatches
      .map((m) => ({
        label: normalizeSegmentLabel(m[1]),
        text: m[2].trim(),
      }))
      .filter((b) => b.text.length > 0);
  } else {
    // Split by blank lines first; if only 1 block, split by sentences into ~5-7 crisp beats
    const paragraphs = trimmed
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (paragraphs.length >= 3) {
      rawBlocks = paragraphs.map((p) => ({ text: p }));
    } else {
      const sentences = trimmed
        .split(/(?<=[.!?।])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (sentences.length <= 7) {
        rawBlocks = sentences.map((s) => ({ text: s }));
      } else {
        // Group sentences evenly into 6-7 segments
        const targetCount = 6;
        const perGroup = Math.ceil(sentences.length / targetCount);
        for (let i = 0; i < sentences.length; i += perGroup) {
          rawBlocks.push({ text: sentences.slice(i, i + perGroup).join(' ') });
        }
      }
    }
  }

  return rawBlocks.map((block, idx) => {
    const label = block.label || inferLabelByPosition(idx, rawBlocks.length, block.text);
    const prev = existingSegments[idx];
    const textUnchanged = prev && prev.text.trim() === block.text.trim();

    return {
      id: prev?.id || `seg_${idx + 1}_${Date.now().toString(36).slice(-4)}`,
      label,
      text: block.text,
      visualCue: prev?.visualCue || `${label}: Visual framing supporting "${block.text.slice(0, 64)}"`,
      approvedAudio: textUnchanged ? prev.approvedAudio : null,
      candidateAudio: textUnchanged ? prev.candidateAudio : null,
      startSec: textUnchanged ? prev.startSec : undefined,
      endSec: textUnchanged ? prev.endSec : undefined,
    };
  });
}

function normalizeSegmentLabel(raw: string): SegmentLabel {
  const lower = raw.toLowerCase();
  const found = LABEL_SEQUENCE.find((l) => l.toLowerCase() === lower);
  return found || 'Development';
}

function inferLabelByPosition(index: number, total: number, text: string): SegmentLabel {
  const lower = text.toLowerCase();
  if (
    index === total - 1 &&
    /(subscribe|like|comment|share|follow|सब्सक्राइब|लाइक|कमेंट|शेयर)/i.test(lower)
  ) {
    return 'CTA';
  }
  if (index === 0) return 'Hook';
  if (total === 2) return index === 1 ? 'Payoff' : 'Hook';
  if (index === 1) return 'Setup';
  if (index === total - 1) return 'Callback';
  if (index === total - 2) return 'Payoff';
  if (index === Math.floor(total / 2)) return 'Turn';
  return 'Development';
}

export function estimateReadingSeconds(text: string): number {
  const words = text
    .replace(/\[(Hook|Setup|Development|Turn|Payoff|Callback|CTA)\]/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(0, Math.round(words / 2.5));
}

export function countWords(text: string): number {
  const cleaned = text
    .replace(/\[(Hook|Setup|Development|Turn|Payoff|Callback|CTA)\]/gi, '')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function buildLocalPublishMetadata(
  topic: string,
  angle: string,
  language: ScriptLanguage,
  targetSeconds = 60
): PublishMetadata {
  const isLongVideo = targetSeconds >= 120;
  const cleanTitle = topic.length > 72 ? `${topic.slice(0, 69)}...` : topic;
  const slugWords = topic
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 4);

  const baseTags = isLongVideo
    ? ['#YouTubeVideo', '#Explainer', '#DeepDive']
    : ['#Shorts', '#YouTubeShorts', '#Reels'];
  if (language === 'Hindi') baseTags.push(isLongVideo ? '#HindiVideo' : '#HindiShorts');
  if (language === 'Hinglish') baseTags.push('#Hinglish');

  const dynamicTags = slugWords.map(
    (w) => `#${w.charAt(0).toUpperCase()}${w.slice(1)}`
  );

  const hashtags = Array.from(new Set([...dynamicTags, ...baseTags])).slice(0, 7);

  const pinnedComment =
    language === 'Hindi'
      ? 'इस कहानी का कौन-सा हिस्सा आपको सबसे ज्यादा चौंकाने वाला लगा? कमेंट में ज़रूर बताएं!'
      : language === 'Hinglish'
        ? 'Is story ka kaunsa part aapko sabse zyada surprising laga? Neeche comment mein batao!'
        : 'Which detail in this story surprised you most? Drop your next topic request below!';

  const footerLine =
    language === 'Hindi'
      ? 'ऐसे ही और दिलचस्प शॉर्ट्स के लिए लाइक, शेयर और सब्सक्राइब करें।'
      : language === 'Hinglish'
        ? 'Aisi aur interesting stories ke liye like, share aur subscribe zaroor karo!'
        : 'Like, share, and subscribe for more crisp short-form stories.';

  return {
    title: cleanTitle,
    description: `${cleanTitle}\n\n${angle}\n\n${footerLine}\n\n${hashtags.join(' ')}`,
    hashtags,
    pinnedComment,
  };
}

function formatSrtTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(sec: number): string {
  return formatSrtTime(sec).replace(',', '.');
}

export function generateSubtitlesFromTimings(
  items: Array<{ text: string; startSec: number; endSec: number }>
): { srt: string; vtt: string } {
  const srtBlocks: string[] = [];
  const vttBlocks: string[] = ['WEBVTT\n'];

  items.forEach((item, idx) => {
    const start = item.startSec;
    const end = Math.max(start + 0.4, item.endSec);
    srtBlocks.push(
      `${idx + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${item.text.trim()}\n`
    );
    vttBlocks.push(
      `${formatVttTime(start)} --> ${formatVttTime(end)}\n${item.text.trim()}\n`
    );
  });

  return {
    srt: srtBlocks.join('\n'),
    vtt: vttBlocks.join('\n'),
  };
}
