import { Controller, Get, Post, Put, Delete, Body, Param, HttpCode, HttpStatus, Query } from '@nestjs/common';
import { IDEService } from './ide.service';

@Controller('api/ide')
export class IDEController {
  constructor(private readonly ideService: IDEService) { }

  @Get('status/:projectId')
  async getContainerStatus(@Param('projectId') projectId: string) {
    try {
      const status = await this.ideService.getContainerStatus(projectId);
      return { success: true, status };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Get('files/:projectId')
  async listFiles(
    @Param('projectId') projectId: string,
    @Query('directory') directory: string = ''
  ) {
    try {
      const files = await this.ideService.listFiles(projectId, directory);
      return { success: true, files };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Get('files/:projectId/read')
  async readFile(
    @Param('projectId') projectId: string,
    @Query('filePath') filePath: string
  ) {
    try {
      const content = await this.ideService.readFile(projectId, filePath);
      return { success: true, content, filePath };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Post('files/:projectId/write')
  async writeFile(
    @Param('projectId') projectId: string,
    @Body() body: { filePath: string; content: string }
  ) {
    try {
      await this.ideService.writeFile(projectId, body.filePath, body.content);
      return { success: true, filePath: body.filePath };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Post('files/:projectId/create')
  async createFile(
    @Param('projectId') projectId: string,
    @Body() body: { filePath: string; isDirectory?: boolean }
  ) {
    try {
      await this.ideService.createFile(projectId, body.filePath, body.isDirectory);
      return { success: true, filePath: body.filePath };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Delete('files/:projectId/delete')
  async deleteFile(
    @Param('projectId') projectId: string,
    @Query('filePath') filePath: string
  ) {
    try {
      await this.ideService.deleteFile(projectId, filePath);
      return { success: true, filePath };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Post('command/:projectId/run')
  async runCommand(
    @Param('projectId') projectId: string,
    @Body() body: { command: string; cwd?: string }
  ) {
    try {
      const result = await this.ideService.runCommand(projectId, body.command, body.cwd);
      return { success: true, ...result };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Post('project/:projectId/build')
  async buildProject(@Param('projectId') projectId: string) {
    try {
      const result = await this.ideService.buildProject(projectId);
      return { success: true, ...result };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Post('project/:projectId/dev-server/start')
  async startDevServer(@Param('projectId') projectId: string) {
    try {
      await this.ideService.startDevServer(projectId);
      return { success: true, message: 'Dev server started' };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Post('project/:projectId/dev-server/stop')
  async stopDevServer(@Param('projectId') projectId: string) {
    try {
      await this.ideService.stopDevServer(projectId);
      return { success: true, message: 'Dev server stopped' };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Get('project/:projectId/info')
  async getProjectInfo(@Param('projectId') projectId: string) {
    try {
      const info = await this.ideService.getProjectInfo(projectId);
      return { success: true, ...info };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Get('project/:projectId/urls')
  async getProjectUrls(@Param('projectId') projectId: string) {
    try {
      const urls = await this.ideService.getProjectUrls(projectId);
      return { success: true, ...urls };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Get('project/:projectId/dev-server/status')
  async getDevServerStatus(@Param('projectId') projectId: string) {
    try {
      const status = await this.ideService.getDevServerStatus(projectId);
      return { success: true, ...status };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}
