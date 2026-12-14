import type { AiExplainResult } from '../../shared/types.ts';
import type { DB } from '../db.ts';
import { getSettings } from '../db.ts';
import { HttpError } from '../http.ts';
import { getQuestionRow, parseErrorTypes, parseOptions } from '../questions.ts';

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function endpoint(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/.test(base)) return base;
  return `${base}/chat/completions`;
}

async function chat(db: DB, messages: ChatMessage[], maxTokens = 800): Promise<{ model: string; text: string }> {
  const settings = getSettings(db);
  const ai = settings.ai;
  if (!ai.apiKey) {
    throw new HttpError(400, '尚未配置 AI API Key。基础学习与刷题功能不依赖 AI，可继续使用；如需 AI 讲解，请在设置页填写。', 'ai_not_configured');
  }
  if (!ai.enabled) {
    throw new HttpError(400, 'AI 功能当前处于关闭状态，请在设置页开启。', 'ai_disabled');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(endpoint(ai.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ai.apiKey}`,
      },
      body: JSON.stringify({
        model: ai.model,
        messages,
        temperature: ai.temperature,
        max_tokens: maxTokens,
        stream: false,
      }),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 300);
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string } };
        if (parsed.error?.message) detail = parsed.error.message;
      } catch { /* keep raw */ }
      throw new HttpError(502, `AI 服务返回 ${res.status}：${detail}`, 'ai_upstream_error');
    }
    let payload: {
      model?: string;
      choices?: { message?: { content?: string } }[];
    };
    try {
      payload = JSON.parse(text);
    } catch {
      throw new HttpError(502, 'AI 服务返回了非 JSON 内容', 'ai_bad_response');
    }
    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) throw new HttpError(502, 'AI 没有返回内容，请检查模型名是否正确', 'ai_empty');
    return { model: payload.model ?? ai.model, text: content };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    const message = e instanceof Error ? e.message : String(e);
    if (message.includes('aborted') || message.includes('abort')) {
      throw new HttpError(504, 'AI 请求超时（45 秒），请稍后重试', 'ai_timeout');
    }
    throw new HttpError(502, `无法连接 AI 服务：${message}`, 'ai_network_error');
  } finally {
    clearTimeout(timer);
  }
}

export async function explainQuestion(db: DB, questionId: string, selected: string): Promise<AiExplainResult> {
  const row = getQuestionRow(db, questionId);
  if (!row) throw new HttpError(404, '题目不存在');
  const options = parseOptions(row);
  const errorTypes = parseErrorTypes(row);
  const selectedUpper = String(selected ?? '').toUpperCase();
  const selectedOption = options.find((o) => o.key === selectedUpper);
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: '你是一位熟悉广东普通专升本英语考试的中文英语老师，学生英语基础薄弱，高中主要学日语。'
        + '请用简洁的中文讲解这道语法单选题：1) 正确答案为什么成立；2) 学生选的选项为什么错；'
        + '3) 给一句可记住的判断口诀。不要重复整道题，不要使用 Markdown 标题，控制在 260 字以内。',
    },
    {
      role: 'user',
      content: `题干：${row.stem}\n选项：${options.map((o) => `${o.key}. ${o.text}`).join('；')}\n`
        + `正确答案：${row.answer}\n题库解析：${row.explanation}\n`
        + `学生选择：${selectedUpper || '未选'}${selectedOption ? `（${selectedOption.text}）` : ''}\n`
        + `错误类型标签：${errorTypes.join(', ')}`,
    },
  ];
  const out = await chat(db, messages, 900);
  return { ok: true, model: out.model, text: out.text };
}

export async function testAiConnection(db: DB): Promise<{ ok: boolean; model: string; latencyMs: number; reply: string }> {
  const started = Date.now();
  const out = await chat(db, [
    { role: 'system', content: '你是一个连通性测试助手，请只回复：连接成功' },
    { role: 'user', content: 'ping' },
  ], 20);
  return { ok: true, model: out.model, latencyMs: Date.now() - started, reply: out.text };
}

export async function aiCoach(db: DB, payload: { kpTitle?: string; message?: string }): Promise<{ ok: boolean; model: string; text: string }> {
  const message = String(payload.message ?? '').slice(0, 1000);
  if (!message.trim()) throw new HttpError(400, '请输入想问的问题');
  const out = await chat(db, [
    {
      role: 'system',
      content: '你是广东专升本英语学习教练，用中文回答，解释要具体到语法结构，避免空泛鼓励。回答控制在 300 字以内。',
    },
    {
      role: 'user',
      content: `${payload.kpTitle ? `我正在学：${payload.kpTitle}\n` : ''}${message}`,
    },
  ], 1000);
  return { ok: true, model: out.model, text: out.text };
}

/**
 * 预留：主观题（句子纠错 / 翻译 / 写作）的 AI 评阅接口。
 * V1 界面尚未开放提交入口，但接口与配置已打通，后续可直接接入。
 */
export async function gradeSubjective(
  db: DB,
  payload: { kind?: string; prompt?: string; reference?: string; answer?: string },
): Promise<{ ok: boolean; model: string; text: string }> {
  const kindMap: Record<string, string> = {
    sentence_correction: '句子纠错',
    translation: '英汉互译',
    writing: '英语写作',
  };
  const kind = kindMap[String(payload.kind ?? '')] ?? '';
  const prompt = String(payload.prompt ?? '').slice(0, 2000);
  const answer = String(payload.answer ?? '').slice(0, 4000);
  if (!kind) throw new HttpError(400, 'kind 必须是 sentence_correction / translation / writing');
  if (!answer.trim()) throw new HttpError(400, '缺少待评阅的答案');
  const out = await chat(db, [
    {
      role: 'system',
      content: `你是广东专升本英语阅卷老师，正在批改${kind}。请输出四部分：得分（满分 100）、错误清单（指出具体语法点）、修改后的参考版本、一句可执行的改进建议。用中文说明，总长度不超过 500 字。`,
    },
    {
      role: 'user',
      content: `题目：${prompt || '（未提供题目）'}\n${payload.reference ? `参考要点：${String(payload.reference).slice(0, 2000)}\n` : ''}学生答案：${answer}`,
    },
  ], 1200);
  return { ok: true, model: out.model, text: out.text };
}
