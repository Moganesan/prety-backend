// Example usage of WebSocket-based IDE from Next.js frontend

// Base URL for your backend API
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

// WebSocket-based IDE client
class IDEWebSocketClient {
  constructor(projectId) {
    this.projectId = projectId;
    this.ws = null;
    this.pendingRequests = new Map();
    this.requestId = 0;
    this.connected = false;
  }

  // Connect to WebSocket
  async connect() {
    try {
      // Get WebSocket URL from backend
      const response = await fetch(`${API_BASE_URL}/api/ide/websocket-url/${this.projectId}`);
      const data = await response.json();
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to get WebSocket URL');
      }

      return new Promise((resolve, reject) => {
        this.ws = new WebSocket(data.wsUrl);
        
        this.ws.onopen = () => {
          console.log('🔌 Connected to IDE WebSocket');
          this.connected = true;
          resolve();
        };
        
        this.ws.onmessage = (event) => {
          const message = JSON.parse(event.data);
          this.handleMessage(message);
        };
        
        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          reject(error);
        };
        
        this.ws.onclose = () => {
          console.log('🔌 Disconnected from IDE WebSocket');
          this.connected = false;
        };
      });
    } catch (error) {
      throw new Error(`Failed to connect: ${error.message}`);
    }
  }

  // Send message and wait for response
  async sendMessage(type, payload) {
    if (!this.connected) {
      throw new Error('WebSocket not connected');
    }

    const requestId = ++this.requestId;
    
    return new Promise((resolve, reject) => {
      // Store the promise resolvers
      this.pendingRequests.set(requestId, { resolve, reject });
      
      // Send the message
      this.ws.send(JSON.stringify({
        type,
        payload,
        requestId
      }));
      
      // Set timeout
      setTimeout(() => {
        if (this.pendingRequests.has(requestId)) {
          this.pendingRequests.delete(requestId);
          reject(new Error('Request timeout'));
        }
      }, 30000); // 30 second timeout
    });
  }

  // Handle incoming messages
  handleMessage(message) {
    const { type, requestId, payload, error } = message;
    
    if (requestId && this.pendingRequests.has(requestId)) {
      const { resolve, reject } = this.pendingRequests.get(requestId);
      this.pendingRequests.delete(requestId);
      
      if (error) {
        reject(new Error(error));
      } else {
        resolve(payload);
      }
    }
  }

  // File operations
  async getFiles(directory = '') {
    return this.sendMessage('listFiles', { directory, projectId: this.projectId });
  }

  async readFile(filePath) {
    const result = await this.sendMessage('readFile', { filePath, projectId: this.projectId });
    return result.content;
  }

  async writeFile(filePath, content) {
    return this.sendMessage('writeFile', { filePath, content, projectId: this.projectId });
  }

  async createFile(filePath, isDirectory = false) {
    return this.sendMessage('createFile', { filePath, projectId: this.projectId, isDirectory });
  }

  async deleteFile(filePath) {
    return this.sendMessage('deleteFile', { filePath, projectId: this.projectId });
  }

  // Command operations
  async runCommand(command, cwd = '') {
    return this.sendMessage('runCommand', { command, projectId: this.projectId, cwd });
  }

  async buildProject() {
    return this.sendMessage('buildProject', { projectId: this.projectId });
  }

  async startDevServer() {
    return this.sendMessage('startDevServer', { projectId: this.projectId });
  }

  async getStatus() {
    return this.sendMessage('getStatus', { projectId: this.projectId });
  }

  // Ping to check connection
  async ping() {
    return this.sendMessage('ping', {});
  }

  // Disconnect
  disconnect() {
    if (this.ws) {
      this.ws.close();
    }
  }
}

// Example React hooks for using the WebSocket IDE
export const useIDE = (projectId) => {
  const [client, setClient] = useState(null);
  const [connected, setConnected] = useState(false);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const ideClient = new IDEWebSocketClient(projectId);
    setClient(ideClient);

    return () => {
      if (ideClient) {
        ideClient.disconnect();
      }
    };
  }, [projectId]);

  const connect = async () => {
    if (!client) return;
    
    try {
      setLoading(true);
      setError(null);
      await client.connect();
      setConnected(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadFiles = async (directory = '') => {
    if (!client || !connected) {
      throw new Error('Not connected to IDE');
    }
    
    try {
      setLoading(true);
      setError(null);
      const fileList = await client.getFiles(directory);
      setFiles(fileList.files);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const saveFile = async (filePath, content) => {
    if (!client || !connected) {
      throw new Error('Not connected to IDE');
    }
    
    try {
      setError(null);
      await client.writeFile(filePath, content);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const runCommand = async (command, cwd = '') => {
    if (!client || !connected) {
      throw new Error('Not connected to IDE');
    }
    
    try {
      setError(null);
      const result = await client.runCommand(command, cwd);
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    }
  };

  const buildProject = async () => {
    if (!client || !connected) {
      throw new Error('Not connected to IDE');
    }
    
    try {
      setError(null);
      const result = await client.buildProject();
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    }
  };

  return {
    client,
    connected,
    files,
    loading,
    error,
    connect,
    loadFiles,
    saveFile,
    runCommand,
    buildProject,
  };
};

// Example usage in a React component
export const IDEComponent = ({ projectId }) => {
  const { 
    client, 
    connected, 
    files, 
    loading, 
    error, 
    connect, 
    loadFiles, 
    saveFile, 
    runCommand, 
    buildProject 
  } = useIDE(projectId);
  
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileContent, setFileContent] = useState('');

  useEffect(() => {
    if (client && !connected) {
      connect();
    }
  }, [client, connected]);

  useEffect(() => {
    if (connected) {
      loadFiles();
    }
  }, [connected]);

  const handleFileSelect = async (filePath) => {
    if (!client || !connected) return;
    
    try {
      const content = await client.readFile(filePath);
      setSelectedFile(filePath);
      setFileContent(content);
    } catch (err) {
      console.error('Failed to read file:', err);
    }
  };

  const handleSave = async () => {
    if (selectedFile && client && connected) {
      const success = await saveFile(selectedFile, fileContent);
      if (success) {
        console.log('File saved successfully');
      }
    }
  };

  const handleBuild = async () => {
    if (client && connected) {
      const result = await buildProject();
      if (result) {
        console.log('Build output:', result.stdout);
        if (result.stderr) {
          console.error('Build errors:', result.stderr);
        }
      }
    }
  };

  if (!connected) {
    return (
      <div className="ide-container">
        <div className="connection-status">
          <h3>Connecting to IDE...</h3>
          {error && <div className="error">{error}</div>}
          <button onClick={connect} disabled={loading}>
            {loading ? 'Connecting...' : 'Reconnect'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ide-container">
      <div className="connection-status">
        <span className="status-indicator connected">🟢 Connected</span>
      </div>
      
      <div className="file-explorer">
        <h3>Files</h3>
        {loading ? (
          <div>Loading...</div>
        ) : (
          <ul>
            {files.map((file) => (
              <li key={file.path} onClick={() => handleFileSelect(file.path)}>
                {file.name} ({file.type})
              </li>
            ))}
          </ul>
        )}
      </div>
      
      <div className="editor">
        <div className="editor-header">
          <span>{selectedFile || 'No file selected'}</span>
          <button onClick={handleSave}>Save</button>
          <button onClick={handleBuild}>Build</button>
        </div>
        
        {selectedFile && (
          <textarea
            value={fileContent}
            onChange={(e) => setFileContent(e.target.value)}
            placeholder="Start coding..."
          />
        )}
      </div>
      
      {error && <div className="error">{error}</div>}
    </div>
  );
};

export default IDEWebSocketClient;
