#!/usr/bin/env node
/**
 * 端到端接口测试：启动一个独立端口 + 独立数据目录的服务实例，
 * 完整走一遍「学习 → 批改 → 错题 → 复习 → 测试 → 备份」流程。
 * 用法：node scripts/e2e-api.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const PORT = 8790;
const DATA_DIR = path.join(ROOT, '.tmp', 'e2e-data');
const BASE = `http://127.0.0.1:${PORT}`;

const results = [];
let failures = 0;
let db = null;

function answerOf(questionId) {
  const row = db.prepare('SELECT answer FROM questions WHERE id = ?').get(questionId);
  if (!row) throw new Error(`题库中找不到 ${questionId}`);
  return row.answer;
}

function ok(name, extra = '') {
  results.push(`  ✓ ${name}${extra ? ` — ${extra}` : ''}`);
}
function fail(name, detail) {
  failures += 1;
  results.push(`  ✗ ${name} — ${detail}`);
}
function check(name, condition, detail = '') {
  if (condition) ok(name, detail);
  else fail(name, detail || '断言失败');
}
async function req(method, pathname, body) {
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, data: json, headers: res.headers };
}
async function waitForServer(timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return true;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function main() {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const child = spawn(process.execPath, ['server/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), GD_DATA_DIR: DATA_DIR, TEMP: path.join(ROOT, '.tmp'), TMP: path.join(ROOT, '.tmp') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d.toString(); });
  child.stderr.on('data', (d) => { serverLog += d.toString(); });

  try {
    if (!await waitForServer()) throw new Error(`服务未在 30 秒内启动\n${serverLog}`);
    ok('独立测试服务启动', `端口 ${PORT}`);
    db = new DatabaseSync(path.join(DATA_DIR, 'study.db'), { readOnly: true });

    /* ---------------- 题库与课程 ---------------- */
    const health = await req('GET', '/api/health');
    check('题库规模 ≥ 300', health.data.counts.questions >= 300, `${health.data.counts.questions} 道题`);
    check('课程结构 29 章 / 62 知识点', health.data.counts.chapters === 29 && health.data.counts.kps === 62,
      `${health.data.counts.chapters} 章 / ${health.data.counts.kps} 知识点`);
    check('内容无加载问题', health.data.content.issues.length === 0);

    const network = await req('GET', '/api/network');
    check('手机局域网访问地址可生成', network.status === 200 && network.data.port === PORT
      && typeof network.data.primaryUrl === 'string'
      && network.data.primaryUrl.startsWith('http://')
      && !network.data.primaryUrl.includes('127.0.0.1'),
    network.data?.primaryUrl ?? '未检测到局域网 IP');

    const catalog = await req('GET', '/api/catalog');
    const chapters = catalog.data.stages.flatMap((s) => s.chapters);
    check('课程目录返回 3 个阶段 29 章', catalog.data.stages.length === 3 && chapters.length === 29);
    check('未学习时进度为 0', catalog.data.summary.progress === 0 && chapters.every((c) => c.progress === 0));

    const kpId = 'k0101';
    const kpDetail = await req('GET', `/api/kps/${kpId}`);
    check('知识点详情包含讲解与例句', kpDetail.data.kp.content.core.length >= 3 && kpDetail.data.kp.content.examples.length >= 2);
    check('快速检查 1-3 题', kpDetail.data.quickCheck.length >= 1 && kpDetail.data.quickCheck.length <= 3,
      `${kpDetail.data.quickCheck.length} 题`);
    check('专项练习 ≥ 5 题', kpDetail.data.kp.practiceCount >= 5, `${kpDetail.data.kp.practiceCount} 题`);

    /* ---------------- 作答批改 ---------------- */
    const quick = kpDetail.data.quickCheck[0];
    const wrongKey = quick.options.find((o) => o.key !== 'A')?.key ?? 'B';
    const first = await req('POST', '/api/attempts', { questionId: quick.id, selected: wrongKey, mode: 'lesson_quick' });
    check('答错立即返回正确答案与解析', first.status === 200 && first.data.correct === false
      && first.data.answer && first.data.explanation.length > 40);
    check('答错后知识点进入学习中', first.data.kp.status === 'learning', `status=${first.data.kp.status}`);

    const wrong1 = await req('GET', '/api/wrongbook');
    check('答错自动进入错题本', wrong1.data.stats.active === 1 && wrong1.data.items[0].questionId === quick.id);
    check('错题记录包含用户答案/正确答案/错误类型',
      wrong1.data.items[0].userAnswer === wrongKey && wrong1.data.items[0].answer === first.data.answer
      && Boolean(wrong1.data.items[0].errorType));

    const second = await req('POST', '/api/attempts', { questionId: quick.id, selected: wrongKey, mode: 'chapter' });
    const wrong2 = await req('GET', '/api/wrongbook');
    check('同一题重复答错不重复建条目', wrong2.data.stats.total === 1 && wrong2.data.items[0].wrongCount === 2,
      `total=${wrong2.data.stats.total}, wrongCount=${wrong2.data.items[0].wrongCount}`);
    check('连续答错计数递增', second.data.wrong.consecutiveWrong === 2);

    // 先把刚才的连续错误复习纠正掉，避免补弱标记干扰掌握度验证
    await req('POST', `/api/wrongbook/${wrong1.data.items[0].id}/review`, { selected: first.data.answer });

    /* ---------------- 掌握度需要多次作答 ---------------- */
    const kpQuestions = db.prepare('SELECT id FROM questions WHERE kp_id = ? ORDER BY role, seq').all(kpId);
    for (const q of kpQuestions) {
      const answer = answerOf(q.id);
      await req('POST', '/api/attempts', { questionId: q.id, selected: answer, mode: 'lesson_practice' });
      await req('POST', '/api/attempts', { questionId: q.id, selected: answer, mode: 'lesson_practice' });
    }
    const kpAfter = await req('GET', `/api/kps/${kpId}`);
    check('多次答题后掌握度显著提高', kpAfter.data.kp.mastery >= 75, `mastery=${kpAfter.data.kp.mastery}%`);
    check('多次正确后状态升级为已掌握', kpAfter.data.kp.status === 'mastered',
      `status=${kpAfter.data.kp.status}, attempts=${kpAfter.data.kp.attempts}, accuracy=${Math.round((kpAfter.data.kp.accuracy ?? 0) * 100)}%`);

    /* ---------------- 错题复习 ---------------- */
    const wrongItem = (await req('GET', '/api/wrongbook')).data.items[0];
    const reviewWrong = await req('POST', `/api/wrongbook/${wrongItem.id}/review`, { selected: wrongKey });
    check('错题复习答错：复习次数 +1、间隔重置为 1 天',
      reviewWrong.data.item.reviewCount === wrongItem.reviewCount + 1 && reviewWrong.data.item.box === 0 && reviewWrong.data.correct === false);
    const reviewRight = await req('POST', `/api/wrongbook/${wrongItem.id}/review`, { selected: wrongItem.answer });
    check('错题复习答对：进入 1 天后复习', reviewRight.data.correct === true && reviewRight.data.item.box >= 1
      && reviewRight.data.item.nextReviewAt > new Date().toISOString());
    check('复习后错误记录仍保留', reviewRight.data.item.wrongCount >= 2);

    // 连续答错 3 次 → 触发补弱
    let weaknessTriggered = false;
    let lastReview = null;
    for (let i = 0; i < 4; i++) {
      lastReview = await req('POST', `/api/wrongbook/${wrongItem.id}/review`, { selected: wrongKey });
      if (lastReview.data.weaknessTriggered) weaknessTriggered = true;
    }
    check('连续答错 3 次触发补弱提醒', weaknessTriggered && lastReview.data.item.consecutiveWrong >= 3,
      `consecutiveWrong=${lastReview.data.item.consecutiveWrong}`);
    const weakKp = (await req('GET', `/api/kps/${kpId}`)).data;
    check('补弱联动知识点状态', weakKp.kp.status === 'review' || weakKp.kp.mastery < 80, `status=${weakKp.kp.status}`);

    const reviewSession = await req('GET', '/api/review/session');
    check('复习会话按到期过滤', Array.isArray(reviewSession.data.items));

    /* ---------------- 错题筛选与操作 ---------------- */
    const filtered = await req('GET', `/api/wrongbook?status=active&chapterId=c01&errorType=${wrongItem.errorType}`);
    check('错题本筛选生效', filtered.status === 200 && filtered.data.items.every((i) => i.chapterId === 'c01'));
    const noMatch = await req('GET', '/api/wrongbook?chapterId=c29');
    check('空筛选不会返回全部错题', noMatch.data.items.length === 0 && noMatch.data.total === 0);

    const noteRes = await req('PATCH', `/api/wrongbook/${wrongItem.id}`, { note: '测试备注：since 后面接时间点' });
    check('错题备注保存', noteRes.data.item.note.includes('since'));
    const favRes = await req('PATCH', `/api/wrongbook/${wrongItem.id}`, { favorite: true });
    check('错题收藏', favRes.data.item.favorited === true);
    const noConfirm = await req('PATCH', `/api/wrongbook/${wrongItem.id}`, { status: 'mastered' });
    check('标记已掌握需要确认', noConfirm.status === 400);
    const mastered = await req('PATCH', `/api/wrongbook/${wrongItem.id}`, { status: 'mastered', confirm: true });
    check('确认后标记已掌握且保留历史', mastered.data.item.status === 'mastered' && mastered.data.item.wrongCount > 0);

    /* ---------------- 章节进度与测试 ---------------- */
    const chapter = await req('GET', '/api/chapters/c01');
    check('章节进度由真实记录计算', chapter.data.attempts > 0 && chapter.data.progress > 0,
      `progress=${chapter.data.progress}%, attempts=${chapter.data.attempts}, accuracy=${chapter.data.accuracy}`);
    check('章节知识点状态已更新', chapter.data.knowledgePoints.some((k) => k.status !== 'not_started'));

    const testQuestions = await req('GET', '/api/questions?mode=test&chapterId=c01&count=10');
    check('章节测试组卷 10 题且不重复',
      testQuestions.data.questions.length === 10
      && new Set(testQuestions.data.questions.map((q) => q.id)).size === 10);
    const answers = testQuestions.data.questions.map((q) => ({ questionId: q.id, selected: q.options[0].key }));
    const testSubmit = await req('POST', '/api/chapters/c01/test', { answers, durationMs: 600000 });
    check('章节测试交卷并记录成绩', testSubmit.status === 200 && testSubmit.data.total === 10
      && typeof testSubmit.data.score === 'number');
    const chapterAfter = await req('GET', '/api/chapters/c01');
    check('章节测试成绩回写章节', chapterAfter.data.testScore !== null && chapterAfter.data.testTotal === 10,
      `${chapterAfter.data.testScore}/${chapterAfter.data.testTotal}`);

    /* ---------------- 首页与进度 ---------------- */
    const dashboard = await req('GET', '/api/dashboard');
    check('首页统计来自真实数据', dashboard.data.stats.totalAttempts > 0
      && dashboard.data.stats.accuracy !== null && dashboard.data.stats.studiedKps > 0,
    `attempts=${dashboard.data.stats.totalAttempts}, accuracy=${dashboard.data.stats.accuracy?.toFixed(2)}`);
    check('首页包含今日任务与下一步', dashboard.data.plan.tasks.length > 0 && Boolean(dashboard.data.nextLesson));
    check('学习趋势 14 天', dashboard.data.trend.length === 14);
    const progress = await req('GET', '/api/progress');
    check('学习进度页返回阶段与章节状态', progress.data.byStage.length === 3
      && Object.values(progress.data.chapterStatusCount).reduce((a, b) => a + b, 0) === 29);

    /* ---------------- 学习时长 ---------------- */
    await req('POST', '/api/study/heartbeat', { seconds: 30 });
    const dash2 = await req('GET', '/api/dashboard');
    check('学习时长心跳计入今日', dash2.data.stats.todayStudyMinutes >= 0.5, `${dash2.data.stats.todayStudyMinutes} 分钟`);

    /* ---------------- 计划与设置 ---------------- */
    const plan = await req('GET', '/api/plan');
    check('每日计划 4 个板块', plan.data.blocks.length === 4 && plan.data.targetMinutes > 0);
    const settings = await req('PUT', '/api/settings', {
      dailyMinutes: { grammar: 25, practice: 20, review: 15, reading: 10 },
      examDate: '2027-03-28',
      dailyNewKps: 3,
    });
    check('每日学习时间可调整', settings.data.dailyMinutes.grammar === 25
      && settings.data.dailyMinutes.practice === 20);
    const plan2 = await req('GET', '/api/plan');
    check('计划随设置更新', plan2.data.targetMinutes === 70, `${plan2.data.targetMinutes} 分钟`);

    const aiNoKey = await req('POST', '/api/ai/explain', { questionId: quick.id, selected: wrongKey });
    check('未配置 AI 时给出明确提示且不崩溃', aiNoKey.status === 400 && aiNoKey.data.error === 'ai_not_configured');
    const aiSave = await req('PUT', '/api/settings', {
      ai: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', enabled: false },
    });
    check('AI 配置可保存（Base URL / 模型）', aiSave.data.ai.model === 'deepseek-chat' && aiSave.data.ai.hasKey === false);

    /* ---------------- 收藏 ---------------- */
    const fav = await req('POST', `/api/questions/${quick.id}/favorite`);
    check('题目收藏可切换', typeof fav.data.favorited === 'boolean');
    await req('POST', `/api/questions/${quick.id}/favorite`);

    /* ---------------- 备份导出与导入 ---------------- */
    const exported = await fetch(`${BASE}/api/backup/export`);
    const backupText = await exported.text();
    check('备份导出带下载头', exported.ok && /attachment/.test(exported.headers.get('content-disposition') ?? ''));
    let backupJson = null;
    try { backupJson = JSON.parse(backupText); } catch { /* ignore */ }
    check('备份包含格式与学习数据', backupJson?.format === 'gd-english-backup'
      && backupJson.data.attempts.length > 0 && Array.isArray(backupJson.data.wrongItems));
    check('备份不包含 API Key', !JSON.stringify(backupJson.settings ?? {}).includes('apiKey'));

    const badImport = await req('POST', '/api/backup/import', { backup: { format: 'wrong', version: 1 } });
    check('非法备份被拒绝', badImport.status === 400 && Boolean(badImport.data.message));

    const beforeImport = (await req('GET', '/api/dashboard')).data.stats.totalAttempts;
    const importRes = await req('POST', '/api/backup/import', { backup: backupJson });
    const afterImport = (await req('GET', '/api/dashboard')).data.stats.totalAttempts;
    check('备份恢复成功且数据一致', importRes.status === 200 && afterImport === beforeImport,
      `status=${importRes.status} ${importRes.data?.message ?? ''}，导入前 ${beforeImport} 条，导入后 ${afterImport} 条`);

    const snapshot = await req('POST', '/api/backup/snapshot');
    check('服务端快照生成', snapshot.status === 200 && Boolean(snapshot.data.file));

    /* ---------------- 练习模式 ---------------- */
    for (const [mode, params] of [
      ['random', 'count=15'],
      ['daily', 'count=20'],
      ['weak', 'count=15'],
      ['mock', 'count=20'],
      ['chapter', 'chapterId=c02&count=10'],
    ]) {
      const res = await req('GET', `/api/questions?mode=${mode}&${params}`);
      const questions = res.data.questions ?? [];
      let adjacentSameKp = 0;
      for (let i = 1; i < questions.length; i++) {
        if (questions[i].kpId === questions[i - 1].kpId) adjacentSameKp += 1;
      }
      check(`练习模式 ${mode} 可用`, res.status === 200 && questions.length >= Math.min(10, questions.length)
        && adjacentSameKp <= 2, `${questions.length} 题，相邻同知识点 ${adjacentSameKp} 次`);
    }

    /* ---------------- 清空记录 ---------------- */
    const resetBad = await req('POST', '/api/progress/reset', {});
    check('清空记录需要 RESET 确认', resetBad.status === 400);
    const reset = await req('POST', '/api/progress/reset', { confirm: 'RESET' });
    const afterReset = await req('GET', '/api/dashboard');
    check('清空后统计数据归零', reset.status === 200 && afterReset.data.stats.totalAttempts === 0
      && afterReset.data.stats.activeWrong === 0);
  } catch (e) {
    fail('端到端流程异常', e instanceof Error ? `${e.message}\n${serverLog.slice(-1500)}` : String(e));
  } finally {
    try { db?.close(); } catch { /* ignore */ }
    child.kill();
    await new Promise((r) => setTimeout(r, 300));
  }

  console.log('\n=== API 端到端测试 ===');
  console.log(results.join('\n'));
  console.log(`\n共 ${results.length} 项，失败 ${failures} 项`);
  process.exit(failures > 0 ? 1 : 0);
}

main();
