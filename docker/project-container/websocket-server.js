const WebSocket = require('ws');
const fs = require('fs').promises;
const path = require('path');
const { exec } = require('child_process');
const util = require('util');

const execAsync = util.promisify(exec);

class IDEWebSocketServer {
  constructor(port = 8080) {
    this.wss = new WebSocket.Server({ port });
    this.setupWebSocket();
  }

  setupWebSocket() {
    this.wss.on('connection', (ws) => {
      console.log('🔌 IDE WebSocket client connected');
      
      ws.on('message', async (message) => {
        try {
          const data = JSON.parse(message);
          await this.handleMessage(ws, data);
        } catch (error) {
          ws.send(JSON.stringify({
            type: 'error',
            error: error.message
          }));
        }
      });

      ws.on('close', () => {
        console.log('🔌 IDE WebSocket client disconnected');
      });
    });
  }

  async handleMessage(ws, data) {
    const { type, payload, requestId } = data;

    try {
      switch (type) {
        case 'readFile':
          await this.readFile(ws, payload, requestId);
          break;
        case 'writeFile':
          await this.writeFile(ws, payload, requestId);
          break;
        case 'listFiles':
          await this.listFiles(ws, payload, requestId);
          break;
        case 'createFile':
          await this.createFile(ws, payload, requestId);
          break;
        case 'deleteFile':
          await this.deleteFile(ws, payload, requestId);
          break;
        case 'runCommand':
          await this.runCommand(ws, payload, requestId);
          break;
        case 'buildProject':
          await this.buildProject(ws, payload, requestId);
          break;
        case 'startDevServer':
          await this.startDevServer(ws, payload, requestId);
          break;
        case 'getStatus':
          await this.getStatus(ws, payload, requestId);
          break;
        case 'ping':
          ws.send(JSON.stringify({
            type: 'pong',
            requestId,
            timestamp: Date.now()
          }));
          break;
        default:
          ws.send(JSON.stringify({
            type: 'error',
            requestId,
            error: 'Unknown message type'
          }));
      }
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: error.message
      }));
    }
  }

  async readFile(ws, { filePath, projectId }, requestId) {
    try {
      const fullPath = path.join('/app/projects', projectId, 'template', filePath);
      const content = await fs.readFile(fullPath, 'utf8');
      
      ws.send(JSON.stringify({
        type: 'readFile',
        requestId,
        payload: { filePath, content }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Failed to read file: ${error.message}`
      }));
    }
  }

  async writeFile(ws, { filePath, content, projectId }, requestId) {
    try {
      const fullPath = path.join('/app/projects', projectId, 'template', filePath);
      const dir = path.dirname(fullPath);
      
      // Ensure directory exists
      await fs.mkdir(dir, { recursive: true });
      
      // Write file
      await fs.writeFile(fullPath, content, 'utf8');
      
      ws.send(JSON.stringify({
        type: 'writeFile',
        requestId,
        payload: { filePath, success: true }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Failed to write file: ${error.message}`
      }));
    }
  }

  async listFiles(ws, { directory = '', projectId }, requestId) {
    try {
      const fullPath = path.join('/app/projects', projectId, 'template', directory);
      const items = await fs.readdir(fullPath, { withFileTypes: true });
      
      const files = await Promise.all(items.map(async item => {
        const itemPath = path.join(fullPath, item.name);
        const stats = await fs.stat(itemPath);
        return {
          name: item.name,
          type: item.isDirectory() ? 'directory' : 'file',
          path: path.join(directory, item.name),
          size: item.isFile() ? stats.size : 0,
          modified: stats.mtime
        };
      }));
      
      ws.send(JSON.stringify({
        type: 'listFiles',
        requestId,
        payload: { directory, files }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Failed to list files: ${error.message}`
      }));
    }
  }

  async createFile(ws, { filePath, projectId, isDirectory = false }, requestId) {
    try {
      const fullPath = path.join('/app/projects', projectId, 'template', filePath);
      
      if (isDirectory) {
        await fs.mkdir(fullPath, { recursive: true });
      } else {
        const dir = path.dirname(fullPath);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(fullPath, '', 'utf8');
      }
      
      ws.send(JSON.stringify({
        type: 'createFile',
        requestId,
        payload: { filePath, success: true }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Failed to create file: ${error.message}`
      }));
    }
  }

  async deleteFile(ws, { filePath, projectId }, requestId) {
    try {
      const fullPath = path.join('/app/projects', projectId, 'template', filePath);
      await fs.unlink(fullPath);
      
      ws.send(JSON.stringify({
        type: 'deleteFile',
        requestId,
        payload: { filePath, success: true }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Failed to delete file: ${error.message}`
      }));
    }
  }

  async runCommand(ws, { command, projectId, cwd = '' }, requestId) {
    try {
      const workingDir = path.join('/app/projects', projectId, 'template', cwd);
      const { stdout, stderr } = await execAsync(command, { cwd: workingDir });
      
      ws.send(JSON.stringify({
        type: 'runCommand',
        requestId,
        payload: { command, stdout, stderr }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Command failed: ${error.message}`,
        stdout: error.stdout || '',
        stderr: error.stderr || ''
      }));
    }
  }

  async buildProject(ws, { projectId }, requestId) {
    try {
      const workingDir = `/app/projects/${projectId}/template`;
      const { stdout, stderr } = await execAsync('npm run build', { cwd: workingDir });
      
      ws.send(JSON.stringify({
        type: 'buildProject',
        requestId,
        payload: { stdout, stderr }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Build failed: ${error.message}`,
        stdout: error.stdout || '',
        stderr: error.stderr || ''
      }));
    }
  }

  async startDevServer(ws, { projectId }, requestId) {
    try {
      const workingDir = `/app/projects/${projectId}/template`;
      
      // Start dev server in background
      exec('npm run dev', { cwd: workingDir }, (error, stdout, stderr) => {
        if (error) {
          console.error('Error starting dev server:', error);
        }
      });
      
      ws.send(JSON.stringify({
        type: 'startDevServer',
        requestId,
        payload: { message: 'Dev server started in background' }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Failed to start dev server: ${error.message}`
      }));
    }
  }

  async getStatus(ws, { projectId }, requestId) {
    try {
      const workingDir = `/app/projects/${projectId}/template`;
      
      // Check if project directory exists
      const projectExists = await fs.access(workingDir).then(() => true).catch(() => false);
      
      // Check if package.json exists
      const packageJsonExists = await fs.access(path.join(workingDir, 'package.json')).then(() => true).catch(() => false);
      
      // Get basic project info
      let projectInfo = {};
      if (packageJsonExists) {
        const packageJson = await fs.readFile(path.join(workingDir, 'package.json'), 'utf8');
        projectInfo = JSON.parse(packageJson);
      }
      
      ws.send(JSON.stringify({
        type: 'getStatus',
        requestId,
        payload: {
          projectExists,
          packageJsonExists,
          projectInfo,
          workingDir
        }
      }));
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId,
        error: `Failed to get status: ${error.message}`
      }));
    }
  }
}

// Start the WebSocket server
const server = new IDEWebSocketServer(8080);
console.log('🚀 IDE WebSocket server started on port 8080');

module.exports = server;
