import vocabularyJson from '../../content/vocabulary.json';
import planJson from '../../content/plan.json';

export interface VocabularyWord {
  id: string;
  word: string;
  phonetic: string;
  partOfSpeech: string;
  meaning: string;
  example: string;
  exampleCn: string;
  level: string;
}

export interface BankQuestion {
  id: string;
  chapterId: string;
  kpId: string;
  type: string;
  stem: string;
  options: { key: string; text: string }[];
  answer: string;
  explanation: string;
  difficulty: string;
  errorTypes: string[];
  source: string;
  pattern: string;
}

interface KpInfo {
  id: string;
  title: string;
  oneLiner: string;
  core: string[];
  chapterId: string;
  chapterTitle: string;
}

interface RawChapter {
  chapter: {
    id: string;
    title: string;
    knowledgePoints: { id: string; title: string; oneLiner: string; content: { core: string[] } }[];
  };
  questions: BankQuestion[];
}

const chapterModules = import.meta.glob('../../content/chapters/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, RawChapter>;

export const VOCABULARY: VocabularyWord[] = (vocabularyJson as { words: VocabularyWord[] }).words;
export const VOCABULARY_BY_ID = new Map(VOCABULARY.map((word) => [word.id, word]));
export const VOCABULARY_COUNT = VOCABULARY.length;

const questions = new Map<string, BankQuestion>();
const kps = new Map<string, KpInfo>();
const chapterTitles = new Map<string, string>();

for (const file of Object.values(chapterModules)) {
  chapterTitles.set(file.chapter.id, file.chapter.title);
  for (const kp of file.chapter.knowledgePoints) {
    kps.set(kp.id, {
      id: kp.id,
      title: kp.title,
      oneLiner: kp.oneLiner,
      core: kp.content?.core ?? [],
      chapterId: file.chapter.id,
      chapterTitle: file.chapter.title,
    });
  }
  for (const q of file.questions) questions.set(q.id, q);
}

export const QUESTION_COUNT = questions.size;
export const CHAPTER_COUNT = chapterModules ? Object.keys(chapterModules).length : (planJson.chapters?.length ?? 0);

export function getBankQuestion(id: string): BankQuestion | undefined {
  return questions.get(id);
}

export function getCorrectAnswer(id: string): string | null {
  return questions.get(id)?.answer ?? null;
}

export function getKpInfo(id: string | undefined): KpInfo | undefined {
  return id ? kps.get(id) : undefined;
}

export function getChapterTitle(id: string | undefined): string {
  return id ? chapterTitles.get(id) ?? '' : '';
}

export function findWordsInText(text: string, limit = 6): VocabularyWord[] {
  const lower = text.toLowerCase();
  const found: VocabularyWord[] = [];
  for (const word of VOCABULARY) {
    if (lower.includes(word.word.toLowerCase())) {
      found.push(word);
      if (found.length >= limit) break;
    }
  }
  return found;
}

export const PATTERN_LABEL: Record<string, string> = {
  cloze_single: '语境填空',
  sentence_choice: '句子成分',
  dialogue_choice: '情景对话',
  error_spot: '找错辨析',
  vocabulary_choice: '词汇辨析',
  cloze_logic: '语篇逻辑',
  reading_detail: '阅读细节',
  reading_main: '阅读主旨',
  reading_vocab: '阅读词义',
  reading_inference: '阅读推断',
  translation_cn2en: '汉译英',
  translation_en2cn: '英译汉',
  writing_linker: '写作衔接',
  writing_topic_sentence: '写作主题句',
  writing_choice: '写作选择',
};

export function patternLabel(pattern: string | undefined): string {
  if (!pattern) return '单选题';
  return PATTERN_LABEL[pattern] ?? pattern;
}
