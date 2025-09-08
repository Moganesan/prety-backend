const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const { exec } = require('child_process');
const util = require('util');

const execAsync = util.promisify(exec);

class IDEAPIServer {
  constructor(port = 8080) {
    this.app = express();
    this.port = port;

    // Define files and folders to ignore
    this.ignoredPatterns = [
      // Dependencies and build artifacts
      'node_modules',
      'node_modules/',
      'dist',
      'dist/',
      'build',
      'build/',
      '.next',
      '.next/',
      'out',
      'out/',
      'coverage',
      'coverage/',
      '.nyc_output',
      '.nyc_output/',

      // Environment and config files
      '.env',
      '.env.local',
      '.env.development',
      '.env.development.local',
      '.env.test',
      '.env.test.local',
      '.env.production',
      '.env.production.local',
      '.env.staging',
      '.pretty-cli',
      '.pretty-cli/',

      // System files
      '.DS_Store',
      'Thumbs.db',
      '.git',
      '.git/',
      '.gitignore',
      '.gitattributes',

      // IDE and editor files
      '.vscode',
      '.vscode/',
      '.idea',
      '.idea/',
      '*.swp',
      '*.swo',
      '*~',

      // Logs and temporary files
      '*.log',
      'npm-debug.log*',
      'yarn-debug.log*',
      'yarn-error.log*',
      'lerna-debug.log*',
      '.temp',
      '.temp/',
      '.tmp',
      '.tmp/',

      // Package manager files
      'package-lock.json',
      'yarn.lock',
      'pnpm-lock.yaml',

      // Runtime files
      '*.pid',
      '*.seed',
      '*.pid.lock',

      // OS generated files
      '.Spotlight-V100',
      '.Trashes',
      'ehthumbs.db',

      // Cache directories
      '.cache',
      '.cache/',
      '.parcel-cache',
      '.parcel-cache/',
      '.eslintcache',

      // TypeScript
      '*.tsbuildinfo',

      // Testing
      '.jest',
      '.jest/',

      // Misc
      '.vercel',
      '.vercel/',
      '.netlify',
      '.netlify/',
    ];

    this.setupMiddleware();
    this.setupRoutes();
  }

  setupMiddleware() {
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));
  }

  setupRoutes() {
    // File operations
    this.app.get('/api/ide/files', this.listFiles.bind(this));
    this.app.get('/api/ide/files/read', this.readFile.bind(this));
    this.app.post('/api/ide/files/write', this.writeFile.bind(this));
    this.app.post('/api/ide/files/create', this.createFile.bind(this));
    this.app.post('/api/ide/files/rename', this.renameFile.bind(this));
    this.app.delete('/api/ide/files/delete', this.deleteFile.bind(this));

    // Command execution
    this.app.post('/api/ide/command/run', this.runCommand.bind(this));

    // Project operations
    this.app.post('/api/ide/project/build', this.buildProject.bind(this));
    this.app.post(
      '/api/ide/project/dev-server/start',
      this.startDevServer.bind(this),
    );
    this.app.post(
      '/api/ide/project/dev-server/stop',
      this.stopDevServer.bind(this),
    );
    this.app.get('/api/ide/project/info', this.getProjectInfo.bind(this));

    // Health check
    this.app.get('/health', (req, res) => {
      res.json({ status: 'healthy', timestamp: new Date().toISOString() });
    });

    // Development server status check
    this.app.get('/api/dev-server/status', this.getDevServerStatus.bind(this));
  }

  async listFiles(req, res) {
    try {
      const { directory = '', tree = false } = req.query;

      // Normalize and validate requested directory to prevent traversal and restricted access
      const rawDir = String(directory || '');
      const normalizedDir = path.posix
        .normalize(rawDir.replace(/\\/g, '/'))
        .replace(/^\/+/, '')
        .replace(/^(\.\.(\/|$))+/, '');

      if (this.shouldIgnore(normalizedDir)) {
        return res.status(403).json({
          success: false,
          error: 'Restricted directory',
          directory: normalizedDir,
        });
      }

      // Get project ID from environment variable
      const projectId = process.env.PROJECT_ID;
      console.log(
        `📁 listFiles called with directory: "${directory}", tree: ${tree}`,
      );
      console.log(`📁 Project ID: ${projectId}`);

      const basePath = path.join(
        '/app/project/projects',
        projectId,
        'template',
      );

      const fullPath = path.join(basePath, normalizedDir);
      console.log(`📁 Full path: ${fullPath}`);

      // If tree is requested, build complete file tree
      if (tree === 'true' || tree === true) {
        const fileTree = await this.buildFileTree(basePath);
        res.json({ success: true, files: fileTree });
        return;
      }

      // Original flat structure for backward compatibility
      const items = await fs.readdir(fullPath, { withFileTypes: true });

      const files = await Promise.all(
        items.map(async (item) => {
          const itemPath = path.join(normalizedDir, item.name);

          // Check if this item should be ignored
          if (this.shouldIgnore(itemPath)) {
            return null;
          }

          const fullItemPath = path.join(fullPath, item.name);
          const stats = await fs.stat(fullItemPath);
          return {
            name: item.name,
            type: item.isDirectory() ? 'directory' : 'file',
            path: path.join(directory, item.name),
            size: item.isFile() ? stats.size : 0,
            modified: stats.mtime,
          };
        }),
      );

      // Filter out null values (ignored files)
      const filteredFiles = files.filter((file) => file !== null);

      res.json({ success: true, files: filteredFiles });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async buildFileTree(basePath, currentPath = '') {
    try {
      const fullPath = path.join(basePath, currentPath);
      const items = await fs.readdir(fullPath, { withFileTypes: true });

      const fileNodes = [];

      for (const item of items) {
        const itemPath = path.join(currentPath, item.name);
        const fullItemPath = path.join(fullPath, item.name);

        // Check if this item should be ignored
        if (this.shouldIgnore(itemPath)) {
          continue;
        }

        const fileNode = {
          name: item.name,
          type: item.isDirectory() ? 'folder' : 'file',
          path: itemPath,
        };

        // Add language for files
        if (item.isFile()) {
          const language = this.getLanguageFromExtension(item.name);
          if (language) {
            fileNode.language = language;
          }
        }

        // Recursively build children for directories
        if (item.isDirectory()) {
          try {
            const children = await this.buildFileTree(basePath, itemPath);
            if (children.length > 0) {
              fileNode.children = children;
            }
          } catch (error) {
            console.log(
              `⚠️ Error reading directory ${itemPath}: ${error.message}`,
            );
            // Continue with other items even if one directory fails
          }
        }

        fileNodes.push(fileNode);
      }

      // Sort: folders first, then files, both alphabetically
      return fileNodes.sort((a, b) => {
        if (a.type !== b.type) {
          return a.type === 'folder' ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
    } catch (error) {
      console.log(
        `⚠️ Error building file tree for ${currentPath}: ${error.message}`,
      );
      return [];
    }
  }

  normalizePathForIgnore(inputPath) {
    try {
      const raw = String(inputPath || '');
      // Normalize to POSIX-style relative paths without leading './' or '/'
      return raw
        .replace(/\\/g, '/')
        .replace(/^\.+\/+/, '')
        .replace(/^\/+/, '');
    } catch (e) {
      return '';
    }
  }

  shouldIgnore(itemPath) {
    const normalized = this.normalizePathForIgnore(itemPath);
    const posixPath = normalized;
    const baseName = path.posix.basename(posixPath);

    // Check against our predefined ignore patterns
    for (const patternRaw of this.ignoredPatterns) {
      const pattern = this.normalizePathForIgnore(patternRaw);

      // Exact name or path match
      if (posixPath === pattern || baseName === pattern) {
        return true;
      }

      // Directory pattern: treat trailing slash as folder indicator
      const isDirPattern = /\/$/.test(patternRaw);
      if (isDirPattern) {
        const dirPattern = pattern.replace(/\/$/, '');
        if (
          posixPath === dirPattern ||
          baseName === dirPattern ||
          posixPath.startsWith(dirPattern + '/')
        ) {
          return true;
        }
      }

      // Wildcard patterns
      if (patternRaw.includes('*') || patternRaw.includes('?')) {
        const regexPattern = pattern
          .replace(/\./g, '\\.')
          .replace(/\*/g, '.*')
          .replace(/\?/g, '.')
          .replace(/\//g, '\\/');
        const regex = new RegExp('^' + regexPattern + '$', 'i');
        if (regex.test(posixPath) || regex.test(baseName)) {
          return true;
        }
      }
    }

    return false;
  }

  getLanguageFromExtension(filename) {
    const ext = path.extname(filename).toLowerCase();
    const languageMap = {
      '.js': 'javascript',
      '.jsx': 'javascript',
      '.ts': 'typescript',
      '.tsx': 'typescript',
      '.json': 'json',
      '.html': 'html',
      '.htm': 'html',
      '.css': 'css',
      '.scss': 'scss',
      '.sass': 'sass',
      '.less': 'less',
      '.vue': 'vue',
      '.py': 'python',
      '.java': 'java',
      '.cpp': 'cpp',
      '.c': 'c',
      '.cs': 'csharp',
      '.php': 'php',
      '.rb': 'ruby',
      '.go': 'go',
      '.rs': 'rust',
      '.swift': 'swift',
      '.kt': 'kotlin',
      '.scala': 'scala',
      '.sql': 'sql',
      '.md': 'markdown',
      '.txt': 'text',
      '.xml': 'xml',
      '.yaml': 'yaml',
      '.yml': 'yaml',
      '.toml': 'toml',
      '.ini': 'ini',
      '.conf': 'conf',
      '.sh': 'bash',
      '.bash': 'bash',
      '.zsh': 'bash',
      '.fish': 'bash',
      '.ps1': 'powershell',
      '.bat': 'batch',
      '.cmd': 'batch',
      '.dockerfile': 'dockerfile',
      '.gitignore': 'gitignore',
      '.env': 'env',
      '.lock': 'lock',
      '.log': 'log',
    };

    return languageMap[ext] || null;
  }

  async readFile(req, res) {
    try {
      const { filePath } = req.query;

      // Block read access to protected files/directories
      if (this.shouldIgnore(filePath)) {
        return res.status(403).json({
          success: false,
          error: 'Cannot read protected file or directory',
          filePath,
        });
      }

      const projectId = process.env.PROJECT_ID;
      const fullPath = path.join(
        '/app/project/projects',
        projectId,
        'template',
        filePath,
      );
      const content = await fs.readFile(fullPath, 'utf8');

      res.json({ success: true, content, filePath });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async writeFile(req, res) {
    try {
      const { filePath, content } = req.body;

      // Check if the file should be ignored (protected from modification)
      if (this.shouldIgnore(filePath)) {
        return res.status(403).json({
          success: false,
          error: 'Cannot modify protected file or directory',
          filePath,
        });
      }

      const projectId = process.env.PROJECT_ID;
      const fullPath = path.join(
        '/app/project/projects',
        projectId,
        'template',
        filePath,
      );
      const dir = path.dirname(fullPath);

      // Ensure directory exists
      await fs.mkdir(dir, { recursive: true });

      // Write file
      await fs.writeFile(fullPath, content, 'utf8');

      // Log file change for debugging
      console.log(`📝 File updated: ${filePath}`);

      res.json({ success: true, filePath });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async createFile(req, res) {
    try {
      const { filePath, isDirectory = false } = req.body;

      const projectId = process.env.PROJECT_ID;
      const fullPath = path.join(
        '/app/project/projects',
        projectId,
        'template',
        filePath,
      );

      if (isDirectory) {
        await fs.mkdir(fullPath, { recursive: true });
      } else {
        const dir = path.dirname(fullPath);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(fullPath, '// Write something pretty here', 'utf8');
      }

      res.json({ success: true, filePath });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async deleteFile(req, res) {
    try {
      const { filePath } = req.query;

      // Check if the file should be ignored (protected from deletion)
      if (this.shouldIgnore(filePath)) {
        return res.status(403).json({
          success: false,
          error: 'Cannot delete protected file or directory',
          filePath,
        });
      }

      const projectId = process.env.PROJECT_ID;
      const fullPath = path.join(
        '/app/project/projects',
        projectId,
        'template',
        filePath,
      );

      // Check if the path exists
      const stats = await fs.stat(fullPath);

      if (stats.isDirectory()) {
        // Delete directory recursively
        await fs.rmdir(fullPath, { recursive: true });
      } else {
        // Delete file
        await fs.unlink(fullPath);
      }

      res.json({ success: true, filePath });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async renameFile(req, res) {
    try {
      const { oldPath, newPath } = req.body;

      // Validate input
      if (!oldPath || !newPath) {
        return res.status(400).json({
          success: false,
          error: 'Both oldPath and newPath are required',
        });
      }

      // Check if the old file should be ignored (protected from modification)
      if (this.shouldIgnore(oldPath)) {
        return res.status(403).json({
          success: false,
          error: 'Cannot rename protected file or directory',
          oldPath,
        });
      }

      // Check if the new path should be ignored (protected from creation)
      if (this.shouldIgnore(newPath)) {
        return res.status(403).json({
          success: false,
          error: 'Cannot rename to protected file or directory',
          newPath,
        });
      }

      const projectId = process.env.PROJECT_ID;
      const oldFullPath = path.join(
        '/app/project/projects',
        projectId,
        'template',
        oldPath,
      );
      const newFullPath = path.join(
        '/app/project/projects',
        projectId,
        'template',
        newPath,
      );

      // Check if old file/directory exists and get its stats
      let oldStats;
      try {
        oldStats = await fs.stat(oldFullPath);
      } catch (error) {
        return res.status(404).json({
          success: false,
          error: 'Source file or directory does not exist',
          oldPath,
        });
      }

      // Check if new path already exists
      try {
        await fs.access(newFullPath);
        return res.status(409).json({
          success: false,
          error: 'Destination file or directory already exists',
          newPath,
        });
      } catch (error) {
        // File doesn't exist, which is what we want
      }

      // Ensure the destination directory exists
      const newDir = path.dirname(newFullPath);
      await fs.mkdir(newDir, { recursive: true });

      // Rename the file or directory
      await fs.rename(oldFullPath, newFullPath);

      // Determine if it was a file or directory and log accordingly
      const isDirectory = oldStats.isDirectory();
      const itemType = isDirectory ? 'Directory' : 'File';

      console.log(`📝 ${itemType} renamed: ${oldPath} -> ${newPath}`);

      res.json({
        success: true,
        oldPath,
        newPath,
        itemType: isDirectory ? 'directory' : 'file',
        message: `${itemType} renamed successfully`,
      });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async runCommand(req, res) {
    try {
      const { command, cwd = '' } = req.body;

      const projectId = process.env.PROJECT_ID;
      const workingDir = path.join(
        '/app/project/projects',
        projectId,
        'template',
        cwd,
      );
      const { stdout, stderr } = await execAsync(command, { cwd: workingDir });

      res.json({ success: true, stdout, stderr });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        stdout: error.stdout || '',
        stderr: error.stderr || '',
      });
    }
  }

  async buildProject(req, res) {
    try {
      const projectId = process.env.PROJECT_ID;
      const workingDir = `/app/project/projects/${projectId}/template`;
      const { stdout, stderr } = await execAsync('npm run build', {
        cwd: workingDir,
      });

      res.json({ success: true, stdout, stderr });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        stdout: error.stdout || '',
        stderr: error.stderr || '',
      });
    }
  }

  async startDevServer(req, res) {
    try {
      const projectId = process.env.PROJECT_ID;
      const workingDir = `/app/project/projects/${projectId}/template`;

      // Start dev server in background with --no-open flag to prevent browser opening
      exec(
        'npm run dev -- --host 0.0.0.0 --port 3000 --no-open',
        { cwd: workingDir },
        (error, stdout, stderr) => {
          if (error) {
            console.error('Error starting dev server:', error);
          }
        },
      );

      res.json({ success: true, message: 'Dev server started in background' });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async stopDevServer(req, res) {
    try {
      const projectId = process.env.PROJECT_ID;
      const workingDir = `/app/project/projects/${projectId}/template`;

      // Kill dev server process
      await execAsync('pkill -f "npm run dev"', { cwd: workingDir });

      res.json({ success: true, message: 'Dev server stopped' });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async getProjectInfo(req, res) {
    try {
      const projectId = process.env.PROJECT_ID;
      const workingDir = `/app/project/projects/${projectId}/template`;

      // Check if project directory exists
      const projectExists = await fs
        .access(workingDir)
        .then(() => true)
        .catch(() => false);

      // Check if package.json exists
      const packageJsonExists = await fs
        .access(path.join(workingDir, 'package.json'))
        .then(() => true)
        .catch(() => false);

      // Get basic project info
      let projectInfo = {};
      if (packageJsonExists) {
        const packageJson = await fs.readFile(
          path.join(workingDir, 'package.json'),
          'utf8',
        );
        projectInfo = JSON.parse(packageJson);
      }

      res.json({
        success: true,
        projectExists,
        packageJsonExists,
        projectInfo,
        workingDir,
      });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    } 
  }

  async getDevServerStatus(req, res) {
    try {
      // Check if dev server is running on port 3000
      const { exec } = require('child_process');
      const util = require('util');
      const execAsync = util.promisify(exec);

      // Check if port 3000 is listening
      const { stdout } = await execAsync(
        'netstat -tlnp | grep :3000 || echo "not found"',
      );
      const isPortListening = !stdout.includes('not found');

      // Try to connect to dev server
      let isDevServerResponding = false;
      try {
        const response = await fetch('http://localhost:3000');
        isDevServerResponding = response.ok;
      } catch (error) {
        console.log('Dev server not responding:', error.message);
      }

      // Check if Vite process is running
      const { stdout: psOutput } = await execAsync(
        'ps aux | grep "npm run dev" | grep -v grep || echo "not found"',
      );
      const isViteProcessRunning = !psOutput.includes('not found');

      res.json({
        success: true,
        isPortListening,
        isDevServerResponding,
        isViteProcessRunning,
        port: 3000,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  start() {
    this.app.listen(this.port, '0.0.0.0', () => {
      console.log(`🚀 IDE API server started on port ${this.port}`);
      console.log(`📁 Project ID: ${process.env.PROJECT_ID || 'NOT SET'}`);
      console.log(`🔗 Available endpoints:`);
      console.log(`   - GET /api/ide/files`);
      console.log(`   - GET /api/ide/files/read`);
      console.log(`   - POST /api/ide/files/write`);
      console.log(`   - POST /api/ide/files/create`);
      console.log(`   - POST /api/ide/files/rename`);
      console.log(`   - DELETE /api/ide/files/delete`);
      console.log(`   - POST /api/ide/command/run`);
      console.log(`   - GET /health`);
    });
  }
}

// Start the API server
const server = new IDEAPIServer(8080);
server.start();

module.exports = server;
