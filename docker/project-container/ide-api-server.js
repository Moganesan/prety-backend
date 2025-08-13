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
    this.setupMiddleware();
    this.setupRoutes();
  }

  setupMiddleware() {
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));
  }

  setupRoutes() {
    // File operations
    this.app.get('/api/ide/files/:projectId', this.listFiles.bind(this));
    this.app.get('/api/ide/files/:projectId/read', this.readFile.bind(this));
    this.app.post('/api/ide/files/:projectId/write', this.writeFile.bind(this));
    this.app.post(
      '/api/ide/files/:projectId/create',
      this.createFile.bind(this),
    );
    this.app.delete(
      '/api/ide/files/:projectId/delete',
      this.deleteFile.bind(this),
    );

    // Command execution
    this.app.post(
      '/api/ide/command/:projectId/run',
      this.runCommand.bind(this),
    );

    // Project operations
    this.app.post(
      '/api/ide/project/:projectId/build',
      this.buildProject.bind(this),
    );
    this.app.post(
      '/api/ide/project/:projectId/dev-server/start',
      this.startDevServer.bind(this),
    );
    this.app.post(
      '/api/ide/project/:projectId/dev-server/stop',
      this.stopDevServer.bind(this),
    );
    this.app.get(
      '/api/ide/project/:projectId/info',
      this.getProjectInfo.bind(this),
    );

    // Health check
    this.app.get('/health', (req, res) => {
      res.json({ status: 'healthy', timestamp: new Date().toISOString() });
    });
  }

  async listFiles(req, res) {
    try {
      const { projectId } = req.params;
      const { directory = '' } = req.query;

      const fullPath = path.join(
        '/app/projects',
        projectId,
        'template',
        directory,
      );
      const items = await fs.readdir(fullPath, { withFileTypes: true });

      const files = await Promise.all(
        items.map(async (item) => {
          const itemPath = path.join(fullPath, item.name);
          const stats = await fs.stat(itemPath);
          return {
            name: item.name,
            type: item.isDirectory() ? 'directory' : 'file',
            path: path.join(directory, item.name),
            size: item.isFile() ? stats.size : 0,
            modified: stats.mtime,
          };
        }),
      );

      res.json({ success: true, files });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async readFile(req, res) {
    try {
      const { projectId } = req.params;
      const { filePath } = req.query;

      const fullPath = path.join(
        '/app/projects',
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
      const { projectId } = req.params;
      const { filePath, content } = req.body;

      const fullPath = path.join(
        '/app/projects',
        projectId,
        'template',
        filePath,
      );
      const dir = path.dirname(fullPath);

      // Ensure directory exists
      await fs.mkdir(dir, { recursive: true });

      // Write file
      await fs.writeFile(fullPath, content, 'utf8');

      res.json({ success: true, filePath });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async createFile(req, res) {
    try {
      const { projectId } = req.params;
      const { filePath, isDirectory = false } = req.body;

      const fullPath = path.join(
        '/app/projects',
        projectId,
        'template',
        filePath,
      );

      if (isDirectory) {
        await fs.mkdir(fullPath, { recursive: true });
      } else {
        const dir = path.dirname(fullPath);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(fullPath, '', 'utf8');
      }

      res.json({ success: true, filePath });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async deleteFile(req, res) {
    try {
      const { projectId } = req.params;
      const { filePath } = req.query;

      const fullPath = path.join(
        '/app/projects',
        projectId,
        'template',
        filePath,
      );
      await fs.unlink(fullPath);

      res.json({ success: true, filePath });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async runCommand(req, res) {
    try {
      const { projectId } = req.params;
      const { command, cwd = '' } = req.body;

      const workingDir = path.join('/app/projects', projectId, 'template', cwd);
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
      const { projectId } = req.params;
      const workingDir = `/app/projects/${projectId}/template`;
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
      const { projectId } = req.params;
      const workingDir = `/app/projects/${projectId}/template`;

      // Start dev server in background
      exec('npm run dev', { cwd: workingDir }, (error, stdout, stderr) => {
        if (error) {
          console.error('Error starting dev server:', error);
        }
      });

      res.json({ success: true, message: 'Dev server started in background' });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async stopDevServer(req, res) {
    try {
      const { projectId } = req.params;
      const workingDir = `/app/projects/${projectId}/template`;

      // Kill dev server process
      await execAsync('pkill -f "npm run dev"', { cwd: workingDir });

      res.json({ success: true, message: 'Dev server stopped' });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async getProjectInfo(req, res) {
    try {
      const { projectId } = req.params;
      const workingDir = `/app/projects/${projectId}/template`;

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

  start() {
    this.app.listen(this.port, '0.0.0.0', () => {
      console.log(`🚀 IDE API server started on port ${this.port}`);
    });
  }
}

// Start the API server
const server = new IDEAPIServer(8080);
server.start();

module.exports = server;
