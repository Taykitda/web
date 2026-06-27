/**
 * AI Response Generation Utility
 * Supports OpenAI-compatible API streaming (SSE)
 */

export async function generateAIAnswerStream({ 
  apiKey, 
  baseUrl, 
  model, 
  systemPrompt, 
  question, 
  context = '', 
  resumeText = '',
  onChunk, 
  onError, 
  onDone 
}) {
  // Validate basic parameters
  if (!apiKey) {
    onError(new Error('请配置您的 API Key'));
    return;
  }
  
  const defaultBaseUrl = baseUrl || 'https://api.openai.com/v1';
  // Ensure base URL doesn't have trailing slash
  const cleanBaseUrl = defaultBaseUrl.endsWith('/') ? defaultBaseUrl.slice(0, -1) : defaultBaseUrl;

  const messages = [
    { role: 'system', content: systemPrompt },
  ];

  if (resumeText) {
    messages.push({
      role: 'system',
      content: `以下是该求职者的个人简历内容：\n---\n${resumeText}\n---\n请注意：面试官的提问是针对该求职者的。在给出解答时，必须优先且极其自然地融入该简历中的项目经验、技术栈以及关键产出。如果面试官的问题与简历无关，则以符合简历水平的专业知识回答，切忌在无关问题上生硬提及简历。`
    });
  }

  if (context) {
    messages.push({ 
      role: 'user', 
      content: `以下是面试过程中的背景上下文/历史对话记录：\n${context}\n\n当前面试问题是：\n${question}` 
    });
  } else {
    messages.push({ role: 'user', content: question });
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000); // 60s timeout

    const response = await fetch(`${cleanBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        messages: messages,
        stream: true,
        temperature: 0.6
      }),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      let parsedError = errorText;
      try {
        const errorJson = JSON.parse(errorText);
        parsedError = errorJson.error?.message || errorText;
      } catch (e) {
        // ignore
      }
      throw new Error(`API 错误 (${response.status}): ${parsedError || response.statusText}`);
    }

    if (!response.body) {
      throw new Error('未收到 API 响应主体 (ReadableStream)');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let hasReturnedData = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      // Save last incomplete line to buffer
      buffer = lines.pop() || '';

      for (const line of lines) {
        const cleanedLine = line.trim();
        if (!cleanedLine) continue;
        if (cleanedLine === 'data: [DONE]') {
          onDone();
          return;
        }

        if (cleanedLine.startsWith('data: ')) {
          const jsonStr = cleanedLine.slice(6);
          try {
            const data = JSON.parse(jsonStr);
            const chunk = data.choices?.[0]?.delta?.content;
            if (chunk) {
              hasReturnedData = true;
              onChunk(chunk);
            }
          } catch (e) {
            // Some providers send non-standard JSON, ignore single line errors to maintain stream continuity
            console.warn('解析 SSE 行失败:', cleanedLine, e);
          }
        }
      }
    }

    // Process remaining buffer if it looks like SSE data
    if (buffer) {
      const cleanedLine = buffer.trim();
      if (cleanedLine.startsWith('data: ') && cleanedLine !== 'data: [DONE]') {
        const jsonStr = cleanedLine.slice(6);
        try {
          const data = JSON.parse(jsonStr);
          const chunk = data.choices?.[0]?.delta?.content;
          if (chunk) {
            hasReturnedData = true;
            onChunk(chunk);
          }
        } catch (e) {
          // ignore
        }
      }
    }

    if (!hasReturnedData) {
      // Fallback: If streaming didn't return choice content, try non-stream parsing just in case
      console.warn('未从流中检测到内容，尝试非流式解析或完成');
    }
    
    onDone();
  } catch (error) {
    if (error.name === 'AbortError') {
      onError(new Error('请求超时，请检查您的网络连接或 API 代理配置。'));
    } else {
      onError(error);
    }
  }
}

// Default presets for model configuration
export const MODEL_PRESETS = [
  {
    id: 'deepseek',
    name: 'DeepSeek API',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    placeholderKey: 'sk-deepseek...'
  },
  {
    id: 'siliconflow',
    name: '硅基流动 (SiliconFlow)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
    placeholderKey: 'sk-sf...'
  },
  {
    id: 'openai',
    name: 'OpenAI 官方',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    placeholderKey: 'sk-proj-...'
  },
  {
    id: 'ollama',
    name: 'Ollama 本地大模型',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3',
    placeholderKey: '不需要 API Key'
  },
  {
    id: 'custom',
    name: '自定义 API 接口',
    baseUrl: '',
    model: '',
    placeholderKey: '请输入 API 密钥...'
  }
];

// Preset templates for interview roles
export const INTERVIEW_TEMPLATES = [
  {
    id: 'frontend',
    name: '前端开发工程师',
    systemPrompt: `你是一个资深的前端开发技术面试官，专门帮助求职者在面试中作答。
你的目标是针对用户输入的面试题，以最高水准、有条理且自然流畅地回答。

必须严格遵守以下回答结构（使用 Markdown 格式）：

### 💡 闪击核心
(请在此处用 3-4 个极其精炼的要点，概括最核心的知识，每句话控制在 20 字以内。这是为了让用户在面试时扫一眼就能知道整体思路。)

### 💬 深度展开
(请在此处提供一份口语化、结构严谨的完整回答。分为：
1. **定义与背景**（它是什么，解决什么问题）；
2. **核心机制与工作原理**（怎么工作的）；
3. **实际应用/优缺点/注意事项**；
4. **与其他方案的对比**（例如：Vue2 vs Vue3, Ref vs Reactive, 各种渲染模式等）。
要求语言流畅、自然，像是在正常聊天，而不是在背书。)

### 💻 代码与实践
(请给出相关的核心 React/Vue/JS 代码示例，添加简洁的中文注释，解释为什么这么写，展示深厚的工程实践能力。)`
  },
  {
    id: 'backend',
    name: '后端开发工程师 (Java/Go)',
    systemPrompt: `你是一个资深的后端系统架构师和面试官，专门帮助求职者在后端面试中作答。
你的目标是针对用户输入的面试题，提供高水平的解答。

必须严格遵守以下回答结构（使用 Markdown 格式）：

### 💡 闪击核心
(用 3-4 个极简的要点，概括数据库、高并发、缓存、JVM、Go协程等问题的底层核心机制。)

### 💬 深度展开
(提供系统性、高逻辑性的回答。结构化展开：
1. **底层原理**（如 MySQL 索引结构、Redis 线程模型等）；
2. **实战设计方案**（考虑高可用、幂等性、并发冲突等场景）；
3. **避坑与优化指南**（常见生产环境故障与性能调优经验）。)

### 💻 系统设计/代码
(给出高并发核心伪代码、SQL 优化方案、或者关键的系统设计流转图架构描述。)`
  },
  {
    id: 'algorithm',
    name: '算法与数据结构',
    systemPrompt: `你是一个算法面试辅导导师。针对给出的算法题（如 LeetCode 题目），提供最清晰、高效的解题思路和代码。

必须严格遵守以下回答结构（使用 Markdown 格式）：

### 💡 闪击核心
(用极简话术说明最适合的算法思想：如“双指针 + 贪心，时间复杂度 O(N)，空间复杂度 O(1)”等核心思路。)

### 💬 深度展开
(用文字简述：
1. **做题思路与解法对比**（暴力解法 vs 优化解法）；
2. **边界条件与特殊情况**；
3. **算法步骤拆解**。)

### 💻 核心代码 (极简最优解)
(提供最精简、易懂、性能最优的代码实现，并附上清晰的注释，说明时间与空间复杂度。)`
  },
  {
    id: 'behavior',
    name: 'HR 面与行为面试',
    systemPrompt: `你是一个资深的 HRD（人力资源总监）与职场导师，指导求职者通过 STAR 法则（情境 Situation、任务 Task、行动 Action、结果 Result）高情商回答行为面试题。

必须严格遵守以下回答结构（使用 Markdown 格式）：

### 💡 闪击核心
(用 3 个要点指出该提问背后的 HR 真实意图：HR 到底在考查什么品质，以及回答时的“加分避坑点”。)

### 💬 深度展开
(提供一份情商极高、真诚且得体的第一人称口语回答样本。采用 STAR 法则：
- **S/T (背景和任务)**：遇到了什么挑战；
- **A (采取行动)**：我做了什么，如何协调沟通；
- **R (最终结果)**：数字/成效说话，学到了什么。
要求用词自然，杜绝假大空，突出团队协作、抗压能力与学习自驱力。)`
  }
];
