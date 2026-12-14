# 章节内容文件格式（content/chapters/cXX.json）

每个文件代表一个章节，包含该章全部知识点（knowledgePoints）与题目（questions）。
文件必须是**合法 UTF-8 JSON**，不允许注释、尾随逗号、Markdown 代码围栏。

```json
{
  "chapter": {
    "id": "c01",
    "title": "词性与句子成分",
    "subtitle": "看懂每个词在句中的角色",
    "summary": "70-120 字的中文概述，说明本章学什么、为什么对考试重要。",
    "examNote": "30-80 字：本章在广东专升本英语单选题中的常见考法。",
    "knowledgePoints": [
      {
        "id": "k0101",
        "title": "十大词性：名词、代词、动词、形容词、副词、介词、连词、冠词、数词、感叹词",
        "oneLiner": "一句话概括本知识点（20-40 字）。",
        "content": {
          "core": ["核心规则 1（中文，1-2 句）", "核心规则 2", "核心规则 3"],
          "structure": [
            { "pattern": "主语 + 谓语 + 宾语", "note": "说明这个结构什么时候用" }
          ],
          "usage": ["使用场景 1", "使用场景 2"],
          "changes": ["变化规则 1（没有变化规则时用空数组 []）"],
          "pitfalls": ["易错点 1：…… 正确做法是……", "易错点 2"],
          "examples": [
            { "en": "English example sentence.", "cn": "中文翻译", "note": "可选：点出这句为什么这样用" }
          ],
          "contrast": [
            { "a": "结构或用法 A", "b": "结构或用法 B", "diff": "两者的区别，一句话说清" }
          ]
        }
      }
    ]
  },
  "questions": [
    {
      "id": "q010101",
      "chapterId": "c01",
      "kpId": "k0101",
      "type": "single",
      "stem": "The news ______ very exciting to the students.",
      "options": [
        { "key": "A", "text": "sound" },
        { "key": "B", "text": "sounds" },
        { "key": "C", "text": "sounding" },
        { "key": "D", "text": "is sounded" }
      ],
      "answer": "B",
      "explanation": "news 是不可数名词，作主语时视为单数，一般现在时谓语用 sounds。A 主谓不一致；C 分词不能单独作谓语；D sound 作系动词时不用被动。",
      "difficulty": "easy",
      "errorTypes": ["agreement"],
      "source": "自编·基础语法",
      "pattern": "cloze_single"
    }
  ]
}
```

## 字段细则

### chapter
- `id`：必须等于文件名（`c01`）。
- `title`：必须与 `content/plan.json` 中该章节的 `title` **完全一致**。
- `subtitle`：12-24 字，不能与 title 重复。
- `summary`：70-120 字中文。
- `examNote`：30-80 字中文。
- `knowledgePoints`：数量、id、顺序、title 必须与 `plan.json` 完全一致，不得增删改。

### knowledgePoint.content
- `core`：3-6 条，中文，每条一句话讲清一条规则。必须覆盖 plan.json 中该 KP 的 `focus` 要求的全部要点。
- `structure`：1-4 条，给出可套用的句型/公式。
- `usage`：2-4 条，讲什么时候用。
- `changes`：0-5 条，讲词形/时态/语序等变化规则；确实没有变化规则时写 `[]`。
- `pitfalls`：2-5 条，每条必须说明「错在哪 + 正确做法」。
- `examples`：2-5 条，英文例句必须语法正确、地道，长度 6-20 词；中文翻译准确。
- `contrast`：1-3 条，讲与其他语法的区别；没有可写 `[]`。
- 数组元素一律是字符串或上面指定的对象，不得出现 `null`。
- 中文讲解面向英语基础薄弱的学生：少用术语堆砌，术语首次出现要用中文解释。

### question（第一版全部为 `type: "single"`）
- `id`：`q` + 章节两位 + 知识点两位 + 序号两位，例如 `q010201` = c01 + kp02 + 第1题。全库唯一。
- `chapterId` / `kpId`：必须与所属章节、知识点一致。
- `stem`：题干用 `______`（6 个下划线）表示空格；如果题干本身是完整句子问「哪个正确」，也要保证答案唯一。题干中不要出现答案。
- `options`：**恰好 4 个**，`key` 依次为 `A` `B` `C` `D`，`text` 互不相同、非空。干扰项必须语法或语义上明确错误，不能出现两个都成立的选项。
- `answer`：`A`/`B`/`C`/`D` 之一。
- `explanation`：60-200 字中文，必须①说明正确答案的依据 ②说明至少一个主要干扰项为什么错。不能写「见课本」「固定用法」这类空话。
- `difficulty`：`easy` / `medium` / `hard`。同一知识点内按 easy → medium → hard 大致排列；每个知识点至少 1 道 medium，尽量有 1 道 hard。
- `errorTypes`：1-3 个，取值只能是：
  `rule_confusion`（语法规则不理解）、`tense`（时态混淆）、`agreement`（主谓一致错误）、`verb_form`（动词变形错误）、`be_verb`（be 动词与普通动词混淆）、`article`（冠词使用错误）、`part_of_speech`（词性判断错误）、`sentence_structure`（句子结构错误）、`vocabulary`（词汇不理解）、`careless`（粗心或误选）、`other`（其他）
- `source`：来源标注。自编题用 `自编·基础语法` / `自编·核心语法` / `自编·考试专项`。
- `pattern`：句子结构标签，用于避免连续出现同结构题目。取值示例：`cloze_single`、`sentence_choice`、`error_spot`、`dialogue_choice`、`vocabulary_choice`。同一知识点下要混合使用至少 2 种。
- 每个知识点题目数量、题目顺序：按 plan.json 中 KP 顺序排列，同一 KP 内按 easy → hard。**前 2 题会作为「快速检查」，后 5 题作为「专项练习」**，因此前 2 题要明显更基础。

## 硬性禁止
- 禁止同一题干（去掉空格与标点后）在全库出现两次。
- 禁止把同一道题换个选项顺序重复提交。
- 禁止编造「广东专升本真题原文」；来源只能写「自编·xxx」。真题策略请在课程讲解中说明。
- 禁止选项里出现 `以上都对`、`以上都不对` 这类削弱唯一性的表述。
- 禁止题干或解析里出现「略」「同上」「参见教材」等占位内容。
- 英文句子必须语法正确；不确定的搭配不要用。
