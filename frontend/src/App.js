import React, { useState, useEffect, useRef } from 'react';
import './App.css';

const API_BASE = process.env.REACT_APP_API_URL || window.location.origin;
const DEFAULT_USERNAME = 'Sathvik';
const DEFAULT_PASSWORD = 'Sathvik@123';

const resolveApiUrl = (path) => {
  if (!path) return null;
  return path.startsWith('http') ? path : `${API_BASE}${path}`;
};

const parseJsonResponse = async (response) => {
  const text = await response.text();
  try {
    const data = text ? JSON.parse(text) : {};
    return { data, raw: text };
  } catch (err) {
    return { data: null, raw: text };
  }
};

const truncateFileName = (name) => {
  if (!name) return '';
  const trimmed = name.trim();
  return trimmed.length > 15 ? `${trimmed.slice(0, 15)}…` : trimmed;
};

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [answer, setAnswer] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const [downloadFilename, setDownloadFilename] = useState('filled_document.docx');
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [fieldInfo, setFieldInfo] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const chatWindowRef = useRef(null);
  const answerInputRef = useRef(null);

  const resetConversation = () => {
    setSessionId(null);
    setMessages([]);
    setAnswer('');
    setDownloadUrl(null);
    setProgress({ current: 0, total: 0 });
    setFieldInfo(null);
    setError(null);
    if (answerInputRef.current) {
      answerInputRef.current.blur();
    }
  };

  const handleLoginSubmit = (event) => {
    event.preventDefault();
    if (loginUsername === DEFAULT_USERNAME && loginPassword === DEFAULT_PASSWORD) {
      setIsAuthenticated(true);
      setLoginError(null);
    } else {
      setLoginError('Invalid username or password.');
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files[0];
    setSelectedFile(file || null);
    setFileName(file ? truncateFileName(file.name) : '');
    resetConversation();
  };

  const handleStartSession = async (event) => {
    event.preventDefault();
    if (!selectedFile) {
      setError('Please choose a document before starting.');
      return;
    }

    setUploading(true);
    setError(null);
    setMessages([]);
    setDownloadUrl(null);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch(resolveApiUrl('/session'), {
        method: 'POST',
        body: formData,
      });

      const { data, raw } = await parseJsonResponse(response);
      if (!response.ok) {
        const message = (data && (data.detail || data.message)) || raw || `Request failed with status ${response.status}`;
        throw new Error(message);
      }

      if (!data || typeof data !== 'object') {
        throw new Error('Backend returned an unexpected response.');
      }

      setSessionId(data.session_id);
      setProgress(data.progress || { current: 0, total: 0 });

      if (data.done) {
        if (data.message) {
          setMessages([{ role: 'assistant', content: data.message }]);
        }
        setDownloadUrl(resolveApiUrl(data.download_url));
        if (data.filename) {
          setDownloadFilename(data.filename);
        }
      } else {
        const firstMessage = data.question || 'Please provide the requested value.';
        setMessages([{ role: 'assistant', content: firstMessage }]);
        setFieldInfo(data.field || null);
        setChatOpen(true);
      }
    } catch (err) {
      console.error('Error starting session:', err);
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitAnswer = async (event) => {
    event.preventDefault();
    if (!sessionId || !answer.trim()) {
      return;
    }

    const userAnswer = answer.trim();
    setMessages((prev) => [...prev, { role: 'user', content: userAnswer }]);
    setAnswer('');
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(resolveApiUrl(`/session/${sessionId}/answer`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: userAnswer }),
      });
      const { data, raw } = await parseJsonResponse(response);
      if (!response.ok) {
        const message = (data && (data.detail || data.message)) || raw || `Request failed with status ${response.status}`;
        throw new Error(message);
      }

      if (!data || typeof data !== 'object') {
        throw new Error('Backend returned an unexpected response.');
      }

      setProgress(data.progress || { current: 0, total: 0 });

      if (data.message) {
        setMessages((prev) => [...prev, { role: 'assistant', content: data.message }]);
      }

      if (data.done) {
        setDownloadUrl(resolveApiUrl(data.download_url));
        if (data.filename) {
          setDownloadFilename(data.filename);
        }
        setFieldInfo(null);
        return;
      }

      if (data.question) {
        setMessages((prev) => [...prev, { role: 'assistant', content: data.question }]);
      }
      setFieldInfo(data.field || null);
    } catch (err) {
      console.error('Error submitting answer:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!downloadUrl) return;
    const anchor = document.createElement('a');
    anchor.href = downloadUrl;
    anchor.rel = 'noopener noreferrer';
    anchor.download = downloadFilename || (sessionId ? `filled_document_${sessionId}.docx` : 'filled_document.docx');
    anchor.click();
  };

  const toggleChat = () => {
    setChatOpen((prev) => !prev);
    if (!chatOpen && messages.length === 0) {
      setMessages([{ role: 'assistant', content: 'Upload a document to start the conversation.' }]);
    }
  };

  const conversationComplete = Boolean(downloadUrl);
  const disableAnswerInput = !sessionId || conversationComplete || loading;

  useEffect(() => {
    if (chatWindowRef.current) {
      chatWindowRef.current.scrollTop = chatWindowRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (chatOpen && !conversationComplete && answerInputRef.current) {
      answerInputRef.current.focus();
    }
  }, [chatOpen, conversationComplete, messages]);

  if (!isAuthenticated) {
    return (
      <div className="App login-theme">
        <div className="login-container">
          <h1>Document Assistant</h1>
          <p className="login-subtitle">Sign in to start filling your documents effortlessly.</p>
          <form className="login-form" onSubmit={handleLoginSubmit}>
            <label>
              Username
              <input
                type="text"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="Enter username"
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
                required
              />
            </label>
            {loginError && <p className="error-message">{loginError}</p>}
            <button type="submit" className="primary-button">
              Login
            </button>
            <p className="login-hint">Default credentials: {`${DEFAULT_USERNAME} / ${DEFAULT_PASSWORD}`}</p>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="App">
      <div className="hero">
        <h1>Document Assistant</h1>
        <p>
          Upload your template or contract, answer a few tailored questions, and download a
          completed version ready to share.
        </p>
        <form className="upload-form" onSubmit={handleStartSession}>
          <div className="upload-section">
            <label htmlFor="file-upload" className="file-upload-label">
              Choose Document
            </label>
            <input
              id="file-upload"
              type="file"
              accept=".txt,.docx,.pdf"
              onChange={handleFileChange}
            />
            {fileName && <p className="file-name">Selected file: {fileName}</p>}
          </div>
          <button
            type="submit"
            className="primary-button"
            disabled={!selectedFile || uploading}
          >
            {uploading ? 'Uploading…' : 'Start Conversation'}
          </button>
        </form>
        {downloadUrl && (
          <button className="secondary-button" onClick={handleDownload}>
            Download Filled Document
          </button>
        )}
        {error && <p className="error-message">Error: {error}</p>}
      </div>

      <div className={`chat-launcher ${chatOpen ? 'open' : ''}`}>
        <button className="chat-toggle" onClick={toggleChat}>
          {chatOpen ? '×' : 'Chat'}
        </button>
        {chatOpen && (
          <div className="chat-panel">
            {!conversationComplete && progress.total > 0 && (
              <p className="progress-indicator">
                Question {Math.min(progress.current + 1, progress.total)} of {progress.total}
              </p>
            )}

            {fieldInfo && (
              <div className="field-hint">
                <p><strong>Field:</strong> {fieldInfo.label || fieldInfo.key}</p>
                <p><strong>Type:</strong> {fieldInfo.type}</p>
                {fieldInfo.required !== undefined && (
                  <p><strong>Required:</strong> {fieldInfo.required ? 'Yes' : 'No'}</p>
                )}
              </div>
            )}

            <div className="chat-window" ref={chatWindowRef}>
              {messages.map((message, index) => (
                <div key={index} className={`message ${message.role}`}>
                  <div className="bubble">{message.content}</div>
                </div>
              ))}
              {loading && <div className="typing-indicator">Assistant is thinking…</div>}
            </div>

            <form className="chat-input" onSubmit={handleSubmitAnswer}>
              <input
                type="text"
                placeholder={conversationComplete ? 'Document ready.' : 'Type your answer…'}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                disabled={disableAnswerInput}
                ref={answerInputRef}
              />
              <button type="submit" className="primary-button" disabled={disableAnswerInput || !answer.trim()}>
                Send
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
