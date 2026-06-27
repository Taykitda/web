import React, { useState, useEffect, useRef } from 'react'
import { 
  Settings, 
  Mic, 
  MicOff, 
  Monitor, 
  Pause, 
  Play, 
  RefreshCw, 
  Sparkles, 
  Trash2, 
  Copy, 
  Check, 
  Settings2, 
  Layers, 
  Maximize2, 
  Minimize2, 
  History, 
  Moon, 
  Volume2, 
  HelpCircle,
  Eye,
  EyeOff,
  Upload,
  FileText
} from 'lucide-react'
import Tesseract from 'tesseract.js'
import { marked } from 'marked'
import { generateAIAnswerStream, MODEL_PRESETS, INTERVIEW_TEMPLATES } from './utils/ai'
import './App.css'

// Configure marked options
marked.setOptions({
  breaks: true,
  gfm: true
});

function App() {
  // API Configuration States
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('mdg_api_key') || '')
  const [baseUrl, setBaseUrl] = useState(() => localStorage.getItem('mdg_base_url') || 'https://api.openai.com/v1')
  const [selectedModel, setSelectedModel] = useState(() => localStorage.getItem('mdg_model') || 'gpt-4o-mini')
  const [selectedPreset, setSelectedPreset] = useState(() => localStorage.getItem('mdg_preset_id') || 'openai')
  
  // Prompt & Role Settings
  const [selectedTemplate, setSelectedTemplate] = useState(() => localStorage.getItem('mdg_template_id') || 'frontend')
  const [systemPrompt, setSystemPrompt] = useState(() => {
    const saved = localStorage.getItem('mdg_system_prompt');
    if (saved) return saved;
    const defaultTemplate = INTERVIEW_TEMPLATES.find(t => t.id === 'frontend');
    return defaultTemplate ? defaultTemplate.systemPrompt : '';
  })
  
  // Question & Answer States
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [context, setContext] = useState('') // For historical messages / conversation context
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState('all') // 'all', 'pitch', 'detail', 'code'
  
  // Audio Speech Recognition States
  const [isListening, setIsListening] = useState(false)
  const [speechLang, setSpeechLang] = useState('zh-CN') // 'zh-CN', 'en-US'
  const [transcript, setTranscript] = useState('')
  const recognitionRef = useRef(null)
  
  // Screen & OCR States
  const [isCapturing, setIsCapturing] = useState(false)
  const [ocrStatus, setOcrStatus] = useState('')
  const [captureStream, setCaptureStream] = useState(null)
  const videoRef = useRef(null)
  
  // Overlay Mode States
  const [isOverlay, setIsOverlay] = useState(false)
  const [overlayPos, setOverlayPos] = useState({ x: window.innerWidth - 420, y: 80 })
  const [overlayOpacity, setOverlayOpacity] = useState(0.9)
  const [overlayFontSize, setOverlayFontSize] = useState('medium') // 'small', 'medium', 'large'
  const [isSettingsOpen, setIsSettingsOpen] = useState(true) // Sidebar toggle on normal view
  const [showKey, setShowKey] = useState(false) // Toggle visibility of API key
  const [copied, setCopied] = useState(false)
  
  // Historical Records
  const [historyList, setHistoryList] = useState(() => {
    const saved = localStorage.getItem('mdg_history');
    return saved ? JSON.parse(saved) : [];
  })

  // Resume Content States
  const [resumeText, setResumeText] = useState(() => localStorage.getItem('mdg_resume_text') || '')
  const [resumeMode, setResumeMode] = useState(() => (localStorage.getItem('mdg_resume_text') || '').trim() ? 'edit' : 'upload')
  const [isDragOver, setIsDragOver] = useState(false)
  
  // Speech Recognition API Check
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  // Persist config settings
  useEffect(() => {
    localStorage.setItem('mdg_api_key', apiKey);
    localStorage.setItem('mdg_base_url', baseUrl);
    localStorage.setItem('mdg_model', selectedModel);
    localStorage.setItem('mdg_preset_id', selectedPreset);
    localStorage.setItem('mdg_system_prompt', systemPrompt);
    localStorage.setItem('mdg_template_id', selectedTemplate);
    localStorage.setItem('mdg_resume_text', resumeText);
  }, [apiKey, baseUrl, selectedModel, selectedPreset, systemPrompt, selectedTemplate, resumeText]);

  // Persist history records
  useEffect(() => {
    localStorage.setItem('mdg_history', JSON.stringify(historyList));
  }, [historyList]);

  // Resume File Reader Helper
  const handleResumeFile = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      if (text) {
        setResumeText(text);
      }
    };
    reader.readAsText(file);
  };

  // Handle Preset Model Switch
  const handlePresetChange = (presetId) => {
    setSelectedPreset(presetId);
    const preset = MODEL_PRESETS.find(p => p.id === presetId);
    if (preset && presetId !== 'custom') {
      setBaseUrl(preset.baseUrl);
      setSelectedModel(preset.model);
    }
  };

  // Handle Template Switch
  const handleTemplateChange = (templateId) => {
    setSelectedTemplate(templateId);
    const template = INTERVIEW_TEMPLATES.find(t => t.id === templateId);
    if (template) {
      setSystemPrompt(template.systemPrompt);
    }
  };

  // -------------------------------------------------------------
  // Speech Recognition Control
  // -------------------------------------------------------------
  const toggleListening = () => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  };

  const startListening = () => {
    if (!SpeechRecognition) {
      alert('您的浏览器不支持语音识别 API，请使用 Chrome、Edge 或 Safari。');
      return;
    }
    
    try {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = speechLang;

      recognition.onstart = () => {
        setIsListening(true);
        setTranscript('正在聆听中...');
      };

      recognition.onresult = (event) => {
        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const trans = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += trans;
          } else {
            interimTranscript += trans;
          }
        }

        const currentText = finalTranscript || interimTranscript;
        if (currentText.trim()) {
          setTranscript(currentText);
        }

        // If we have final transcript, append it to the question text field
        if (finalTranscript.trim()) {
          setQuestion(prev => {
            const trimmedPrev = prev.trim();
            if (!trimmedPrev) return finalTranscript;
            return trimmedPrev + ' ' + finalTranscript;
          });
        }
      };

      recognition.onerror = (e) => {
        console.error('Speech recognition error:', e);
        if (e.error !== 'no-speech') {
          setError(`语音识别失败: ${e.error}`);
          stopListening();
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
      recognitionRef.current = recognition;
    } catch (e) {
      console.error(e);
      setError(`启动语音识别出错: ${e.message}`);
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsListening(false);
  };

  // -------------------------------------------------------------
  // Screen Sharing & Canvas OCR
  // -------------------------------------------------------------
  const toggleCapture = async () => {
    if (isCapturing) {
      stopCapture();
    } else {
      await startCapture();
    }
  };

  const startCapture = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "monitor", cursor: "always" },
        audio: false
      });
      
      setCaptureStream(stream);
      setIsCapturing(true);
      setError('');
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      // Handle user stopping stream from browser share-bar
      stream.getVideoTracks()[0].onended = () => {
        stopCapture();
      };
    } catch (err) {
      console.error("Screen capture failed:", err);
      if (err.name !== 'NotAllowedError') {
        setError(`屏幕捕获失败: ${err.message}`);
      }
    }
  };

  const stopCapture = () => {
    if (captureStream) {
      captureStream.getTracks().forEach(track => track.stop());
    }
    setCaptureStream(null);
    setIsCapturing(false);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const runOCR = async () => {
    if (!isCapturing || !videoRef.current) {
      alert("请先开启屏幕捕获并确保目标区域在视频窗中显示。");
      return;
    }

    setOcrStatus("捕获当前屏幕帧...");
    try {
      const video = videoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1920;
      canvas.height = video.videoHeight || 1080;
      
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      setOcrStatus("OCR 准备中...");
      
      const result = await Tesseract.recognize(
        canvas,
        'chi_sim+eng',
        {
          logger: m => {
            if (m.status === 'recognizing text') {
              setOcrStatus(`文字识别中: ${Math.round(m.progress * 100)}%`);
            } else {
              setOcrStatus(m.status);
            }
          }
        }
      );

      const text = result.data.text;
      setOcrStatus("识别成功！");
      setTimeout(() => setOcrStatus(''), 2000);

      if (text && text.trim()) {
        const cleanText = text
          .split('\n')
          .map(line => line.trim())
          .filter(line => line.length > 0)
          .join('\n');
          
        setQuestion(prev => {
          if (!prev.trim()) return cleanText;
          return prev + '\n' + cleanText;
        });
      } else {
        alert("未能在当前帧中识别出任何文本。请确保屏幕清晰且文字足够大。");
      }
    } catch (err) {
      console.error("OCR error:", err);
      setOcrStatus("识别错误");
      setError(`OCR 识别出错: ${err.message}`);
      setTimeout(() => setOcrStatus(''), 3000);
    }
  };

  // -------------------------------------------------------------
  // AI Completion Stream
  // -------------------------------------------------------------
  const getAIResponse = async () => {
    const promptText = question.trim();
    if (!promptText) {
      alert('请输入或录入面试题目！');
      return;
    }

    setError('');
    setAnswer('');
    setIsLoading(true);

    let fullAnswer = '';

    await generateAIAnswerStream({
      apiKey,
      baseUrl,
      model: selectedModel,
      systemPrompt,
      question: promptText,
      context,
      resumeText,
      onChunk: (chunk) => {
        fullAnswer += chunk;
        setAnswer(fullAnswer);
      },
      onError: (err) => {
        setError(err.message);
        setIsLoading(false);
      },
      onDone: () => {
        setIsLoading(false);
        // Save to history list
        const record = {
          id: Date.now(),
          question: promptText,
          answer: fullAnswer,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        setHistoryList(prev => [record, ...prev.slice(0, 19)]); // Limit history to last 20 entries
      }
    });
  };

  // Helper to load historical records
  const loadHistoryItem = (item) => {
    setQuestion(item.question);
    setAnswer(item.answer);
    setActiveTab('all');
  };

  // Clear history records
  const clearHistory = () => {
    if (confirm('确认清空所有历史面试记录吗？')) {
      setHistoryList([]);
    }
  };

  // Copy answer to clipboard
  const handleCopyAnswer = () => {
    navigator.clipboard.writeText(answer);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Clean up media streams on unmount
  useEffect(() => {
    return () => {
      if (captureStream) {
        captureStream.getTracks().forEach(track => track.stop());
      }
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
    };
  }, [captureStream]);

  // -------------------------------------------------------------
  // Floating Window Drag Logic
  // -------------------------------------------------------------
  const handleDragStart = (e) => {
    if (e.target.closest('.overlay-header-actions')) return; // Ignore drag triggers on header buttons
    
    const startX = e.clientX - overlayPos.x;
    const startY = e.clientY - overlayPos.y;

    const handleMouseMove = (moveEvent) => {
      // Keep boundaries inside window
      let nextX = moveEvent.clientX - startX;
      let nextY = moveEvent.clientY - startY;

      // Bound checks
      if (nextX < 0) nextX = 0;
      if (nextX > window.innerWidth - 380) nextX = window.innerWidth - 380;
      if (nextY < 0) nextY = 0;
      if (nextY > window.innerHeight - 520) nextY = window.innerHeight - 520;

      setOverlayPos({ x: nextX, y: nextY });
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Render processed HTML for tab filter scrolling
  const renderMarkdown = () => {
    if (!answer) return { __html: '' };
    return { __html: marked.parse(answer) };
  };

  // Split view tab controller logic (scrolling / highlight)
  const handleTabScroll = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'all') return;
    
    // Find matching headers inside the markdown preview container
    const previewContainer = document.querySelector(isOverlay ? '.overlay-answer-box' : '.answer-body');
    if (!previewContainer) return;

    let searchHeader = '';
    if (tabId === 'pitch') searchHeader = '核心';
    if (tabId === 'detail') searchHeader = '展开';
    if (tabId === 'code') searchHeader = '代码';

    const headers = previewContainer.querySelectorAll('h3');
    for (let h of headers) {
      if (h.textContent.includes(searchHeader)) {
        h.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
    }
  };

  return (
    <div className={`app-container ${isOverlay ? 'overlay-mode-active' : ''}`}>
      
      {/* --------------------------------------------------------- */}
      {/* NORMAL MODE VISUAL LAYOUT                                  */}
      {/* --------------------------------------------------------- */}
      {!isOverlay && (
        <>
          {/* Header Panel */}
          <header className="app-header">
            <div className="brand-section">
              <div className="brand-logo">
                <Sparkles size={22} fill="white" />
              </div>
              <div className="brand-info">
                <h1>面试狗 <span className="brand-badge">v1.0 Pro</span></h1>
                <p className="brand-desc">AI 实时音视频识别笔面试双重辅助系统</p>
              </div>
            </div>
            
            <div className="status-bar">
              <div className="status-item">
                <span className={`status-dot ${isListening ? 'active' : ''}`}></span>
                语音监听: {isListening ? '启用' : '闲置'}
              </div>
              <div className="status-item">
                <span className={`status-dot ${isCapturing ? 'active' : ''}`}></span>
                视频流: {isCapturing ? '捕获中' : '未开启'}
              </div>
              {resumeText.trim() && (
                <div className="status-item resume-badge-success">
                  <FileText size={14} />
                  简历已关联 ({resumeText.trim().length}字)
                </div>
              )}
              {ocrStatus && (
                <div className="status-item">
                  <div className="ocr-loader">
                    <div className="spinner"></div>
                    {ocrStatus}
                  </div>
                </div>
              )}
              
              <button 
                className="btn btn-primary"
                onClick={() => setIsOverlay(true)}
                style={{ padding: '8px 14px', fontSize: '0.8rem' }}
              >
                <Minimize2 size={14} /> 切换至悬浮窗模式
              </button>
            </div>
          </header>

          {/* Main Dashboard Workspace */}
          <div className="dashboard-grid">
            
            {/* Sidebar Controls Column 1 */}
            <aside className={`glass-card ${isSettingsOpen ? '' : 'collapsed'}`} style={{ gridColumn: isSettingsOpen ? 'span 1' : 'none', width: isSettingsOpen ? 'auto' : '60px' }}>
              <div className="card-title">
                <Settings size={18} />
                {isSettingsOpen && <span>助手配置</span>}
                <button 
                  onClick={() => setIsSettingsOpen(!isSettingsOpen)} 
                  style={{ marginLeft: 'auto', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}
                >
                  <Settings2 size={16} />
                </button>
              </div>
              
              {isSettingsOpen && (
                <div className="card-content">
                  
                  {/* Select preset platform */}
                  <div className="form-group">
                    <label>接口节点服务</label>
                    <select 
                      className="form-select"
                      value={selectedPreset}
                      onChange={(e) => handlePresetChange(e.target.value)}
                    >
                      {MODEL_PRESETS.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Base URL */}
                  <div className="form-group">
                    <label>API Base URL</label>
                    <input 
                      type="text" 
                      className="form-control"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://api.openai.com/v1"
                    />
                  </div>

                  {/* API KEY */}
                  <div className="form-group">
                    <label>API 密钥 Key</label>
                    <div style={{ position: 'relative' }}>
                      <input 
                        type={showKey ? "text" : "password"} 
                        className="form-control"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={MODEL_PRESETS.find(p => p.id === selectedPreset)?.placeholderKey}
                        style={{ paddingRight: '36px' }}
                      />
                      <button 
                        type="button" 
                        onClick={() => setShowKey(!showKey)}
                        style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}
                      >
                        {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>

                  {/* Model Select */}
                  <div className="form-group">
                    <label>大语言模型 Model</label>
                    <input 
                      type="text" 
                      className="form-control"
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value)}
                      placeholder="gpt-4o-mini"
                    />
                  </div>

                  {/* Prompt Preset Selection */}
                  <div className="form-group">
                    <label>岗位模板预设 (Prompt)</label>
                    <select 
                      className="form-select"
                      value={selectedTemplate}
                      onChange={(e) => handleTemplateChange(e.target.value)}
                    >
                      {INTERVIEW_TEMPLATES.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* System Prompt Customizer */}
                  <div className="form-group">
                    <label>系统提示词 (System Prompt)</label>
                    <textarea 
                      className="form-textarea"
                      value={systemPrompt}
                      onChange={(e) => setSystemPrompt(e.target.value)}
                      rows={5}
                      style={{ fontSize: '0.75rem', lineHeight: '1.4' }}
                    />
                  </div>

                  {/* Speech Language Setting */}
                  <div className="form-group">
                    <label>语音监听语种</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button 
                        className={`btn ${speechLang === 'zh-CN' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => { setSpeechLang('zh-CN'); if(isListening) { stopListening(); setTimeout(startListening, 300); } }}
                        style={{ flex: 1, padding: '6px 0', fontSize: '0.75rem' }}
                      >
                        中文普通话
                      </button>
                      <button 
                        className={`btn ${speechLang === 'en-US' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => { setSpeechLang('en-US'); if(isListening) { stopListening(); setTimeout(startListening, 300); } }}
                        style={{ flex: 1, padding: '6px 0', fontSize: '0.75rem' }}
                      >
                        English
                      </button>
                    </div>
                  </div>

                  {/* Resume Manager Section */}
                  <div className="resume-section">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        简历关联上下文
                      </label>
                      {resumeText && (
                        <button
                          onClick={() => {
                            if (confirm('确认清除已关联的简历内容吗？')) {
                              setResumeText('');
                              setResumeMode('upload');
                            }
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: '0.7rem', cursor: 'pointer' }}
                        >
                          清除简历
                        </button>
                      )}
                    </div>

                    {resumeMode === 'upload' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div 
                          className={`resume-upload-zone ${isDragOver ? 'dragover' : ''}`}
                          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                          onDragLeave={() => setIsDragOver(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setIsDragOver(false);
                            const file = e.dataTransfer.files[0];
                            if (file) {
                              handleResumeFile(file);
                              setResumeMode('edit');
                            }
                          }}
                          onClick={() => document.getElementById('resume-file-input').click()}
                        >
                          <Upload size={18} />
                          <span className="resume-upload-text">点击或拖拽简历到此处</span>
                          <span className="resume-upload-subtext">支持 .txt / .md 格式</span>
                          <input 
                            id="resume-file-input"
                            type="file"
                            accept=".txt,.md"
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                handleResumeFile(file);
                                setResumeMode('edit');
                              }
                            }}
                          />
                        </div>
                        <button 
                          className="btn btn-secondary"
                          onClick={() => setResumeMode('edit')}
                          style={{ padding: '6px 0', fontSize: '0.75rem', width: '100%' }}
                        >
                          直接粘贴/编辑文本
                        </button>
                      </div>
                    ) : (
                      <div className="resume-textarea-wrapper">
                        <textarea
                          className="form-textarea resume-textarea"
                          value={resumeText}
                          onChange={(e) => setResumeText(e.target.value)}
                          placeholder="在此处粘贴或输入您的简历文本..."
                        />
                        <div className="resume-stats-row">
                          <button
                            onClick={() => { if(!resumeText.trim()) setResumeMode('upload'); }}
                            style={{ background: 'transparent', border: 'none', color: 'var(--primary)', fontSize: '0.7rem', cursor: 'pointer' }}
                          >
                            {!resumeText.trim() ? '返回上传' : ''}
                          </button>
                          <span className="resume-char-count">{resumeText.length} 字</span>
                        </div>
                      </div>
                    )}
                  </div>

                </div>
              )}
            </aside>

            {/* Input Module Workspace Column 2 */}
            <main className="glass-card">
              <div className="card-title">
                <Layers size={18} />
                <span>实时输入面板 (录音 / OCR)</span>
              </div>
              
              <div className="card-content">
                {/* Preset Interview Qs tags */}
                <div className="preset-tags">
                  <span className="preset-tag" onClick={() => setQuestion("请自我介绍一下，说明下你的核心优势。")}>自我介绍</span>
                  <span className="preset-tag" onClick={() => setQuestion("你是如何做系统架构性能调优的？请给出一个具体实例。")}>性能调优</span>
                  <span className="preset-tag" onClick={() => setQuestion("在你的项目中，是如何做异常监控与兜底降级方案的？")}>故障演练</span>
                  <span className="preset-tag" onClick={() => setQuestion("请详细聊聊 React 的 Fiber 架构核心设计思想与双缓存机制。")}>Fiber机制</span>
                  <span className="preset-tag" onClick={() => setQuestion("如何保障分布式事务的一致性？主流的解决方案有哪些？")}>分布式事务</span>
                </div>

                {/* Primary Question Textbox */}
                <div className="question-textarea-wrapper">
                  <textarea
                    className="form-textarea question-textarea"
                    placeholder="输入或捕捉面试题... (支持右侧麦克风监听转写，及下方视频 OCR 直接识别)"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                  {question && (
                    <button 
                      onClick={() => setQuestion('')}
                      style={{ position: 'absolute', right: '12px', bottom: '12px', background: 'rgba(239, 68, 68, 0.1)', border: 'none', color: '#f87171', padding: '6px', borderRadius: '6px', cursor: 'pointer' }}
                      title="清除输入"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                {/* Real-time Voice Recognition Module */}
                <div className="voice-assistant-panel">
                  <div className="voice-status-header">
                    <div className="voice-status-label">
                      <Mic size={14} style={{ color: isListening ? 'var(--success)' : 'var(--text-muted)' }} />
                      <span>智能麦克风监听助手 ({speechLang === 'zh-CN' ? '中文' : '英文'})</span>
                    </div>
                    {isListening && (
                      <div className="voice-indicator">
                        <div className="voice-bar listening"></div>
                        <div className="voice-bar listening"></div>
                        <div className="voice-bar listening"></div>
                        <div className="voice-bar listening"></div>
                        <div className="voice-bar listening"></div>
                      </div>
                    )}
                  </div>
                  
                  <div className="live-transcript-box">
                    {transcript ? (
                      <span style={{ color: isListening ? '#f3f4f6' : 'var(--text-secondary)' }}>{transcript}</span>
                    ) : (
                      <span className="live-transcript-placeholder">开启麦克风监听后，此框将显示正在聆听并记录的面试问题...</span>
                    )}
                  </div>

                  <button 
                    className={`btn ${isListening ? 'btn-danger' : 'btn-success'}`}
                    onClick={toggleListening}
                  >
                    {isListening ? (
                      <><MicOff size={16} /> 暂停语音监听</>
                    ) : (
                      <><Mic size={16} /> 开启语音监听</>
                    )}
                  </button>
                </div>

                {/* Screen Capture OCR Module */}
                <div className="screen-capture-panel">
                  <div className="voice-status-header">
                    <div className="voice-status-label">
                      <Monitor size={14} style={{ color: isCapturing ? 'var(--primary)' : 'var(--text-muted)' }} />
                      <span>屏幕截图文字识别 (OCR)</span>
                    </div>
                  </div>

                  <div className="video-preview-container">
                    <video 
                      ref={videoRef} 
                      autoPlay 
                      playsInline 
                      muted 
                      className="video-preview"
                      style={{ display: isCapturing ? 'block' : 'none' }}
                    />
                    {!isCapturing && (
                      <div className="video-placeholder">
                        <Monitor size={36} style={{ strokeWidth: 1 }} />
                        <p>未开启屏幕流捕捉</p>
                        <p style={{ fontSize: '0.7rem', opacity: 0.6 }}>选择你要监控的窗口或屏幕（如腾讯会议）</p>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button 
                      className={`btn ${isCapturing ? 'btn-danger' : 'btn-secondary'}`}
                      onClick={toggleCapture}
                      style={{ flex: 1 }}
                    >
                      {isCapturing ? '停止捕获' : '选择捕获源'}
                    </button>
                    <button 
                      className="btn btn-primary"
                      onClick={runOCR}
                      disabled={!isCapturing}
                      style={{ flex: 1.2 }}
                    >
                      开始 OCR 识别
                    </button>
                  </div>
                </div>

                {/* Actions Row */}
                <div className="panel-controls">
                  <button 
                    className="btn btn-primary" 
                    onClick={getAIResponse}
                    disabled={isLoading || !question.trim()}
                    style={{ flex: 2, padding: '12px 16px', fontSize: '0.95rem' }}
                  >
                    <Sparkles size={16} /> {isLoading ? 'AI 正在撰写思路...' : '立即获取 AI 面试解答'}
                  </button>
                </div>

              </div>
            </main>

            {/* Answer Display Module Column 3 */}
            <section className="glass-card answer-panel">
              <div className="card-title">
                <Sparkles size={18} />
                <span>实时 AI 提示视窗</span>
                
                {answer && (
                  <button 
                    className="btn btn-secondary"
                    onClick={handleCopyAnswer}
                    style={{ marginLeft: 'auto', padding: '4px 8px', fontSize: '0.75rem' }}
                  >
                    {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                    {copied ? '已复制' : '复制思路'}
                  </button>
                )}
              </div>

              {/* Tabs */}
              <div className="answer-header-tabs">
                <button 
                  className={`answer-tab ${activeTab === 'all' ? 'active' : ''}`}
                  onClick={() => handleTabScroll('all')}
                >
                  全面解答
                </button>
                <button 
                  className={`answer-tab ${activeTab === 'pitch' ? 'active' : ''}`}
                  onClick={() => handleTabScroll('pitch')}
                >
                  ⚡️ 闪击要点
                </button>
                <button 
                  className={`answer-tab ${activeTab === 'detail' ? 'active' : ''}`}
                  onClick={() => handleTabScroll('detail')}
                >
                  💬 深度展开
                </button>
                <button 
                  className={`answer-tab ${activeTab === 'code' ? 'active' : ''}`}
                  onClick={() => handleTabScroll('code')}
                >
                  💻 代码话术
                </button>
              </div>

              <div className="answer-body">
                {error && (
                  <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid var(--danger)', padding: '12px', borderRadius: '8px', color: '#f87171', fontSize: '0.85rem', marginBottom: '14px' }}>
                    <strong>请求出错：</strong> {error}
                  </div>
                )}

                {answer ? (
                  <div 
                    className="answer-markdown"
                    dangerouslySetInnerHTML={renderMarkdown()}
                  />
                ) : (
                  <div className="answer-placeholder">
                    <Sparkles size={48} style={{ strokeWidth: 1 }} />
                    <p>等待题目输入...</p>
                    <p style={{ fontSize: '0.75rem', opacity: 0.6 }}>使用麦克风、OCR 或直接输入面试问题，然后点击“获取 AI 解答”</p>
                  </div>
                )}
              </div>

              {/* History list footer */}
              {historyList.length > 0 && (
                <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <History size={12} /> 历史问答记录
                    </span>
                    <button 
                      onClick={clearHistory}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.7rem' }}
                    >
                      清空记录
                    </button>
                  </div>
                  <div className="history-section">
                    {historyList.map(item => (
                      <div 
                        key={item.id} 
                        className="history-item"
                        onClick={() => loadHistoryItem(item)}
                      >
                        <span className="history-text">{item.question}</span>
                        <span className="history-meta">{item.time}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

          </div>
        </>
      )}

      {/* --------------------------------------------------------- */}
      {/* FLOATING OVERLAY WINDOW MODE (SUSPENDED CARD VIEW)         */}
      {/* --------------------------------------------------------- */}
      {isOverlay && (
        <div 
          className="overlay-window"
          style={{ 
            left: `${overlayPos.x}px`, 
            top: `${overlayPos.y}px`,
            opacity: overlayOpacity
          }}
        >
          {/* Draggable Title Bar Header */}
          <div className="overlay-header" onMouseDown={handleDragStart}>
            <div className="overlay-header-title">
              <Sparkles size={14} style={{ color: 'var(--primary)' }} />
              <span>面试狗悬浮助手</span>
            </div>
            
            <div className="overlay-header-actions">
              <button 
                className={`overlay-btn-icon ${isListening ? 'active' : ''}`}
                onClick={toggleListening}
                title={isListening ? "暂停聆听" : "开启聆听"}
              >
                {isListening ? <Mic size={14} /> : <MicOff size={14} />}
              </button>
              
              <button 
                className="overlay-btn-icon"
                onClick={runOCR}
                disabled={!isCapturing}
                title="截取 OCR 识别"
              >
                <Monitor size={14} />
              </button>

              <button 
                className="overlay-btn-icon"
                onClick={() => {
                  if (overlayFontSize === 'small') setOverlayFontSize('medium');
                  else if (overlayFontSize === 'medium') setOverlayFontSize('large');
                  else setOverlayFontSize('small');
                }}
                title="调整字号"
                style={{ fontSize: '0.7rem', fontWeight: 'bold' }}
              >
                Aa
              </button>

              <button 
                className="overlay-btn-icon"
                onClick={() => setIsOverlay(false)}
                title="恢复完整控制台"
              >
                <Maximize2 size={14} />
              </button>
            </div>
          </div>

          <div className="overlay-content">
            
            {/* Live Listening text display */}
            {isListening && (
              <div className="overlay-live-transcribe">
                🎙️ {transcript || '聆听中，请说话...'}
              </div>
            )}

            {/* Error notifications */}
            {error && (
              <div style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', padding: '6px 10px', borderRadius: '4px', fontSize: '0.7rem' }}>
                {error}
              </div>
            )}

            {/* Main AI Streaming Answer container */}
            <div className={`overlay-answer-box text-${overlayFontSize}`}>
              {answer ? (
                <div 
                  className="answer-markdown"
                  dangerouslySetInnerHTML={renderMarkdown()}
                />
              ) : (
                <div className="answer-placeholder" style={{ padding: '24px 0' }}>
                  <Sparkles size={32} />
                  <p style={{ fontSize: '0.75rem' }}>暂无内容</p>
                  <p style={{ fontSize: '0.65rem', opacity: 0.5 }}>请在此悬浮窗中开启监听，或直接在控制台输入内容。</p>
                </div>
              )}
            </div>

            {/* Config Sliders & Quick Triggers */}
            <div className="overlay-footer-controls">
              
              {/* Sliders */}
              <div className="overlay-slider-row">
                <span>透明度: {Math.round(overlayOpacity * 100)}%</span>
                <input 
                  type="range" 
                  min="0.3" 
                  max="1.0" 
                  step="0.05"
                  className="overlay-slider"
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                />
              </div>

              {/* Quick actions inside overlay */}
              <div className="overlay-action-row">
                <button 
                  className="btn btn-secondary"
                  onClick={() => setQuestion('')}
                  style={{ flex: 0.5 }}
                >
                  清空
                </button>
                <button 
                  className="btn btn-primary"
                  onClick={getAIResponse}
                  disabled={isLoading || !question.trim()}
                >
                  {isLoading ? '加载中...' : '开始解答'}
                </button>
              </div>
              
              {question && (
                <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: 0.8 }}>
                  待解题目: {question}
                </div>
              )}

            </div>
          </div>
        </div>
      )}

    </div>
  )
}

export default App
